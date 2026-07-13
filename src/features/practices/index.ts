import type { NormalizedArchiveItem } from '../../archive/repository.js';
import type { AppContext } from '../../domain/contracts.js';
import { assignmentForDate, type PracticeAssignment, type PracticeDraft, type PracticePlan } from '../../domain/practices.js';
import { nowRfc3339 } from '../../domain/identifiers.js';
import { currentLocalDate } from '../today/time.js';
import { clear, h } from '../../lib/dom.js';
import { toast } from '../../lib/notify.js';
import { PRACTICE_STARTERS } from '../../practices/starters.js';
import { ActionBar, Dialog, EmptyState, ErrorState, Skeleton, type DialogController } from '../../ui/primitives.js';

export const id = 'practices';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
let rootElement: HTMLElement | null = null;
let context: AppContext | null = null;
let unsubscribe: (() => void) | null = null;
let activeDialog: DialogController | null = null;
let history: NormalizedArchiveItem[] = [];
let loadingHistory = false;
let busy = false;

export async function mount(root: HTMLElement, appContext: AppContext): Promise<void> {
  rootElement = root;
  context = appContext;
  unsubscribe?.();
  unsubscribe = appContext.practices.subscribe(() => render());
  render();
  await refreshHistory();
}

export function unmount(): void {
  unsubscribe?.();
  unsubscribe = null;
  activeDialog?.close();
  activeDialog = null;
  rootElement = null;
  context = null;
  history = [];
  busy = false;
}

function render(): void {
  if (!rootElement || !context) return;
  clear(rootElement);
  const snapshot = context.practices.snapshot;
  const body: HTMLElement[] = [];
  if (!snapshot.available) {
    body.push(ErrorState('Practices need the desktop app', 'Plans are stored locally beside the rest of your Sortilune data.'));
  } else if (snapshot.loading) body.push(Skeleton(4));
  else if (snapshot.error) body.push(ErrorState('Practice plans could not be read', snapshot.error));
  else {
    body.push(starterSection());
    body.push(planSection(snapshot.store.plans));
  }
  rootElement.append(h('div', { class: 'chamber-frame practices-frame reveal' }, [
    h('header', { class: 'practices-header' }, [
      h('div', null, [
        h('div', { class: 'chamber-id' }, ['Workspace · Practices']),
        h('h1', { class: 'chamber-title-big', 'data-page-title': 'true', tabindex: -1 }, ['Practices']),
        h('p', { class: 'chamber-tagline' }, ['Optional creative prompts with rest, skip, pause, and stop built in.']),
      ]),
      actionButton('New custom plan', () => openPlanDialog(), 'btn btn-primary', busy || !snapshot.available),
    ]),
    h('div', { class: 'practices-body' }, body),
  ]));
}

function starterSection(): HTMLElement {
  return h('section', { class: 'practice-starters', 'aria-labelledby': 'practice-starters-title' }, [
    h('div', { class: 'practice-section-heading' }, [
      h('div', null, [h('span', { class: 'practice-kicker' }, ['Start gently']), h('h2', { id: 'practice-starters-title' }, ['Choose a small rhythm'])]),
      h('p', { class: 'muted' }, ['These are creative suggestions, not treatment plans or performance targets.']),
    ]),
    h('div', { class: 'practice-starter-grid' }, PRACTICE_STARTERS.map((starter) => h('article', { class: 'practice-starter-card' }, [
      h('span', { class: 'practice-starter-mark', 'aria-hidden': 'true' }, ['◌']),
      h('h3', null, [starter.name]),
      h('p', { class: 'muted' }, [starter.description]),
      h('p', { class: 'small' }, [`${starter.activities.length} prompts · ${starter.eligible_weekdays.length === 7 ? 'every day eligible' : 'weekdays'}`]),
      actionButton(`Use ${starter.name}`, () => createPlan(starter), 'btn', busy),
    ]))),
  ]);
}

function planSection(plans: PracticePlan[]): HTMLElement {
  return h('section', { class: 'practice-plans', 'aria-labelledby': 'practice-plans-title' }, [
    h('div', { class: 'practice-section-heading' }, [
      h('div', null, [h('span', { class: 'practice-kicker' }, ['Your plans']), h('h2', { id: 'practice-plans-title' }, ['Today’s invitations'])]),
      loadingHistory ? h('span', { class: 'small muted', role: 'status' }, ['Reading history…']) : null,
    ]),
    plans.length ? h('div', { class: 'practice-plan-grid' }, plans.map(planCard))
      : EmptyState('No practice plans yet', 'Choose a starter or make a custom plan. Nothing counts against you when you skip or stop.'),
  ]);
}

function planCard(plan: PracticePlan): HTMLElement {
  const date = currentLocalDate();
  const assignment = assignmentForDate(plan, date);
  const outcome = history.find((item) => objectValue(item.payload).plan_id === plan.id && objectValue(item.payload).local_date === date);
  return h('article', { class: `practice-plan-card panel is-${plan.status}` }, [
    h('div', { class: 'spread' }, [
      h('div', null, [h('span', { class: 'practice-status' }, [statusLabel(plan.status)]), h('h3', null, [plan.name])]),
      h('span', { class: 'small muted mono' }, [plan.eligible_weekdays.map((day) => WEEKDAYS[day]).join(' ')]),
    ]),
    outcome ? h('div', { class: 'practice-assignment is-recorded' }, [
      h('span', { class: 'practice-kicker' }, [outcome.type === 'practice-completion' ? 'Completed today' : 'Skipped today']),
      h('strong', null, [String(objectValue(outcome.payload).activity || outcome.summary)]),
      objectValue(outcome.payload).reflection ? h('p', { class: 'muted' }, [String(objectValue(outcome.payload).reflection)]) : null,
    ]) : assignment ? h('div', { class: 'practice-assignment' }, [
      h('span', { class: 'practice-kicker' }, ['Today']),
      h('strong', null, [assignment.activity]),
      h('p', { class: 'small muted' }, ['Do it, adapt it, skip it, or ignore it. There is no streak.']),
      ActionBar({
        label: `${plan.name} assignment actions`,
        primary: [actionButton('Mark complete', () => openOutcomeDialog(plan, assignment, 'completed'), 'btn btn-primary', busy)],
        secondary: [actionButton('Skip today', () => openOutcomeDialog(plan, assignment, 'skipped'), 'btn btn-ghost', busy)],
      }),
    ]) : h('p', { class: 'practice-rest muted' }, [plan.status === 'active' ? 'Rest day · no prompt scheduled.' : `${statusLabel(plan.status)} · no prompt scheduled.`]),
    h('div', { class: 'practice-plan-actions' }, [
      actionButton('Edit', () => openPlanDialog(plan), 'btn btn-small', busy),
      plan.status === 'active'
        ? actionButton('Pause', () => setStatus(plan, 'paused'), 'btn btn-small', busy)
        : actionButton('Resume', () => setStatus(plan, 'active'), 'btn btn-small', busy),
      plan.status !== 'stopped' ? actionButton('Stop', () => setStatus(plan, 'stopped'), 'btn btn-small btn-ghost', busy) : null,
      plan.status === 'stopped' ? actionButton('Delete plan', () => deletePlan(plan), 'btn btn-small btn-danger', busy) : null,
    ]),
  ]);
}

function openPlanDialog(plan?: PracticePlan): void {
  if (!context || busy) return;
  const name = h('input', { class: 'input', maxlength: 120, value: plan?.name ?? '', placeholder: 'Plan name' }) as HTMLInputElement;
  const activities = h('textarea', {
    class: 'textarea', rows: 7, maxlength: 6000,
    value: plan?.activities.map((activity) => activity.title).join('\n') ?? '',
    placeholder: 'One optional activity per line',
  }) as HTMLTextAreaElement;
  const selected = new Set(plan?.eligible_weekdays ?? [1, 2, 3, 4, 5]);
  const checks = WEEKDAYS.map((day, index) => h('label', { class: 'practice-day-check' }, [
    h('input', { type: 'checkbox', value: index, checked: selected.has(index) ? true : null }), h('span', null, [day]),
  ]));
  const save = actionButton(plan ? 'Save plan' : 'Create plan', async () => {
    if (!context || busy) return;
    const draft = {
      name: name.value,
      activities: activities.value.split(/\r?\n/u),
      eligible_weekdays: checks.filter((label) => (label.querySelector('input') as HTMLInputElement).checked)
        .map((label) => Number((label.querySelector('input') as HTMLInputElement).value)),
    };
    busy = true;
    save.disabled = true;
    try {
      if (plan) await context.practices.update(plan.id, draft);
      else await context.practices.create(draft);
      activeDialog?.close();
      toast(plan ? 'Practice plan updated.' : 'Practice plan created.', 'success');
    } catch (error) {
      toast(messageOf(error), 'danger');
      save.disabled = false;
      name.focus();
    } finally { busy = false; render(); }
  }, 'btn btn-primary');
  activeDialog?.close();
  activeDialog = Dialog({
    title: plan ? `Edit ${plan.name}` : 'New custom practice',
    initialFocus: name,
    content: [
      h('p', { class: 'muted small' }, ['Use ordinary creative, observation, reading/listening, or screen-break activities. Plans are optional prompts, not health advice.']),
      h('label', null, [h('span', { class: 'label' }, ['Plan name']), name]),
      h('label', null, [h('span', { class: 'label' }, ['Activities · one per line']), activities]),
      h('fieldset', { class: 'practice-days' }, [h('legend', { class: 'label' }, ['Eligible days']), ...checks]),
      ActionBar({ label: 'Plan editor actions', primary: [save], secondary: [actionButton('Cancel', () => activeDialog?.close(), 'btn')] }),
    ],
  });
  activeDialog.open();
}

function openOutcomeDialog(plan: PracticePlan, assignment: PracticeAssignment, outcome: 'completed' | 'skipped'): void {
  const reflection = h('textarea', { class: 'textarea', rows: 4, maxlength: 2000, placeholder: 'Optional note or reflection' }) as HTMLTextAreaElement;
  const save = actionButton(outcome === 'completed' ? 'Save completion' : 'Save skip', async () => {
    save.disabled = true;
    try {
      await recordOutcome(plan, assignment, outcome, reflection.value);
      activeDialog?.close();
    } catch (error) {
      toast(messageOf(error), 'danger');
      save.disabled = false;
    }
  }, 'btn btn-primary');
  activeDialog?.close();
  activeDialog = Dialog({
    title: outcome === 'completed' ? 'Mark complete' : 'Skip today',
    initialFocus: reflection,
    content: [
      h('p', null, [assignment.activity]),
      h('p', { class: 'small muted' }, [outcome === 'completed' ? 'A descriptive record will be added to Archive.' : 'Skipping is neutral and does not break anything.']),
      h('label', null, [h('span', { class: 'label' }, ['Optional reflection']), reflection]),
      ActionBar({ label: 'Practice outcome actions', primary: [save], secondary: [actionButton('Cancel', () => activeDialog?.close(), 'btn')] }),
    ],
  });
  activeDialog.open();
}

async function recordOutcome(plan: PracticePlan, assignment: PracticeAssignment, outcome: 'completed' | 'skipped', reflection: string): Promise<void> {
  if (!context) return;
  const at = nowRfc3339();
  await context.archive.save({
    chamber: 'practice',
    type: outcome === 'completed' ? 'practice-completion' : 'practice-skip',
    summary: `${outcome === 'completed' ? 'Completed' : 'Skipped'} ${plan.name}: ${assignment.activity}`,
    payload: { ...assignment, plan_id: plan.id, activity: assignment.activity, outcome, reflection: reflection.trim() },
    provenance: { source: { id: 'practice-plan', label: 'Local practice plan', kind: 'system' }, fetched_at: at, raw: `${plan.id}:${assignment.local_date}:v1` },
    relations: [{ kind: 'practice', target_id: plan.id, target_schema: 'sortilune.practice-plan', metadata: { plan_name: plan.name } }],
    algorithm: { id: 'sortilune.practice-assignment', version: 1, parameters: { local_date: assignment.local_date } },
  });
  await refreshHistory();
  toast(outcome === 'completed' ? 'Practice completion saved.' : 'Practice skip saved without penalty.', 'success');
}

async function createPlan(draft: PracticeDraft): Promise<void> {
  if (!context || busy) return;
  busy = true;
  render();
  try { await context.practices.create(draft); toast(`${draft.name} added.`, 'success'); }
  catch (error) { toast(messageOf(error), 'danger'); }
  finally { busy = false; render(); }
}

async function setStatus(plan: PracticePlan, status: PracticePlan['status']): Promise<void> {
  if (!context || busy) return;
  busy = true;
  try { await context.practices.setStatus(plan.id, status); toast(`${plan.name} is ${status}.`, 'success'); }
  catch (error) { toast(messageOf(error), 'danger'); }
  finally { busy = false; render(); }
}

async function deletePlan(plan: PracticePlan): Promise<void> {
  if (!context || busy) return;
  busy = true;
  try { await context.practices.delete(plan.id); toast(`${plan.name} removed. Its Archive history remains.`, 'success'); }
  catch (error) { toast(messageOf(error), 'danger'); }
  finally { busy = false; render(); }
}

async function refreshHistory(): Promise<void> {
  if (!context) return;
  loadingHistory = true;
  render();
  try {
    const items = await context.archive.listChamber('practice');
    history = items.filter((item): item is NormalizedArchiveItem => item.status === 'ok');
  } catch (error) {
    toast(`Practice history is unavailable: ${messageOf(error)}`, 'danger');
  } finally { loadingHistory = false; render(); }
}

function actionButton(label: string, action: (() => void | Promise<void>) | undefined, className = 'btn', disabled = false): HTMLButtonElement {
  return h('button', { class: className, type: 'button', disabled, onclick: action }, [label]) as HTMLButtonElement;
}
function objectValue(value: unknown): Record<string, unknown> { return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}; }
function statusLabel(status: PracticePlan['status']): string { return status === 'active' ? 'Active' : status === 'paused' ? 'Paused' : 'Stopped'; }
function messageOf(error: unknown): string { return error instanceof Error ? error.message : String(error); }
