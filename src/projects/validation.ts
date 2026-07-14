import type { Project, ProjectDestination, ProjectStep } from '../domain/projects.js';
import { cloneProject } from '../domain/projects.js';
import { validateProject } from '../schemas/validate.js';

const DESTINATIONS = new Set<ProjectDestination>(['today', 'oracle', 'constraint', 'canvas', 'decider', 'diary']);

export function parseProjectJson(source: string): Project {
  let value: unknown;
  try {
    value = JSON.parse(source);
  } catch (error) {
    throw new TypeError(`Project JSON could not be parsed: ${messageOf(error)}`);
  }
  return normalizeProject(value);
}

export function normalizeProject(value: unknown): Project {
  if (!validateProject(value)) {
    throw new TypeError(`Project does not match v1: ${formatValidationErrors(validateProject.errors)}`);
  }
  const project = cloneProject(value as Project);
  const problems = projectSemanticProblems(project);
  if (problems.length) throw new TypeError(`Project is inconsistent: ${problems.join('; ')}`);
  return project;
}

export function projectJson(project: Project): string {
  const normalized = normalizeProject(project);
  return `${JSON.stringify(normalized, null, 2)}\n`;
}

export function projectSemanticProblems(project: Project): string[] {
  const problems: string[] = [];
  const stepIds = new Set<string>();
  const templateIds = new Set<string>();
  for (const step of project.template.steps) {
    if (templateIds.has(step.id)) problems.push(`template step ${step.id} is duplicated`);
    templateIds.add(step.id);
    validateDestinations(step, problems, `template step ${step.id}`);
  }
  if (project.steps.length !== project.template.steps.length) problems.push('step count differs from the pinned template');
  let currentCount = 0;
  for (const [index, step] of project.steps.entries()) {
    if (stepIds.has(step.id)) problems.push(`step ${step.id} is duplicated`);
    stepIds.add(step.id);
    const pinned = project.template.steps[index];
    if (!pinned || pinned.id !== step.id || pinned.title !== step.title || pinned.description !== step.description
      || pinned.destination !== step.destination || JSON.stringify(pinned.destination_options) !== JSON.stringify(step.destination_options)) {
      problems.push(`step ${step.id} differs from the pinned template`);
    }
    validateDestinations(step, problems, `step ${step.id}`);
    if (step.selected_destination && step.destination_options.length > 0
      && !step.destination_options.some((option) => option.destination === step.selected_destination)) {
      problems.push(`step ${step.id} selected destination is not an available option`);
    }
    if (!step.destination_options.length && step.selected_destination !== step.destination) {
      problems.push(`step ${step.id} selected destination must match its fixed destination`);
    }
    if (step.status === 'current') currentCount++;
    validateStepState(step, problems);
  }
  const current = project.current_step_id == null ? null : project.steps.find((step) => step.id === project.current_step_id);
  if (project.current_step_id != null && (!current || current.status !== 'current')) problems.push('current_step_id does not identify the current step');
  if (currentCount > 1) problems.push('more than one step is current');
  if ((currentCount === 1) !== (project.current_step_id !== null)) problems.push('current step and current_step_id do not agree');
  const allFinished = project.steps.every((step) => step.status === 'completed' || step.status === 'skipped');
  if (project.status === 'completed') {
    if (!allFinished || project.current_step_id !== null || !project.completed_at || project.closed_at) problems.push('completed project state is inconsistent');
  } else if (project.status === 'active') {
    if (allFinished || currentCount !== 1 || project.completed_at || project.closed_at) problems.push('active project state is inconsistent');
  } else if (!project.closed_at || project.completed_at) {
    problems.push('closed project state is inconsistent');
  }
  if (project.updated_at < project.created_at) problems.push('updated_at predates created_at');
  return problems;
}

function validateDestinations(step: Pick<ProjectStep, 'destination' | 'destination_options'>, problems: string[], label: string): void {
  if (step.destination && !DESTINATIONS.has(step.destination)) problems.push(`${label} uses an unsupported destination`);
  const seen = new Set<string>();
  for (const option of step.destination_options) {
    if (!DESTINATIONS.has(option.destination)) problems.push(`${label} offers an unsupported destination`);
    if (seen.has(option.destination)) problems.push(`${label} repeats destination ${option.destination}`);
    seen.add(option.destination);
  }
  if (step.destination_options.length && step.destination !== null) problems.push(`${label} cannot have both a fixed destination and destination options`);
  if (!step.destination_options.length && !step.destination) problems.push(`${label} needs a destination or destination options`);
}

function validateStepState(step: ProjectStep, problems: string[]): void {
  const label = `step ${step.id}`;
  if (step.status === 'completed') {
    if (!step.record_reference || !step.completed_at || step.skipped_at) problems.push(`${label} completed state lacks a record or timestamp`);
    return;
  }
  if (step.status === 'skipped') {
    if (step.record_reference || step.completed_at || !step.skipped_at) problems.push(`${label} skipped state is inconsistent`);
    return;
  }
  if (step.record_reference || step.completed_at || step.skipped_at) problems.push(`${label} unfinished state contains completion data`);
}

function formatValidationErrors(errors: unknown): string {
  if (!Array.isArray(errors)) return 'unknown schema error';
  return errors.slice(0, 5).map((error) => {
    const item = error as { instancePath?: string; message?: string };
    return `${item.instancePath || '/'} ${item.message || 'is invalid'}`;
  }).join('; ');
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
