import { invoke } from '@tauri-apps/api/core';
import type { Project, ProjectDestination, ProjectRecordReference } from '../domain/projects.js';
import {
  cloneProject,
  createProject,
  duplicateProject,
  normalizeProjectName,
  normalizeProjectNote,
} from '../domain/projects.js';
import { isStableId, nowRfc3339, parseStableId, type Rfc3339Timestamp, type StableId } from '../domain/identifiers.js';
import { getProjectTemplate } from './templates.js';
import { normalizeProject, parseProjectJson, projectJson } from './validation.js';

export interface ProjectTransport {
  available(): boolean;
  listProjects(): Promise<string[]>;
  readProject(projectId: string): Promise<string | null>;
  writeProject(projectId: string, json: string): Promise<string>;
  deleteProject(projectId: string): Promise<boolean>;
}

export interface ProjectReadError {
  project_id: string;
  filename: string;
  error: string;
}

export interface ProjectRepositorySnapshot {
  available: boolean;
  loading: boolean;
  repository_error: string | null;
  projects: Project[];
  read_errors: ProjectReadError[];
}

export interface ProjectDeletionSummary {
  project_id: StableId;
  project_name: string;
  deleted: boolean;
  retained_archive_records: number;
}

export class ProjectRepository {
  readonly #transport: ProjectTransport;
  #projects = new Map<string, Project>();
  #snapshot: ProjectRepositorySnapshot;
  #listeners = new Set<(snapshot: ProjectRepositorySnapshot) => void>();
  #mutationQueue: Promise<void> = Promise.resolve();

  constructor(transport: ProjectTransport = nativeProjectTransport) {
    this.#transport = transport;
    this.#snapshot = emptySnapshot(transport.available());
  }

  get snapshot(): ProjectRepositorySnapshot {
    return cloneSnapshot(this.#snapshot);
  }

  get(projectId: string): Project | null {
    const project = this.#projects.get(projectId);
    return project ? cloneProject(project) : null;
  }

  subscribe(listener: (snapshot: ProjectRepositorySnapshot) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  load(): Promise<ProjectRepositorySnapshot> {
    return this.#serialize(async () => {
      if (!this.#transport.available()) {
        this.#projects.clear();
        this.#setSnapshot(emptySnapshot(false));
        return this.snapshot;
      }
      this.#setSnapshot({ ...this.#snapshot, available: true, loading: true, repository_error: null });
      try {
        const ids = await this.#transport.listProjects();
        const loaded = await Promise.all(ids.map((id) => this.#readOne(id)));
        this.#projects.clear();
        const readErrors: ProjectReadError[] = [];
        for (const result of loaded) {
          if (!result) continue;
          if ('error' in result) readErrors.push(result);
          else this.#projects.set(result.id, result.project);
        }
        this.#publish({ read_errors: readErrors });
      } catch (error) {
        this.#projects.clear();
        this.#setSnapshot({
          available: true,
          loading: false,
          repository_error: messageOf(error),
          projects: [],
          read_errors: [],
        });
      }
      return this.snapshot;
    });
  }

  create(templateId: string, name: string): Promise<Project> {
    return this.#serialize(async () => {
      this.#assertAvailable();
      const project = normalizeProject(createProject(getProjectTemplate(templateId), name));
      await this.#commitNew(project);
      return cloneProject(project);
    });
  }

  rename(projectId: string, name: string): Promise<Project> {
    const normalizedName = normalizeProjectName(name);
    return this.#update(projectId, (project) => { project.name = normalizedName; });
  }

  duplicate(projectId: string): Promise<Project> {
    return this.#serialize(async () => {
      this.#assertAvailable();
      const source = this.#require(projectId);
      const duplicate = normalizeProject(duplicateProject(source));
      await this.#commitNew(duplicate);
      return cloneProject(duplicate);
    });
  }

  close(projectId: string): Promise<Project> {
    return this.#update(projectId, (project, now) => {
      if (project.status === 'closed') return;
      project.status = 'closed';
      project.closed_at = now;
      project.completed_at = null;
    });
  }

  reopen(projectId: string): Promise<Project> {
    return this.#update(projectId, (project, now) => {
      if (project.status !== 'closed') return;
      project.closed_at = null;
      if (allStepsFinished(project)) {
        project.status = 'completed';
        project.completed_at = now;
        project.current_step_id = null;
        clearCurrent(project);
      } else {
        project.status = 'active';
        project.completed_at = null;
        ensureCurrent(project);
      }
    });
  }

  setNotes(projectId: string, notes: string): Promise<Project> {
    const normalized = normalizeProjectNote(notes);
    return this.#update(projectId, (project) => { project.notes = normalized; });
  }

  setStepNote(projectId: string, stepId: string, note: string): Promise<Project> {
    const normalized = normalizeProjectNote(note, 5_000);
    return this.#update(projectId, (project) => { requireStep(project, stepId).note = normalized; });
  }

  selectDestination(projectId: string, stepId: string, destination: ProjectDestination): Promise<Project> {
    return this.#update(projectId, (project) => {
      const step = requireStep(project, stepId);
      if (step.status === 'completed' || step.status === 'skipped') throw new Error('Revisit this step before changing its chamber.');
      if (!step.destination_options.some((option) => option.destination === destination)) {
        throw new Error(`${destination} is not available for this project step.`);
      }
      step.selected_destination = destination;
    });
  }

  moveCurrent(projectId: string, direction: -1 | 1): Promise<Project> {
    return this.#update(projectId, (project) => {
      if (project.status !== 'active') throw new Error('Reopen this project before moving between steps.');
      const currentIndex = project.steps.findIndex((step) => step.id === project.current_step_id);
      if (currentIndex < 0) throw new Error('This project has no current step.');
      const target = project.steps[currentIndex + direction];
      if (!target) throw new Error(direction < 0 ? 'This is the first step.' : 'This is the last step.');
      if (target.status === 'completed' || target.status === 'skipped') {
        throw new Error('Use Revisit to reopen a completed or skipped step.');
      }
      project.steps[currentIndex]!.status = 'pending';
      target.status = 'current';
      project.current_step_id = target.id;
    });
  }

  skipStep(projectId: string, stepId: string): Promise<Project> {
    return this.#update(projectId, (project, now) => {
      if (project.status !== 'active') throw new Error('Reopen this project before skipping a step.');
      const step = requireStep(project, stepId);
      if (step.status === 'completed') throw new Error('A completed step must be revisited before it can be skipped.');
      step.status = 'skipped';
      step.record_reference = null;
      step.completed_at = null;
      step.skipped_at = now;
      advanceAfter(project, step.id, now);
    });
  }

  revisitStep(projectId: string, stepId: string): Promise<Project> {
    return this.#update(projectId, (project) => {
      if (project.status === 'closed') throw new Error('Reopen this project before revisiting a step.');
      for (const step of project.steps) {
        if (step.status === 'current') step.status = 'pending';
      }
      const step = requireStep(project, stepId);
      if (step.attempt >= 9999) throw new Error('This step has reached its revisit limit. Duplicate the project to continue.');
      step.attempt += 1;
      step.status = 'current';
      step.record_reference = null;
      step.completed_at = null;
      step.skipped_at = null;
      project.current_step_id = step.id;
      project.status = 'active';
      project.completed_at = null;
      project.closed_at = null;
    });
  }

  attachRecord(projectId: string, stepId: string, expectedAttempt: number, reference: ProjectRecordReference): Promise<Project> {
    return this.#update(projectId, (project, now) => {
      if (project.status === 'closed') throw new Error('Reopen this project before attaching a result.');
      const step = requireStep(project, stepId);
      if (step.attempt !== expectedAttempt) throw new Error('This result belongs to an earlier project step attempt.');
      if (step.record_reference?.id === reference.id) return;
      if (step.status === 'completed' || step.record_reference) throw new Error('This step already has a different result. Revisit it first.');
      step.status = 'completed';
      step.record_reference = structuredClone(reference);
      step.completed_at = now;
      step.skipped_at = null;
      advanceAfter(project, step.id, now);
    });
  }

  delete(projectId: string, retainedArchiveRecords: number): Promise<ProjectDeletionSummary> {
    return this.#serialize(async () => {
      this.#assertAvailable();
      const project = this.#require(projectId);
      const deleted = await this.#transport.deleteProject(project.id);
      this.#projects.delete(project.id);
      this.#publish();
      return {
        project_id: project.id,
        project_name: project.name,
        deleted,
        retained_archive_records: Math.max(0, Math.trunc(retainedArchiveRecords)),
      };
    });
  }

  #update(projectId: string, mutate: (project: Project, now: Rfc3339Timestamp) => void): Promise<Project> {
    return this.#serialize(async () => {
      this.#assertAvailable();
      const next = cloneProject(this.#require(projectId));
      const now = nowRfc3339();
      mutate(next, now);
      next.updated_at = now;
      const normalized = normalizeProject(next);
      await this.#transport.writeProject(normalized.id, projectJson(normalized));
      this.#projects.set(normalized.id, normalized);
      this.#publish();
      return cloneProject(normalized);
    });
  }

  async #commitNew(project: Project): Promise<void> {
    if (this.#projects.has(project.id)) throw new Error('A project with this ID already exists.');
    await this.#transport.writeProject(project.id, projectJson(project));
    this.#projects.set(project.id, project);
    this.#publish();
  }

  async #readOne(projectId: string): Promise<{ id: string; project: Project } | ProjectReadError | null> {
    const filename = `${projectId}.json`;
    try {
      parseStableId(projectId);
      const source = await this.#transport.readProject(projectId);
      if (source == null) return null;
      const project = parseProjectJson(source);
      if (project.id !== projectId) throw new Error('document ID does not match its filename');
      return { id: projectId, project };
    } catch (error) {
      return { project_id: projectId, filename, error: messageOf(error) };
    }
  }

  #require(projectId: string): Project {
    if (!isStableId(projectId)) throw new TypeError('project ID must be a valid UUID');
    const project = this.#projects.get(projectId);
    if (!project) throw new Error('Project no longer exists. Refresh Projects to continue.');
    return project;
  }

  #assertAvailable(): void {
    if (!this.#transport.available()) throw new Error('Project storage is available only in the desktop build.');
    if (this.#snapshot.repository_error) throw new Error('Project storage could not be loaded and was not changed.');
  }

  #publish(extra: Partial<Pick<ProjectRepositorySnapshot, 'read_errors'>> = {}): void {
    this.#setSnapshot({
      available: this.#transport.available(),
      loading: false,
      repository_error: null,
      projects: [...this.#projects.values()].sort((left, right) => right.updated_at.localeCompare(left.updated_at)),
      read_errors: extra.read_errors ?? this.#snapshot.read_errors,
    });
  }

  #setSnapshot(snapshot: ProjectRepositorySnapshot): void {
    this.#snapshot = cloneSnapshot(snapshot);
    for (const listener of this.#listeners) listener(this.snapshot);
  }

  #serialize<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.#mutationQueue.then(operation, operation);
    this.#mutationQueue = result.then(() => undefined, () => undefined);
    return result;
  }
}

function advanceAfter(project: Project, completedStepId: string, now: Rfc3339Timestamp): void {
  const index = project.steps.findIndex((step) => step.id === completedStepId);
  const next = [...project.steps.slice(index + 1), ...project.steps.slice(0, index)]
    .find((step) => step.status === 'pending' || step.status === 'current');
  clearCurrent(project);
  if (next) {
    next.status = 'current';
    project.current_step_id = next.id;
    project.status = 'active';
    project.completed_at = null;
  } else {
    project.current_step_id = null;
    project.status = 'completed';
    project.completed_at = now;
  }
}

function clearCurrent(project: Project): void {
  for (const step of project.steps) if (step.status === 'current') step.status = 'pending';
}

function ensureCurrent(project: Project): void {
  const existing = project.steps.find((step) => step.status === 'current');
  if (existing) {
    project.current_step_id = existing.id;
    return;
  }
  const next = project.steps.find((step) => step.status === 'pending');
  if (!next) return;
  next.status = 'current';
  project.current_step_id = next.id;
}

function allStepsFinished(project: Project): boolean {
  return project.steps.every((step) => step.status === 'completed' || step.status === 'skipped');
}

function requireStep(project: Project, stepId: string) {
  const step = project.steps.find((candidate) => candidate.id === stepId);
  if (!step) throw new Error(`Project step no longer exists: ${stepId}`);
  return step;
}

function emptySnapshot(available: boolean): ProjectRepositorySnapshot {
  return { available, loading: false, repository_error: null, projects: [], read_errors: [] };
}

function cloneSnapshot(snapshot: ProjectRepositorySnapshot): ProjectRepositorySnapshot {
  return structuredClone(snapshot);
}

function messageOf(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error && typeof error.message === 'string') return error.message;
  return error instanceof Error ? error.message : String(error);
}

export const nativeProjectTransport: ProjectTransport = {
  available: () => typeof window !== 'undefined' && Boolean(window.__TAURI_INTERNALS__),
  listProjects: () => invoke<string[]>('list_projects'),
  readProject: (projectId) => invoke<string | null>('read_project', { projectId }),
  writeProject: (projectId, json) => invoke<string>('write_project', { projectId, jsonText: json }),
  deleteProject: (projectId) => invoke<boolean>('delete_project', { projectId }),
};

export const projectRepository = new ProjectRepository();
