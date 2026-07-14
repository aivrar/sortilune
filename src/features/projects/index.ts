import type { AppContext } from '../../domain/contracts.js';
import type { JsonValue } from '../../domain/archive-record.js';
import type { Project, ProjectStep, ProjectTemplate } from '../../domain/projects.js';
import { projectHandoff } from '../../domain/projects.js';
import type { RouteReference } from '../../domain/settings.js';
import { clear, h } from '../../lib/dom.js';
import { toast } from '../../lib/notify.js';
import { createReceipt, downloadReceipt } from '../../receipts/receipt.js';
import { BUILT_IN_PROJECT_TEMPLATES } from '../../projects/templates.js';
import { ActionBar, Dialog, EmptyState, ErrorState, ResultStage, Skeleton, type DialogController } from '../../ui/primitives.js';

export const id = 'projects';

let rootElement: HTMLElement | null = null;
let context: AppContext | null = null;
let routeReference: RouteReference | undefined;
let unsubscribe: (() => void) | null = null;
let activeDialog: DialogController | null = null;
let busy = false;
let liveMessage = '';

export function mount(root: HTMLElement, appContext: AppContext, route?: RouteReference): void {
  rootElement = root;
  context = appContext;
  routeReference = route;
  unsubscribe?.();
  unsubscribe = appContext.projects.repository.subscribe(() => render());
  render();
}

export function unmount(): void {
  unsubscribe?.();
  unsubscribe = null;
  activeDialog?.close();
  activeDialog = null;
  rootElement = null;
  context = null;
  routeReference = undefined;
  busy = false;
  liveMessage = '';
}

function render(): void {
  if (!rootElement || !context) return;
  clear(rootElement);
  const projectId = routeReference?.params.project_id;
  const project = projectId ? context.projects.repository.get(projectId) : null;
  if (projectId && !project) renderMissingProject(projectId);
  else if (project) renderProject(project);
  else renderLanding();
}

function renderLanding(): void {
  if (!rootElement || !context) return;
  const snapshot = context.projects.repository.snapshot;
  const active = snapshot.projects.filter((project) => project.status === 'active');
  const history = snapshot.projects.filter((project) => project.status !== 'active');
  const body: HTMLElement[] = [];
  if (!snapshot.available) {
    body.push(ErrorState(
      'Projects need the desktop app',
      'Project files live beside your other Sortilune app data and are unavailable in this browser-only preview.',
    ));
  } else if (snapshot.loading) {
    body.push(Skeleton(5));
  } else if (snapshot.repository_error) {
    body.push(ErrorState('Projects could not be read', snapshot.repository_error, actionButton('Try again', () => reload(), 'btn btn-primary')));
  } else {
    body.push(h('section', { class: 'project-template-section', 'aria-labelledby': 'project-template-title' }, [
      h('div', { class: 'project-section-heading' }, [
        h('div', null, [
          h('span', { class: 'project-kicker' }, ['Start a guided workspace']),
          h('h2', { id: 'project-template-title' }, ['Choose a shape for the work']),
        ]),
        h('p', { class: 'muted' }, ['Each template is a small path through chambers you already know.']),
      ]),
      h('div', { class: 'project-template-grid' }, BUILT_IN_PROJECT_TEMPLATES.map(templateCard)),
    ]));

    body.push(h('section', { class: 'project-list-section', 'aria-labelledby': 'active-projects-title' }, [
      h('div', { class: 'project-section-heading' }, [
        h('div', null, [h('span', { class: 'project-kicker' }, ['Resume']), h('h2', { id: 'active-projects-title' }, ['Active projects'])]),
        active.length ? h('span', { class: 'badge badge-accent' }, [`${active.length} open`]) : null,
      ]),
      active.length
        ? h('div', { class: 'project-card-grid' }, active.map(projectCard))
        : EmptyState('No active projects', 'Choose a template above when you want several chambers to feel like one session.'),
    ]));

    if (history.length) {
      body.push(h('details', { class: 'project-history panel' }, [
        h('summary', null, [`Completed and closed · ${history.length}`]),
        h('div', { class: 'project-card-grid' }, history.map(projectCard)),
      ]));
    }
    if (snapshot.read_errors.length) {
      body.push(h('section', { class: 'project-read-errors panel', role: 'status' }, [
        h('h2', null, ['Files needing attention']),
        h('p', { class: 'muted' }, ['These project files were left untouched. Other projects remain usable.']),
        h('ul', null, snapshot.read_errors.map((error) => h('li', null, [
          h('code', null, [error.filename]), ` — ${error.error}`,
        ]))),
      ]));
    }
  }

  rootElement.append(h('div', { class: 'chamber-frame projects-frame reveal' }, [
    projectsHeader('Workspace · Projects', 'Projects', 'Combine chambers into a gentle, resumable path without hiding the individual results.'),
    h('div', { class: 'projects-landing' }, body),
    liveRegion(),
  ]));
}

function templateCard(template: ProjectTemplate): HTMLElement {
  return h('article', { class: `project-template-card project-template-${template.id}` }, [
    h('div', { class: 'project-template-mark', 'aria-hidden': 'true' }, [template.id === 'creative-session' ? '✦' : template.id === 'decision-reflection' ? '◇' : '☼']),
    h('div', { class: 'project-template-copy' }, [
      h('h3', null, [template.name]),
      h('p', null, [template.description]),
    ]),
    h('ol', { class: 'project-template-steps', 'aria-label': `${template.name} steps` }, template.steps.map((step) => h('li', null, [step.title]))),
    actionButton(`Start ${template.name}`, () => openCreateDialog(template), 'btn btn-primary'),
  ]);
}

function projectCard(project: Project): HTMLElement {
  const finished = finishedCount(project);
  const current = project.steps.find((step) => step.id === project.current_step_id);
  return h('article', { class: `project-card is-${project.status}` }, [
    h('div', { class: 'project-card-topline' }, [
      h('span', { class: `project-status project-status-${project.status}` }, [statusLabel(project.status)]),
      h('span', { class: 'small muted' }, [formatDate(project.updated_at)]),
    ]),
    h('h3', null, [project.name]),
    h('p', { class: 'project-card-template' }, [project.template.name, ` · v${project.template.version}`]),
    progressView(project, `${project.name} progress`),
    h('p', { class: 'project-card-next' }, [
      project.status === 'completed' ? 'All steps finished.'
        : project.status === 'closed' ? 'Closed with its progress preserved.'
          : current ? `Next: ${current.title}` : `${finished} steps finished`,
    ]),
    actionButton(project.status === 'active' ? 'Resume project' : 'Open project', () => navigateProject(project.id), 'btn'),
  ]);
}

function renderProject(project: Project): void {
  if (!rootElement || !context) return;
  const current = project.steps.find((step) => step.id === project.current_step_id) ?? null;
  const currentIndex = current ? project.steps.indexOf(current) : -1;
  const records = project.steps.filter((step) => step.record_reference);
  const detail = h('div', { class: 'project-detail' }, [
    h('div', { class: 'project-detail-nav' }, [
      actionButton('← All projects', () => context?.navigate('projects'), 'btn btn-ghost'),
      h('span', { class: `project-status project-status-${project.status}` }, [statusLabel(project.status)]),
    ]),
    h('header', { class: 'project-detail-header' }, [
      h('div', null, [
        h('span', { class: 'project-kicker' }, [`${project.template.name} · template v${project.template.version}`]),
        h('h1', { class: 'chamber-title-big', 'data-page-title': 'true', tabindex: -1 }, [project.name]),
        h('p', { class: 'chamber-tagline' }, [project.template.description]),
      ]),
      h('div', { class: 'project-detail-progress' }, [
        h('strong', null, [`${finishedCount(project)} / ${project.steps.length}`]),
        h('span', { class: 'small muted' }, ['steps finished']),
      ]),
    ]),
    progressView(project, `${project.name} progress`),
    project.status === 'closed'
      ? closedPanel(project)
      : project.status === 'completed'
        ? completionPanel(project, records)
        : current ? currentStepPanel(project, current, currentIndex) : ErrorState('No current step', 'This project is readable but its next step could not be determined.'),
    h('div', { class: 'project-detail-grid' }, [
      stepTimeline(project),
      projectNotes(project),
    ]),
    projectManagement(project),
    liveRegion(),
  ]);
  rootElement.append(h('div', { class: 'chamber-frame projects-frame projects-detail-frame reveal' }, [detail]));
}

function currentStepPanel(project: Project, step: ProjectStep, index: number): HTMLElement {
  const destination = step.selected_destination ?? step.destination;
  const previous = project.steps[index - 1];
  const next = project.steps[index + 1];
  return ResultStage({
    label: 'Current project step',
    status: 'result',
    className: 'project-current-stage panel-raised',
    children: [
      h('div', { class: 'project-current-heading' }, [
        h('span', { class: 'project-step-number' }, [`${index + 1}`]),
        h('div', null, [
          h('span', { class: 'project-kicker' }, ['Current step']),
          h('h2', null, [step.title]),
          h('p', { class: 'muted' }, [step.description]),
        ]),
      ]),
      step.destination_options.length ? destinationChoice(project, step) : null,
      h('label', { class: 'project-step-note' }, [
        h('span', { class: 'label' }, ['Step note']),
        h('textarea', {
          class: 'textarea',
          rows: 3,
          maxlength: 5000,
          value: step.note,
          placeholder: 'A thought to carry into this step…',
          onchange: (event: Event) => saveStepNote(project.id, step.id, (event.currentTarget as HTMLTextAreaElement).value),
        }),
      ]),
      ActionBar({
        label: 'Current step actions',
        primary: [actionButton(destination ? `Open ${destinationLabel(destination)}` : 'Choose a chamber', () => openStep(project, step), 'btn btn-primary', busy || !destination)],
        secondary: [
          actionButton('Previous', () => move(project.id, -1), 'btn', busy || !previous || isFinished(previous)),
          actionButton('Next', () => move(project.id, 1), 'btn', busy || !next || isFinished(next)),
          actionButton('Skip for now', () => skip(project.id, step.id), 'btn btn-ghost', busy),
        ],
      }),
    ],
  });
}

function destinationChoice(project: Project, step: ProjectStep): HTMLElement {
  const select = h('select', {
    class: 'select',
    value: step.selected_destination ?? '',
    'aria-label': 'Chamber for this project step',
    onchange: (event: Event) => selectDestination(project.id, step.id, (event.currentTarget as HTMLSelectElement).value),
  }, [
    h('option', { value: '' }, ['Choose a chamber…']),
    ...step.destination_options.map((option) => h('option', { value: option.destination }, [option.label])),
  ]);
  const selected = step.destination_options.find((option) => option.destination === step.selected_destination);
  return h('div', { class: 'project-destination-choice' }, [
    h('label', null, [h('span', { class: 'label' }, ['Follow today into']), select]),
    h('p', { class: 'small muted' }, [selected?.description ?? 'The choice is stored with this project and can be changed until the step is completed.']),
  ]);
}

function stepTimeline(project: Project): HTMLElement {
  return h('section', { class: 'project-timeline', 'aria-labelledby': 'project-timeline-title' }, [
    h('div', { class: 'project-section-heading' }, [
      h('div', null, [h('span', { class: 'project-kicker' }, ['Path']), h('h2', { id: 'project-timeline-title' }, ['Project timeline'])]),
      actionButton('View in Archive', () => openArchive(project.id), 'btn btn-small'),
    ]),
    h('ol', { class: 'project-step-list' }, project.steps.map((step, index) => h('li', { class: `project-step-item is-${step.status}` }, [
      h('div', { class: 'project-step-rail', 'aria-hidden': 'true' }, [
        h('span', { class: 'project-step-dot' }, [step.status === 'completed' ? '✓' : step.status === 'skipped' ? '–' : String(index + 1)]),
      ]),
      h('article', { class: 'project-step-card' }, [
        h('div', { class: 'project-step-card-heading' }, [
          h('div', null, [h('h3', null, [step.title]), h('span', { class: 'small muted' }, [stepStatusLabel(step.status)])]),
          step.status === 'completed' || step.status === 'skipped'
            ? actionButton('Revisit', () => revisit(project.id, step.id), 'btn btn-small btn-ghost', busy || project.status === 'closed')
            : null,
        ]),
        h('p', { class: 'muted' }, [step.description]),
        step.note ? h('p', { class: 'project-step-saved-note' }, [step.note]) : null,
        step.record_reference ? h('div', { class: 'project-record-reference' }, [
          h('span', { class: 'project-record-mark', 'aria-hidden': 'true' }, ['↳']),
          h('span', null, [
            h('strong', null, [step.record_reference.summary]),
            h('span', { class: 'small muted' }, [`${destinationLabel(step.record_reference.chamber)} · ${formatDate(step.record_reference.created_at)}`]),
          ]),
          actionButton('Open record', () => openArchive(project.id, step.record_reference?.id), 'btn btn-small'),
        ]) : null,
      ]),
    ]))),
  ]);
}

function projectNotes(project: Project): HTMLElement {
  const handoff = projectHandoff(project);
  return h('aside', { class: 'project-notes panel' }, [
    h('span', { class: 'project-kicker' }, ['Workspace notes']),
    h('h2', null, ['Keep the thread']),
    h('p', { class: 'muted small' }, ['These notes belong to the project. Chamber results remain separate Archive records.']),
    h('label', null, [
      h('span', { class: 'label' }, ['Project notes']),
      h('textarea', {
        class: 'textarea project-notes-field',
        maxlength: 20000,
        value: project.notes,
        placeholder: 'Questions, motifs, or a direction for the next step…',
        onchange: (event: Event) => saveNotes(project.id, (event.currentTarget as HTMLTextAreaElement).value),
      }),
    ]),
    h('div', { class: 'project-handoff-summary' }, [
      h('strong', null, ['Journal handoff ready']),
      h('span', { class: 'small muted' }, [`${handoff.records.length} ordered record reference${handoff.records.length === 1 ? '' : 's'} · no hidden state`]),
    ]),
  ]);
}

function projectManagement(project: Project): HTMLElement {
  return h('section', { class: 'project-management panel', 'aria-labelledby': 'project-management-title' }, [
    h('div', null, [
      h('span', { class: 'project-kicker' }, ['Workspace controls']),
      h('h2', { id: 'project-management-title' }, ['Manage project']),
    ]),
    h('div', { class: 'project-management-actions' }, [
      actionButton('Rename', () => openRenameDialog(project), 'btn', busy),
      actionButton('Duplicate', () => duplicate(project.id), 'btn', busy),
      actionButton('Export receipt', () => exportProjectReceipt(project), 'btn', busy),
      actionButton('Print journal', () => context?.navigate('journal', { project_id: project.id }), 'btn', busy),
      project.status === 'closed'
        ? actionButton('Reopen', () => reopen(project.id), 'btn', busy)
        : actionButton('Close project', () => closeProject(project.id), 'btn', busy),
      actionButton('Delete project…', () => openDeleteDialog(project), 'btn btn-danger', busy),
    ]),
  ]);
}

function completionPanel(project: Project, records: ProjectStep[]): HTMLElement {
  return ResultStage({
    label: 'Project completion summary',
    status: 'result',
    className: 'project-completion panel-raised',
    children: [
      h('span', { class: 'project-completion-mark', 'aria-hidden': 'true' }, ['✦']),
      h('div', null, [
        h('span', { class: 'project-kicker' }, ['Session complete']),
        h('h2', null, ['The path is gathered']),
        h('p', { class: 'muted' }, [`${records.length} chamber result${records.length === 1 ? '' : 's'} remain independently inspectable in Archive.`]),
      ]),
      ActionBar({
        label: 'Completion actions',
        primary: [actionButton('View project in Archive', () => openArchive(project.id), 'btn btn-primary')],
        secondary: [actionButton('Duplicate as a new session', () => duplicate(project.id), 'btn')],
      }),
    ],
  });
}

function closedPanel(project: Project): HTMLElement {
  return ResultStage({
    label: 'Closed project',
    status: 'idle',
    className: 'project-closed panel',
    children: [
      h('div', null, [h('h2', null, ['Progress is safely paused']), h('p', { class: 'muted' }, ['Reopen the project to continue. Its Archive records remain available either way.'])]),
      actionButton('Reopen project', () => reopen(project.id), 'btn btn-primary', busy),
    ],
  });
}

function renderMissingProject(projectId: string): void {
  if (!rootElement || !context) return;
  rootElement.append(h('div', { class: 'chamber-frame projects-frame reveal' }, [
    projectsHeader('Workspace · Projects', 'Project unavailable', 'The workspace file may have been deleted or may need attention.'),
    ErrorState(
      'This project could not be opened',
      `No readable project matches ${projectId}. Related Archive records, if any, remain untouched.`,
      ActionBar({
        label: 'Missing project actions',
        primary: [actionButton('All projects', () => context?.navigate('projects'), 'btn btn-primary')],
        secondary: [actionButton('Search Archive', () => context?.navigate('archive', { project_id: projectId }), 'btn')],
      }),
    ),
  ]));
}

function projectsHeader(kicker: string, title: string, tagline: string): HTMLElement {
  return h('header', { class: 'projects-header' }, [
    h('div', null, [
      h('div', { class: 'chamber-id' }, [kicker]),
      h('h1', { class: 'chamber-title-big', 'data-page-title': 'true', tabindex: -1 }, [title]),
      h('p', { class: 'chamber-tagline' }, [tagline]),
    ]),
    h('div', { class: 'projects-orbit', 'aria-hidden': 'true' }, [h('span'), h('span'), h('span')]),
  ]);
}

function progressView(project: Project, label: string): HTMLElement {
  return h('div', { class: 'project-progress' }, [
    h('progress', { max: project.steps.length, value: finishedCount(project), 'aria-label': label }),
    h('span', { class: 'small muted' }, [`${finishedCount(project)} of ${project.steps.length}`]),
  ]);
}

function liveRegion(): HTMLElement {
  return h('p', { class: 'sr-only', role: 'status', 'aria-live': 'polite' }, [liveMessage]);
}

function openCreateDialog(template: ProjectTemplate): void {
  const input = h('input', { class: 'input', maxlength: 120, value: defaultProjectName(template), autocomplete: 'off' }) as HTMLInputElement;
  const create = actionButton('Create project', async () => {
    if (!context || busy) return;
    busy = true;
    create.setAttribute('disabled', 'true');
    let project: Project | null = null;
    try {
      project = await context.projects.repository.create(template.id, input.value);
    } catch (error) {
      toast(messageOf(error), 'danger');
      input.focus();
    } finally {
      busy = false;
      create.removeAttribute('disabled');
    }
    if (!project || !context) return;
    activeDialog?.close();
    try {
      await context.navigate('projects', { project_id: project.id });
      toast(`${project.name} created.`, 'success');
    } catch (error) {
      toast(`Project created, but could not be opened: ${messageOf(error)}`, 'danger');
    }
  }, 'btn btn-primary');
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      create.click();
    }
  });
  activeDialog?.close();
  activeDialog = Dialog({
    title: `Start ${template.name}`,
    initialFocus: input,
    content: [
      h('p', { class: 'muted' }, [template.description]),
      h('label', null, [h('span', { class: 'label' }, ['Project name']), input]),
      h('p', { class: 'small muted' }, [`${template.steps.length} steps · template v${template.version} is pinned into this project`]),
      ActionBar({ label: 'Create project actions', primary: [create], secondary: [actionButton('Cancel', () => activeDialog?.close(), 'btn')] }),
    ],
  });
  activeDialog.open();
}

function openRenameDialog(project: Project): void {
  const input = h('input', { class: 'input', maxlength: 120, value: project.name, autocomplete: 'off' }) as HTMLInputElement;
  const save = actionButton('Save name', async () => {
    if (!context || busy) return;
    busy = true;
    try {
      await context.projects.repository.rename(project.id, input.value);
      activeDialog?.close();
      toast('Project renamed.', 'success');
    } catch (error) {
      toast(messageOf(error), 'danger');
      input.focus();
    } finally { busy = false; }
  }, 'btn btn-primary');
  activeDialog?.close();
  activeDialog = Dialog({
    title: 'Rename project',
    initialFocus: input,
    content: [
      h('label', null, [h('span', { class: 'label' }, ['Project name']), input]),
      ActionBar({ label: 'Rename actions', primary: [save], secondary: [actionButton('Cancel', () => activeDialog?.close(), 'btn')] }),
    ],
  });
  activeDialog.open();
}

async function openDeleteDialog(project: Project): Promise<void> {
  if (!context || busy) return;
  busy = true;
  liveMessage = 'Counting related Archive records…';
  render();
  try {
    const records = await context.projects.relatedRecords(project.id);
    const confirm = actionButton('Delete project only', async () => {
      if (!context) return;
      confirm.setAttribute('disabled', 'true');
      try {
        const summary = await context.projects.repository.delete(project.id, records.length);
        activeDialog?.close();
        await context.navigate('projects');
        toast(`${summary.project_name} deleted. ${summary.retained_archive_records} Archive record${summary.retained_archive_records === 1 ? '' : 's'} remain.`, 'success');
      } catch (error) {
        toast(messageOf(error), 'danger');
        confirm.removeAttribute('disabled');
      }
    }, 'btn btn-danger');
    activeDialog?.close();
    activeDialog = Dialog({
      title: `Delete ${project.name}?`,
      content: [
        h('p', null, ['This removes the mutable project workspace only.']),
        h('p', { class: 'project-delete-retained' }, [
          h('strong', null, [`${records.length} related Archive record${records.length === 1 ? '' : 's'} will remain`]),
          h('span', { class: 'muted small' }, ['Oracle draws, decisions, images, Diary entries, and DailyRecords are not deleted.']),
        ]),
        ActionBar({ label: 'Delete project actions', primary: [confirm], secondary: [actionButton('Cancel', () => activeDialog?.close(), 'btn')] }),
      ],
    });
    activeDialog.open();
  } catch (error) {
    toast(`Could not count Archive records: ${messageOf(error)}`, 'danger');
  } finally {
    busy = false;
    liveMessage = '';
    render();
  }
}

async function openStep(project: Project, step: ProjectStep): Promise<void> {
  if (!context || busy) return;
  busy = true;
  liveMessage = `Opening ${step.title}…`;
  render();
  try {
    const route = await context.projects.routeForStep(project.id, step.id);
    await context.navigate(route);
  } catch (error) {
    toast(messageOf(error), 'danger');
    busy = false;
    liveMessage = '';
    render();
  }
}

async function mutate(operation: () => Promise<unknown>, success: string): Promise<void> {
  if (busy) return;
  busy = true;
  liveMessage = success.replace(/\.$/u, '…');
  render();
  try {
    await operation();
    liveMessage = success;
    toast(success, 'success');
  } catch (error) {
    liveMessage = messageOf(error);
    toast(liveMessage, 'danger');
  } finally {
    busy = false;
    render();
  }
}

function reload(): void { void context?.projects.repository.load(); }
function navigateProject(idValue: string): void { void context?.navigate('projects', { project_id: idValue }); }
function move(projectId: string, direction: -1 | 1): void { void mutate(() => context!.projects.repository.moveCurrent(projectId, direction), 'Current step changed.'); }
function skip(projectId: string, stepId: string): void { void mutate(() => context!.projects.repository.skipStep(projectId, stepId), 'Step skipped.'); }
function revisit(projectId: string, stepId: string): void { void mutate(() => context!.projects.repository.revisitStep(projectId, stepId), 'Step reopened for a new result.'); }
function reopen(projectId: string): void { void mutate(() => context!.projects.repository.reopen(projectId), 'Project reopened.'); }
function closeProject(projectId: string): void { void mutate(() => context!.projects.repository.close(projectId), 'Project closed with its progress preserved.'); }
function saveNotes(projectId: string, notes: string): void { void mutate(() => context!.projects.repository.setNotes(projectId, notes), 'Project notes saved.'); }
function saveStepNote(projectId: string, stepId: string, note: string): void { void mutate(() => context!.projects.repository.setStepNote(projectId, stepId, note), 'Step note saved.'); }
function selectDestination(projectId: string, stepId: string, destination: string): void {
  if (!destination) return;
  void mutate(() => context!.projects.repository.selectDestination(projectId, stepId, destination as never), 'Chamber selected.');
}
function duplicate(projectId: string): void {
  void mutate(async () => {
    const copy = await context!.projects.repository.duplicate(projectId);
    await context!.navigate('projects', { project_id: copy.id });
  }, 'Project duplicated as a fresh session.');
}
async function exportProjectReceipt(project: Project): Promise<void> {
  if (busy) return;
  busy = true;
  try {
    const receipt = await createReceipt({
      sourceKind: 'project-summary',
      sourceId: project.id,
      title: project.name,
      content: projectHandoff(project) as unknown as JsonValue,
    });
    downloadReceipt(receipt);
    toast('Project receipt ready.', 'success');
  } catch (error) {
    toast(`Could not export project receipt: ${messageOf(error)}`, 'danger');
  } finally {
    busy = false;
    render();
  }
}
function openArchive(projectId: string, recordId?: string): void {
  void context?.navigate('archive', { project_id: projectId, ...(recordId ? { record_id: recordId } : {}) });
}

function actionButton(
  label: string,
  action: (() => void | Promise<void>) | undefined,
  className = 'btn',
  disabled = false,
): HTMLButtonElement {
  return h('button', { class: className, type: 'button', disabled, onclick: action }, [label]) as HTMLButtonElement;
}

function finishedCount(project: Project): number { return project.steps.filter(isFinished).length; }
function isFinished(step: ProjectStep): boolean { return step.status === 'completed' || step.status === 'skipped'; }
function statusLabel(status: Project['status']): string { return status === 'active' ? 'Active' : status === 'completed' ? 'Complete' : 'Closed'; }
function stepStatusLabel(status: ProjectStep['status']): string {
  return status === 'current' ? 'Current step' : status === 'completed' ? 'Completed' : status === 'skipped' ? 'Skipped' : 'Waiting';
}
function destinationLabel(destination: string): string { return destination.charAt(0).toUpperCase() + destination.slice(1); }
function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : value;
}
function defaultProjectName(template: ProjectTemplate): string {
  const date = new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return `${template.name} · ${date}`;
}
function messageOf(error: unknown): string { return error instanceof Error ? error.message : String(error); }
