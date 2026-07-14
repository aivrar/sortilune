import type { ArchiveRepository, NormalizedArchiveItem, SavedArchiveRecord } from '../archive/repository.js';
import type { Relation } from '../domain/archive-record.js';
import type { Project, ProjectContext, ProjectRecordReference, ProjectStep } from '../domain/projects.js';
import {
  projectContextFromRoute,
  projectRecordReference,
  projectRelation,
  relationProjectContext,
} from '../domain/projects.js';
import type { RouteReference } from '../domain/settings.js';
import type { ProjectRepository } from './repository.js';

export interface ResolvedProjectContext {
  context: ProjectContext;
  project: Project;
  step: ProjectStep;
  destination: string | null;
}

export interface ProjectRecovery {
  context: ProjectContext;
  reference: ProjectRecordReference;
  error: string;
}

export class ProjectService {
  readonly repository: ProjectRepository;
  readonly #archive: ArchiveRepository;
  #stopArchiveListener: (() => void) | null = null;
  #routeCleanup: (() => void) | null = null;
  #recoveries = new Map<string, ProjectRecovery>();

  constructor(repository: ProjectRepository, archive: ArchiveRepository) {
    this.repository = repository;
    this.#archive = archive;
  }

  async start(): Promise<void> {
    await this.repository.load();
    if (!this.#stopArchiveListener) {
      this.#stopArchiveListener = this.#archive.subscribeSaved((saved) => this.#onArchiveSaved(saved));
    }
    await this.reconcile();
  }

  resolve(route?: RouteReference): ResolvedProjectContext | null {
    const context = projectContextFromRoute(route);
    if (!context) return null;
    const project = this.repository.get(context.project_id);
    const step = project?.steps.find((candidate) => candidate.id === context.project_step_id);
    if (!project || !step || step.attempt !== context.project_step_attempt) return null;
    const destination = step.selected_destination ?? step.destination;
    if (route && route.destination !== destination) return null;
    return { context, project, step, destination };
  }

  relations(route: RouteReference | undefined, existing: readonly Relation[] = []): Relation[] {
    const resolved = this.resolve(route);
    if (!resolved || resolved.project.status === 'closed' || resolved.step.record_reference
      || resolved.step.status === 'completed' || resolved.step.status === 'skipped') {
      return existing
        .filter((relation) => relation.kind !== 'project')
        .map((relation) => structuredClone(relation));
    }
    const relation = projectRelation(resolved.context, resolved.project.template.id);
    const metadata = relation.metadata && typeof relation.metadata === 'object' && !Array.isArray(relation.metadata)
      ? relation.metadata
      : {};
    relation.metadata = {
      ...metadata,
      project_name: resolved.project.name,
      step_title: resolved.step.title,
    };
    return [
      ...existing.filter((candidate) => candidate.kind !== 'project' || candidate.target_id !== resolved.project.id),
      relation,
    ].map((candidate) => structuredClone(candidate));
  }

  createRouteHost(
    root: HTMLElement,
    route: RouteReference,
    navigate: (destination: string, params?: Record<string, string>) => Promise<void>,
  ): HTMLElement {
    this.resetRouteHost();
    const resolved = this.resolve(route);
    if (!resolved) return root;

    const content = document.createElement('div');
    content.className = 'project-route-content';
    const strip = document.createElement('section');
    strip.className = 'project-context-strip';
    strip.setAttribute('aria-label', 'Current project context');
    const copy = document.createElement('div');
    copy.className = 'project-context-copy';
    const eyebrow = document.createElement('span');
    eyebrow.className = 'project-context-eyebrow';
    const title = document.createElement('strong');
    title.className = 'project-context-title';
    const status = document.createElement('span');
    status.className = 'project-context-status';
    status.setAttribute('aria-live', 'polite');
    const back = document.createElement('button');
    back.type = 'button';
    back.className = 'btn btn-ghost project-context-return';
    back.textContent = 'Return to project';
    back.addEventListener('click', () => {
      void navigate('projects', { project_id: resolved.project.id });
    });
    copy.append(eyebrow, title, status);
    strip.append(copy, back);
    root.append(strip, content);

    const refresh = () => {
      const project = this.repository.get(resolved.project.id);
      const step = project?.steps.find((candidate) => candidate.id === resolved.step.id);
      if (!project || !step) {
        eyebrow.textContent = 'Project no longer available';
        title.textContent = resolved.step.title;
        status.textContent = 'The archived chamber result remains available.';
        return;
      }
      const index = project.steps.findIndex((candidate) => candidate.id === step.id);
      const finished = project.steps.filter((candidate) => candidate.status === 'completed' || candidate.status === 'skipped').length;
      eyebrow.textContent = `${project.name} · step ${index + 1} of ${project.steps.length}`;
      title.textContent = step.title;
      status.textContent = step.record_reference
        ? `Saved · ${finished} of ${project.steps.length} steps finished`
        : step.status === 'skipped' ? 'Skipped — you can revisit it from Projects'
          : `${finished} of ${project.steps.length} steps finished`;
    };
    const onRecovery = (event: Event) => {
      const detail = (event as CustomEvent<ProjectRecovery>).detail;
      if (contextKey(detail?.context) !== contextKey(resolved.context)) return;
      status.textContent = 'Result saved to Archive; project progress will be recovered from Projects.';
      strip.dataset.state = 'warning';
    };
    const unsubscribe = this.repository.subscribe(refresh);
    document.addEventListener('project-step-recovery-needed', onRecovery);
    refresh();
    this.#routeCleanup = () => {
      unsubscribe();
      document.removeEventListener('project-step-recovery-needed', onRecovery);
    };
    return content;
  }

  resetRouteHost(): void {
    this.#routeCleanup?.();
    this.#routeCleanup = null;
  }

  async reconcile(): Promise<number> {
    if (!this.repository.snapshot.available || this.repository.snapshot.repository_error) return 0;
    const items = await this.#archive.list();
    let recovered = 0;
    const visited = new Set<string>();
    for (const item of items) {
      if (item.status !== 'ok') continue;
      for (const relation of item.relations) {
        const context = relationProjectContext(relation);
        if (!context) continue;
        const key = contextKey(context);
        if (visited.has(key)) continue;
        visited.add(key);
        const project = this.repository.get(context.project_id);
        const step = project?.steps.find((candidate) => candidate.id === context.project_step_id);
        if (!project || !step || step.attempt !== context.project_step_attempt || step.record_reference) continue;
        try {
          await this.repository.attachRecord(project.id, step.id, step.attempt, referenceFromItem(item));
          this.#recoveries.delete(key);
          recovered++;
        } catch (error) {
          this.#rememberRecovery(context, referenceFromItem(item), error);
        }
      }
    }
    return recovered;
  }

  async relatedRecords(projectId: string): Promise<NormalizedArchiveItem[]> {
    const items = await this.#archive.list();
    return items.filter((item): item is NormalizedArchiveItem => item.status === 'ok'
      && item.relations.some((relation) => relation.kind === 'project' && relation.target_id === projectId));
  }

  async routeForStep(projectId: string, stepId: string): Promise<RouteReference> {
    const project = this.repository.get(projectId);
    const step = project?.steps.find((candidate) => candidate.id === stepId);
    if (!project || !step) throw new Error('This project step no longer exists.');
    if (project.status === 'closed') throw new Error('Reopen this project before continuing.');
    const destination = step.selected_destination ?? step.destination;
    if (!destination) throw new Error('Choose a chamber for this step first.');
    const params: Record<string, string> = {
      project_id: project.id,
      project_step_id: step.id,
      project_step_attempt: String(step.attempt),
    };
    if (project.template.id === 'daily-constellation' && destination !== 'today') {
      Object.assign(params, await this.#dailyRouteParams(project, destination));
    }
    return { destination, params };
  }

  async captureToday(route: RouteReference | undefined, daily: SavedArchiveRecord): Promise<SavedArchiveRecord | null> {
    const resolved = this.resolve(route);
    if (!resolved || resolved.destination !== 'today' || resolved.step.record_reference) return null;
    const key = contextKey(resolved.context);
    const recovery = this.#recoveries.get(key);
    if (recovery) {
      try {
        await this.repository.attachRecord(
          resolved.project.id,
          resolved.step.id,
          resolved.step.attempt,
          recovery.reference,
        );
        this.#recoveries.delete(key);
        return null;
      } catch {
        // Preserve the prior recovery and let normal reconciliation surface it.
      }
    }
    const relations: Relation[] = [{
      kind: 'daily-record',
      target_id: daily.record.id,
      target_schema: 'sortilune.daily-record',
      metadata: { origin: 'today-project-step' },
    }];
    return this.#archive.save({
      chamber: 'today',
      type: 'project-daily-selection',
      summary: `Today selected for ${resolved.project.name}: ${daily.record.summary}`,
      payload: {
        daily_record_id: daily.record.id,
        daily_record_path: daily.path,
        project_id: resolved.project.id,
        project_step_id: resolved.step.id,
      },
      provenance: daily.record.provenance,
      relations: this.relations(route, relations),
      ...(daily.record.algorithm ? { algorithm: daily.record.algorithm } : {}),
    });
  }

  get recoveries(): ProjectRecovery[] {
    return structuredClone([...this.#recoveries.values()]);
  }

  async #onArchiveSaved(saved: SavedArchiveRecord): Promise<void> {
    const relation = saved.record.relations.find((candidate) => relationProjectContext(candidate));
    if (!relation) return;
    const context = relationProjectContext(relation);
    if (!context) return;
    const reference = projectRecordReference(saved);
    try {
      await this.repository.attachRecord(
        context.project_id,
        context.project_step_id,
        context.project_step_attempt,
        reference,
      );
      this.#recoveries.delete(contextKey(context));
      dispatch('project-step-completed', { context, reference });
    } catch (error) {
      this.#rememberRecovery(context, reference, error);
    }
  }

  async #dailyRouteParams(project: Project, destination: string): Promise<Record<string, string>> {
    const todayReference = project.steps.find((step) => step.destination === 'today')?.record_reference;
    if (!todayReference) throw new Error('Complete the Today step before opening this chamber.');
    const selection = await this.#archive.readPath(todayReference.path);
    if (!selection || selection.status !== 'ok' || selection.type !== 'project-daily-selection') {
      throw new Error('The Project link to Today is missing or unreadable. The original Archive records were not changed.');
    }
    const selectionPayload = objectValue(selection.payload);
    const dailyPath = selectionPayload.daily_record_path;
    if (typeof dailyPath !== 'string') throw new Error('The Project link does not contain its DailyRecord path.');
    const dailyItem = await this.#archive.readPath(dailyPath);
    if (!dailyItem || dailyItem.status !== 'ok' || dailyItem.type !== 'daily-record') {
      throw new Error('The linked DailyRecord is missing or unreadable. Inspect the project timeline in Archive.');
    }
    const daily = objectValue(dailyItem.payload);
    const outputs = objectValue(daily.outputs);
    const output = objectValue(outputs[destination]);
    const base = {
      daily_record_id: dailyItem.id,
      daily_stream: destination,
    };
    if (destination === 'oracle') return {
      ...base,
      daily_card_index: valueText(output.card_index),
      daily_seed: valueText(output.illustration_seed),
    };
    if (destination === 'constraint') return {
      ...base,
      daily_category: valueText(output.category),
      daily_item_index: valueText(output.item_index),
    };
    if (destination === 'canvas') return {
      ...base,
      daily_generator: valueText(output.generator),
      daily_seed: valueText(output.seed),
    };
    if (destination === 'diary') return {
      ...base,
      daily_date: valueText(daily.local_date),
      daily_prompt_index: valueText(output.prompt_index),
      daily_word_index: valueText(output.word_index),
      daily_number: valueText(output.number),
      daily_color: valueText(output.color),
      daily_direction: valueText(output.direction),
    };
    throw new Error(`${destination} does not accept a Today-derived project handoff.`);
  }

  #rememberRecovery(context: ProjectContext, reference: ProjectRecordReference, error: unknown): void {
    const recovery = { context, reference, error: messageOf(error) };
    this.#recoveries.set(contextKey(context), recovery);
    dispatch('project-step-recovery-needed', recovery);
  }
}

function referenceFromItem(item: NormalizedArchiveItem): ProjectRecordReference {
  return {
    id: item.record.id,
    path: item.path,
    chamber: item.record.chamber,
    type: item.record.type,
    summary: item.record.summary,
    created_at: item.record.created_at,
  };
}

function contextKey(context: ProjectContext | null | undefined): string {
  return context ? `${context.project_id}/${context.project_step_id}/${context.project_step_attempt}` : '';
}

function dispatch(type: string, detail: unknown): void {
  if (typeof document !== 'undefined') document.dispatchEvent(new CustomEvent(type, { detail }));
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function objectValue(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function valueText(value: unknown): string {
  if (value === undefined || value === null) throw new Error('The linked DailyRecord does not contain the expected chamber input.');
  return String(value);
}
