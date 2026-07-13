import type { NormalizedArchiveItem } from '../../archive/repository.js';
import type { AppContext } from '../../domain/contracts.js';
import { createJournalDocument, type JournalOptions } from '../../domain/journal.js';
import type { Project } from '../../domain/projects.js';
import type { RouteReference } from '../../domain/settings.js';
import { clear, h } from '../../lib/dom.js';
import { journalFilename, renderJournalHtml } from '../../journal/html.js';
import { ActionBar, EmptyState, ErrorState, Skeleton } from '../../ui/primitives.js';
import { toast } from '../../chambers/lottery/_shared.js';

export const id = 'journal';

let rootElement: HTMLElement | null = null;
let context: AppContext | null = null;
let records: NormalizedArchiveItem[] = [];
let project: Project | null = null;
let selectedIds = new Set<string>();
let loading = true;
let error = '';
let options: JournalOptions = defaultOptions();
let revealNext = true;

export async function mount(root: HTMLElement, appContext: AppContext, route?: RouteReference): Promise<void> {
  rootElement = root;
  context = appContext;
  records = [];
  project = null;
  selectedIds = new Set();
  loading = true;
  error = '';
  options = defaultOptions();
  revealNext = true;
  render();
  try {
    const items = await appContext.archive.list();
    records = items.filter((item): item is NormalizedArchiveItem => item.status === 'ok')
      .sort((left, right) => right.created_at.localeCompare(left.created_at));
    const projectId = route?.params.project_id;
    project = projectId ? appContext.projects.repository.get(projectId) ?? null : null;
    if (project) {
      options = { ...options, title: project.name };
      for (const item of records) {
        if (item.relations.some((relation) => relation.kind === 'project' && relation.target_id === project?.id)) selectedIds.add(item.id);
      }
    }
    const recordId = route?.params.record_id;
    if (recordId && records.some((item) => item.id === recordId)) selectedIds.add(recordId);
    applyArchiveHandoff();
  } catch (cause) {
    error = cause instanceof Error ? cause.message : String(cause);
  }
  loading = false;
  render();
}

export function unmount(): void {
  rootElement = null;
  context = null;
  records = [];
  project = null;
  selectedIds = new Set();
  revealNext = true;
}

function render(): void {
  if (!rootElement) return;
  clear(rootElement);
  const selected = selectedRecords();
  let document;
  try {
    document = createJournalDocument({ records: selected, options, project });
  } catch (cause) {
    error = cause instanceof Error ? cause.message : String(cause);
  }
  const html = document ? renderJournalHtml(document) : '';
  const frame = h('div', { class: `chamber-frame journal-frame${revealNext ? ' reveal' : ''}` }, [
    h('header', { class: 'journal-header' }, [
      h('div', null, [
        h('div', { class: 'chamber-id' }, ['Memory · printable journal']),
        h('h1', { class: 'chamber-title-big', 'data-page-title': 'true', tabindex: -1 }, ['Journal Export']),
        h('p', { class: 'chamber-tagline' }, ['A private preview for offline HTML and Windows Print / Save as PDF.']),
      ]),
      h('span', { class: 'journal-selection-count mono' }, [`${selected.length} selected`]),
    ]),
    loading ? h('div', { class: 'journal-loading panel' }, [Skeleton(6)])
      : error ? ErrorState('Journal export could not load', error, ActionBar({
        label: 'Journal error actions',
        primary: [button('Try again', () => context?.navigate('journal'), 'btn btn-primary')],
      }))
        : h('div', { class: 'journal-layout' }, [
          buildControls(document, html),
          buildPreview(document, html),
        ]),
  ]);
  rootElement.append(frame);
  revealNext = false;
}

function buildControls(document: ReturnType<typeof createJournalDocument> | undefined, html: string): HTMLElement {
  const shown = visibleRecords();
  return h('aside', { class: 'journal-controls panel', 'aria-label': 'Journal export options' }, [
    h('section', { class: 'journal-options' }, [
      h('div', { class: 'label' }, ['Document']),
      h('label', null, [
        h('span', { class: 'small muted' }, ['Title']),
        h('input', {
          class: 'input', maxlength: 160, value: options.title,
          onchange: (event: Event) => updateOption('title', (event.currentTarget as HTMLInputElement).value),
        }),
      ]),
      optionCheckbox('Include cover page', 'cover'),
      optionCheckbox('Include private writing', 'include_private_writing', 'Diary bodies, practice reflections, and project notes are excluded by default.'),
      selectOption('Theme', 'theme', [['paper', 'Paper'], ['midnight', 'Midnight']]),
      selectOption('Order', 'order', [['oldest', 'Oldest first'], ['newest', 'Newest first']]),
      selectOption('Source notes', 'provenance', [['none', 'None'], ['summary', 'Summary'], ['full', 'Full']]),
    ]),
    h('section', { class: 'journal-record-picker', 'aria-labelledby': 'journal-records-title' }, [
      h('div', { class: 'spread' }, [
        h('div', { class: 'label', id: 'journal-records-title' }, ['Archive records']),
        h('span', { class: 'small muted' }, [`${records.length} available`]),
      ]),
      h('div', { class: 'journal-picker-actions' }, [
        button('Latest 5', selectLatest, 'btn btn-small'),
        button('Clear', clearSelection, 'btn btn-small btn-ghost'),
      ]),
      records.length ? h('ul', { class: 'journal-record-list' }, shown.map(recordChoice))
        : EmptyState('Archive is empty', 'Save a result, daily constellation, practice, or project step first.'),
      records.length > shown.length ? h('p', { class: 'small muted' }, [`Showing the newest ${shown.length} records plus any prepared selection.`]) : null,
    ]),
    ActionBar({
      label: 'Journal export actions',
      primary: [button('Download HTML', () => downloadHtml(document, html), 'btn btn-primary', !document?.sections.length)],
      secondary: [button('Print / Save as PDF', printPreview, 'btn', !document?.sections.length)],
    }),
    h('p', { class: 'small muted journal-pdf-note' }, ['The PDF button opens the Windows print dialog; choose Microsoft Print to PDF. No custom PDF engine is bundled.']),
  ]);
}

function buildPreview(document: ReturnType<typeof createJournalDocument> | undefined, html: string): HTMLElement {
  return h('section', { class: 'journal-preview', 'aria-labelledby': 'journal-preview-title' }, [
    h('div', { class: 'journal-preview-heading' }, [
      h('div', null, [h('div', { class: 'label' }, ['Preview']), h('h2', { id: 'journal-preview-title' }, [document?.title ?? 'Nothing selected'])]),
      document ? h('span', { class: 'badge' }, [`${document.sections.length} section${document.sections.length === 1 ? '' : 's'}`]) : null,
    ]),
    document?.sections.length
      ? h('iframe', {
        id: 'journal-preview-frame',
        class: 'journal-preview-frame',
        title: 'Printable journal preview',
        srcdoc: html,
        sandbox: 'allow-same-origin allow-modals',
      })
      : EmptyState('Choose records to preview', 'Select Archive records on the left, or prepare a selection from Archive, Today, or Projects.'),
  ]);
}

function recordChoice(item: NormalizedArchiveItem): HTMLElement {
  return h('li', null, [h('label', { class: 'journal-record-choice' }, [
    h('input', {
      type: 'checkbox', checked: selectedIds.has(item.id),
      onchange: (event: Event) => {
        if ((event.currentTarget as HTMLInputElement).checked) selectedIds.add(item.id);
        else selectedIds.delete(item.id);
        render();
      },
    }),
    h('span', null, [
      h('strong', null, [item.summary]),
      h('span', { class: 'small muted' }, [`${titleCase(item.chamber)} · ${formatDate(item.created_at)}`]),
    ]),
  ])]);
}

function optionCheckbox(label: string, key: 'cover' | 'include_private_writing', help = ''): HTMLElement {
  return h('label', { class: 'journal-check-option' }, [
    h('input', {
      type: 'checkbox', checked: options[key],
      onchange: (event: Event) => updateOption(key, (event.currentTarget as HTMLInputElement).checked),
    }),
    h('span', null, [h('strong', null, [label]), help ? h('span', { class: 'small muted' }, [help]) : null]),
  ]);
}

function selectOption<K extends 'theme' | 'order' | 'provenance'>(label: string, key: K, values: Array<[JournalOptions[K], string]>): HTMLElement {
  return h('label', null, [
    h('span', { class: 'small muted' }, [label]),
    h('select', {
      class: 'select',
      onchange: (event: Event) => updateOption(key, (event.currentTarget as HTMLSelectElement).value as JournalOptions[K]),
    }, values.map(([value, copy]) => h('option', { value, selected: value === options[key] }, [copy]))),
  ]);
}

function updateOption<K extends keyof JournalOptions>(key: K, value: JournalOptions[K]): void {
  if (key === 'title' && !String(value).trim()) {
    toast('Journal title cannot be empty.', 'danger');
    render();
    return;
  }
  options = { ...options, [key]: value };
  error = '';
  render();
}

function selectedRecords(): NormalizedArchiveItem[] { return records.filter((item) => selectedIds.has(item.id)); }

function visibleRecords(): NormalizedArchiveItem[] {
  const visible = records.slice(0, 80);
  const ids = new Set(visible.map((item) => item.id));
  for (const item of records) if (selectedIds.has(item.id) && !ids.has(item.id)) visible.push(item);
  return visible;
}

function selectLatest(): void {
  for (const item of records.slice(0, 5)) selectedIds.add(item.id);
  render();
}

function clearSelection(): void { selectedIds.clear(); render(); }

function applyArchiveHandoff(): void {
  try {
    const source = sessionStorage.getItem('sortilune.export-selection.v1');
    if (!source) return;
    const handoff = JSON.parse(source) as { schema?: string; records?: Array<{ path?: string; id?: string | null }> };
    if (handoff.schema !== 'sortilune.export-selection-handoff' || !Array.isArray(handoff.records)) return;
    for (const reference of handoff.records.slice(0, 500)) {
      const match = records.find((item) => item.path === reference.path || item.id === reference.id);
      if (match) selectedIds.add(match.id);
    }
    sessionStorage.removeItem('sortilune.export-selection.v1');
  } catch {
    sessionStorage.removeItem('sortilune.export-selection.v1');
  }
}

function downloadHtml(document: ReturnType<typeof createJournalDocument> | undefined, html: string): void {
  if (!document?.sections.length) return;
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
  const anchor = window.document.createElement('a');
  anchor.href = url;
  anchor.download = journalFilename(document);
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
  toast('Journal HTML downloaded.', 'success');
}

function printPreview(): void {
  const frame = document.getElementById('journal-preview-frame') as HTMLIFrameElement | null;
  if (!frame?.contentWindow) return;
  frame.contentWindow.focus();
  frame.contentWindow.print();
}

function button(label: string, action: (() => void | Promise<void>) | undefined, className = 'btn', disabled = false): HTMLButtonElement {
  return h('button', { class: className, type: 'button', disabled, onclick: action }, [label]) as HTMLButtonElement;
}

function defaultOptions(): JournalOptions {
  return { title: 'Sortilune Journal', cover: true, theme: 'paper', order: 'oldest', provenance: 'summary', include_private_writing: false };
}

function titleCase(value: string): string { return value.replaceAll(/[-_]/gu, ' ').replace(/\b\w/gu, (letter) => letter.toUpperCase()); }
function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date) : value;
}
