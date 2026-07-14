import type { Relation } from './archive-record.js';
import type { Rfc3339Timestamp, StableId } from './identifiers.js';
import { createStableId, nowRfc3339, parseStableId } from './identifiers.js';
import type { RouteReference } from './settings.js';
import type { SavedArchiveRecord } from '../archive/repository.js';

export type ProjectStatus = 'active' | 'completed' | 'closed';
export type ProjectStepStatus = 'pending' | 'current' | 'completed' | 'skipped';
export type ProjectDestination = 'today' | 'oracle' | 'constraint' | 'canvas' | 'decider' | 'diary';

export interface ProjectDestinationOption {
  destination: ProjectDestination;
  label: string;
  description: string;
}

export interface ProjectTemplateStep {
  id: string;
  title: string;
  description: string;
  destination: ProjectDestination | null;
  destination_options: ProjectDestinationOption[];
}

export interface ProjectTemplate {
  id: string;
  version: number;
  name: string;
  description: string;
  steps: ProjectTemplateStep[];
}

export interface ProjectRecordReference {
  id: StableId;
  path: string;
  chamber: string;
  type: string;
  summary: string;
  created_at: Rfc3339Timestamp;
}

export interface ProjectStep extends ProjectTemplateStep {
  selected_destination: ProjectDestination | null;
  attempt: number;
  status: ProjectStepStatus;
  note: string;
  record_reference: ProjectRecordReference | null;
  completed_at: Rfc3339Timestamp | null;
  skipped_at: Rfc3339Timestamp | null;
}

export interface Project {
  schema: 'sortilune.project';
  schema_version: 1;
  id: StableId;
  name: string;
  status: ProjectStatus;
  created_at: Rfc3339Timestamp;
  updated_at: Rfc3339Timestamp;
  completed_at: Rfc3339Timestamp | null;
  closed_at: Rfc3339Timestamp | null;
  current_step_id: string | null;
  notes: string;
  template: ProjectTemplate;
  steps: ProjectStep[];
}

export interface ProjectContext {
  project_id: StableId;
  project_step_id: string;
  project_step_attempt: number;
}

export interface ProjectHandoffModel {
  schema: 'sortilune.project-handoff';
  schema_version: 1;
  project_id: StableId;
  name: string;
  status: ProjectStatus;
  template: ProjectTemplate;
  notes: string;
  records: Array<ProjectRecordReference & { step_id: string; step_title: string }>;
}

const PROJECT_STEP_ID_PATTERN = /^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u;

export function createProject(template: ProjectTemplate, name: string, timestamp = nowRfc3339()): Project {
  const normalizedName = normalizeProjectName(name);
  const templateSnapshot = cloneTemplate(template);
  const steps = templateSnapshot.steps.map((step, index): ProjectStep => ({
    ...clone(step),
    selected_destination: step.destination_options.length ? null : step.destination,
    attempt: 1,
    status: index === 0 ? 'current' : 'pending',
    note: '',
    record_reference: null,
    completed_at: null,
    skipped_at: null,
  }));
  return {
    schema: 'sortilune.project',
    schema_version: 1,
    id: createStableId(),
    name: normalizedName,
    status: 'active',
    created_at: timestamp,
    updated_at: timestamp,
    completed_at: null,
    closed_at: null,
    current_step_id: steps[0]!.id,
    notes: '',
    template: templateSnapshot,
    steps,
  };
}

export function duplicateProject(source: Project, timestamp = nowRfc3339()): Project {
  const copy = createProject(source.template, `${source.name} copy`, timestamp);
  copy.notes = source.notes;
  copy.steps = copy.steps.map((step, index) => ({
    ...step,
    note: source.steps[index]?.note ?? '',
    selected_destination: source.steps[index]?.selected_destination ?? step.selected_destination,
  }));
  return copy;
}

export function normalizeProjectName(name: string): string {
  const value = String(name ?? '').trim().replace(/\s+/gu, ' ');
  if (!value || value.length > 120) throw new TypeError('project name must contain 1 to 120 characters');
  return value;
}

export function normalizeProjectNote(note: string, maximum = 20_000): string {
  const value = String(note ?? '').replace(/\r\n?/gu, '\n');
  if (value.length > maximum) throw new TypeError(`project note must contain no more than ${maximum.toLocaleString()} characters`);
  return value;
}

export function projectContextFromRoute(route?: RouteReference): ProjectContext | null {
  const projectId = route?.params.project_id;
  const stepId = route?.params.project_step_id;
  const attempt = Number(route?.params.project_step_attempt);
  if (!projectId || !stepId || !PROJECT_STEP_ID_PATTERN.test(stepId)
    || !Number.isInteger(attempt) || attempt < 1 || attempt > 9999) return null;
  try {
    return { project_id: parseStableId(projectId), project_step_id: stepId, project_step_attempt: attempt };
  } catch {
    return null;
  }
}

export function projectRelation(context: ProjectContext, templateId?: string): Relation {
  return {
    kind: 'project',
    target_id: context.project_id,
    target_schema: 'sortilune.project',
    metadata: {
      step_id: context.project_step_id,
      step_attempt: context.project_step_attempt,
      ...(templateId ? { template_id: templateId } : {}),
    },
  };
}

export function relationProjectContext(relation: Relation): ProjectContext | null {
  if (relation.kind !== 'project' || !relation.metadata || typeof relation.metadata !== 'object' || Array.isArray(relation.metadata)) return null;
  const stepId = relation.metadata.step_id;
  const attempt = relation.metadata.step_attempt;
  if (typeof stepId !== 'string' || !PROJECT_STEP_ID_PATTERN.test(stepId)
    || typeof attempt !== 'number' || !Number.isInteger(attempt) || attempt < 1 || attempt > 9999) return null;
  try {
    return { project_id: parseStableId(relation.target_id), project_step_id: stepId, project_step_attempt: attempt };
  } catch {
    return null;
  }
}

export function projectRecordReference(saved: SavedArchiveRecord): ProjectRecordReference {
  return {
    id: saved.record.id,
    path: saved.path,
    chamber: saved.record.chamber,
    type: saved.record.type,
    summary: saved.record.summary,
    created_at: saved.record.created_at,
  };
}

export function projectHandoff(project: Project): ProjectHandoffModel {
  return {
    schema: 'sortilune.project-handoff',
    schema_version: 1,
    project_id: project.id,
    name: project.name,
    status: project.status,
    template: cloneTemplate(project.template),
    notes: project.notes,
    records: project.steps.flatMap((step) => step.record_reference ? [{
      ...clone(step.record_reference),
      step_id: step.id,
      step_title: step.title,
    }] : []),
  };
}

export function cloneProject(project: Project): Project {
  return clone(project);
}

export function cloneTemplate(template: ProjectTemplate): ProjectTemplate {
  return clone(template);
}

function clone<T>(value: T): T {
  return structuredClone(value);
}
