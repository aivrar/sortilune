import type { Provenance } from '../domain/archive-record.js';
import type { LegacyEntropyProvenance } from '../domain/contracts.js';

export type UiChild = Node | string | number | null | false | UiChild[];
export type ProvenanceInput = Provenance | LegacyEntropyProvenance | null | undefined;

let generatedId = 0;

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  children: UiChild[] = [],
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  append(node, children);
  return node;
}

function append(parent: Node, children: UiChild[]): void {
  for (const child of children) {
    if (child == null || child === false) continue;
    if (Array.isArray(child)) {
      append(parent, child);
      continue;
    }
    parent.appendChild(child instanceof Node ? child : document.createTextNode(String(child)));
  }
}

export function ResultStage(options: {
  children?: UiChild[];
  label?: string;
  status?: 'idle' | 'loading' | 'result' | 'error' | 'live';
  className?: string;
} = {}): HTMLElement {
  const stage = element('section', `result-stage ${options.className ?? ''}`.trim(), options.children ?? []);
  stage.dataset.status = options.status ?? 'result';
  stage.setAttribute('aria-label', options.label ?? 'Result');
  return stage;
}

export function ActionBar(options: {
  primary?: UiChild[];
  secondary?: UiChild[];
  sticky?: boolean;
  label?: string;
} = {}): HTMLElement {
  const bar = element('div', `action-bar${options.sticky ? ' action-bar-sticky' : ''}`);
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', options.label ?? 'Result actions');
  bar.append(
    element('div', 'action-bar-primary', options.primary ?? []),
    element('div', 'action-bar-secondary', options.secondary ?? []),
  );
  return bar;
}

function normalizedProvenance(input: ProvenanceInput) {
  const modern = input && 'source' in input && typeof input.source === 'object' ? input as Provenance : null;
  const legacy = modern ? null : input as LegacyEntropyProvenance | null | undefined;
  const sourceId = modern?.source.id ?? legacy?.source_id ?? 'unknown';
  const sourceLabel = modern?.source.label ?? legacy?.source_name ?? sourceId;
  const fetchedAt = modern?.fetched_at ?? legacy?.fetched_at ?? '';
  const raw = modern?.raw ?? legacy?.raw ?? '';
  const signature = modern?.signature ?? legacy?.signature ?? null;
  const details = modern?.details ?? legacy?.extra ?? {};
  const extra = legacy?.extra ?? (details && typeof details === 'object' && !Array.isArray(details) ? details : {});
  const importantId = extra && typeof extra === 'object'
    ? extra.pulse_index ?? extra.event_id ?? extra.chain_index ?? extra.round ?? null
    : null;
  const explicitVerification = extra && typeof extra === 'object'
    ? extra.verification_state ?? extra.verification ?? null
    : null;
  const verification = typeof explicitVerification === 'string'
    ? explicitVerification
    : signature ? 'signature recorded' : sourceId === 'system' ? 'local source' : 'not verified';
  return {
    sourceId,
    sourceLabel,
    fetchedAt,
    raw,
    signature,
    description: modern ? '' : legacy?.description ?? '',
    details,
    importantId,
    verification,
  };
}

export function SourceBadge(input: ProvenanceInput): HTMLElement {
  const value = normalizedProvenance(input);
  const badge = element('span', 'source-badge');
  const fetchedState = value.fetchedAt ? 'fetched' : 'not fetched';
  const important = value.importantId == null ? '' : ` · #${String(value.importantId)}`;
  badge.setAttribute(
    'aria-label',
    `${value.sourceLabel}${important}; ${fetchedState}; ${value.verification}; provenance details available`,
  );
  badge.append(
    element('span', 'source-badge-mark', ['◉']),
    element('span', 'source-badge-name', [value.sourceLabel]),
  );
  if (value.importantId != null) badge.append(element('span', 'source-badge-id mono', [`#${String(value.importantId)}`]));
  badge.append(
    element('span', `source-badge-state${value.fetchedAt ? ' is-fetched' : ''}`, [fetchedState]),
    element('span', `source-badge-verification${value.signature ? ' has-signature' : ''}`, [value.verification]),
  );
  return badge;
}

export function ProvenanceDisclosure(input: ProvenanceInput, options: { open?: boolean } = {}): HTMLDetailsElement {
  const value = normalizedProvenance(input);
  const disclosure = element('details', 'provenance-disclosure') as HTMLDetailsElement;
  disclosure.open = options.open ?? false;
  const summary = element('summary', 'provenance-summary', [SourceBadge(input)]);
  summary.setAttribute('aria-label', `Details for ${value.sourceLabel} provenance`);
  const body = element('div', 'provenance-details');
  const rows: Array<[string, unknown]> = [
    ['source id', value.sourceId],
    ['fetched', value.fetchedAt || 'not fetched'],
    ['verification', value.verification],
    ['description', value.description || null],
    ['raw', value.raw || null],
    ['signature', value.signature],
    ['details', value.details && Object.keys(value.details as object).length ? JSON.stringify(value.details, null, 2) : null],
  ];
  for (const [key, rowValue] of rows) {
    if (rowValue == null || rowValue === '') continue;
    body.append(element('div', 'provenance-row', [
      element('span', 'provenance-key', [key]),
      element('span', 'provenance-value selectable', [String(rowValue)]),
    ]));
  }
  disclosure.append(summary, body);
  return disclosure;
}

export interface DialogController {
  element: HTMLElement;
  open(): void;
  close(): void;
}

export function Dialog(options: {
  title: string;
  content: UiChild[];
  className?: string;
  closeLabel?: string;
  initialFocus?: HTMLElement;
  onClose?: () => void;
}): DialogController {
  const titleId = `dialog-title-${++generatedId}`;
  const overlay = element('div', `dialog-overlay ${options.className ?? ''}`.trim());
  const panel = element('section', 'dialog-panel');
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.setAttribute('aria-labelledby', titleId);
  panel.tabIndex = -1;
  const heading = element('h2', 'dialog-title', [options.title]);
  heading.id = titleId;
  const closeButton = element('button', 'btn btn-ghost btn-icon', ['×']) as HTMLButtonElement;
  closeButton.type = 'button';
  closeButton.setAttribute('aria-label', options.closeLabel ?? `Close ${options.title}`);
  const header = element('header', 'dialog-header', [heading, closeButton]);
  panel.append(header, element('div', 'dialog-content', options.content));
  overlay.append(panel);

  let previousFocus: HTMLElement | null = null;
  const onKeydown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      controller.close();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusable = focusableElements(panel);
    if (!focusable.length) {
      event.preventDefault();
      panel.focus();
      return;
    }
    const first = focusable[0]!;
    const last = focusable.at(-1)!;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };
  const controller: DialogController = {
    element: overlay,
    open() {
      if (overlay.isConnected) return;
      previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      document.body.append(overlay);
      document.addEventListener('keydown', onKeydown);
      queueMicrotask(() => (options.initialFocus ?? focusableElements(panel)[0] ?? panel).focus());
    },
    close() {
      if (!overlay.isConnected) return;
      overlay.remove();
      document.removeEventListener('keydown', onKeydown);
      previousFocus?.focus();
      previousFocus = null;
      options.onClose?.();
    },
  };
  closeButton.addEventListener('click', () => controller.close());
  overlay.addEventListener('mousedown', (event) => {
    if (event.target === overlay) controller.close();
  });
  return controller;
}

export function MenuButton(options: {
  label: string;
  items: Array<{ label: string; action: () => void; disabled?: boolean }>;
}): HTMLElement {
  const root = element('div', 'menu-button');
  const button = element('button', 'btn', [options.label]) as HTMLButtonElement;
  const buttonId = `menu-button-${++generatedId}`;
  const menuId = `menu-popup-${generatedId}`;
  button.id = buttonId;
  button.type = 'button';
  button.setAttribute('aria-haspopup', 'menu');
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-controls', menuId);
  const menu = element('div', 'menu-popup');
  menu.id = menuId;
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-labelledby', buttonId);
  menu.hidden = true;
  for (const item of options.items) {
    const menuItem = element('button', 'menu-item', [item.label]) as HTMLButtonElement;
    menuItem.type = 'button';
    menuItem.setAttribute('role', 'menuitem');
    menuItem.disabled = item.disabled ?? false;
    menuItem.addEventListener('click', () => {
      closeMenu();
      item.action();
      button.focus();
    });
    menu.append(menuItem);
  }
  const openMenu = (focus: 'first' | 'last' = 'first') => {
    menu.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    const items = focusableElements(menu);
    (focus === 'last' ? items.at(-1) : items[0])?.focus();
  };
  const closeMenu = () => {
    menu.hidden = true;
    button.setAttribute('aria-expanded', 'false');
  };
  button.addEventListener('click', () => {
    if (menu.hidden) openMenu();
    else closeMenu();
  });
  button.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    openMenu(event.key === 'ArrowUp' ? 'last' : 'first');
  });
  menu.addEventListener('keydown', (event) => {
    const items = focusableElements(menu);
    const current = items.indexOf(document.activeElement as HTMLElement);
    let next: number | null = null;
    if (event.key === 'ArrowDown') next = (current + 1) % items.length;
    else if (event.key === 'ArrowUp') next = (current - 1 + items.length) % items.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = items.length - 1;
    else if (event.key === 'Escape') {
      event.preventDefault();
      closeMenu();
      button.focus();
      return;
    } else if (event.key === 'Tab') {
      closeMenu();
      return;
    } else return;
    event.preventDefault();
    if (next != null) items[next]?.focus();
  });
  root.addEventListener('focusout', (event) => {
    if (event.relatedTarget instanceof Node && root.contains(event.relatedTarget)) return;
    closeMenu();
  });
  root.append(button, menu);
  return root;
}

export function Toolbar(label: string, children: UiChild[]): HTMLElement {
  const toolbar = element('div', 'toolbar', children);
  toolbar.setAttribute('role', 'toolbar');
  toolbar.setAttribute('aria-label', label);
  const controls = () => focusableElements(toolbar);
  const initialize = () => controls().forEach((control, index) => { control.tabIndex = index === 0 ? 0 : -1; });
  initialize();
  queueMicrotask(initialize);
  toolbar.addEventListener('focusin', (event) => {
    if (!(event.target instanceof HTMLElement)) return;
    controls().forEach((control) => { control.tabIndex = control === event.target ? 0 : -1; });
  });
  toolbar.addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
    const items = controls();
    const current = items.indexOf(document.activeElement as HTMLElement);
    const backwards = event.key === 'ArrowLeft' || event.key === 'ArrowUp';
    const next = event.key === 'Home' ? 0
      : event.key === 'End' ? items.length - 1
        : backwards ? (current - 1 + items.length) % items.length
          : (current + 1) % items.length;
    event.preventDefault();
    items[next]?.focus();
  });
  return toolbar;
}

export function FieldGroup(legend: string, children: UiChild[]): HTMLFieldSetElement {
  const group = element('fieldset', 'field-group') as HTMLFieldSetElement;
  group.append(element('legend', 'field-group-legend', [legend]));
  append(group, children);
  return group;
}

export function EmptyState(title: string, description: string, action?: HTMLElement): HTMLElement {
  return element('section', 'state-panel empty-state', [
    element('span', 'state-panel-mark', ['○']),
    element('h3', 'state-panel-title', [title]),
    element('p', 'state-panel-description', [description]),
    action ?? null,
  ]);
}

export function ErrorState(title: string, description: string, action?: HTMLElement): HTMLElement {
  const state = element('section', 'state-panel error-state', [
    element('span', 'state-panel-mark', ['!']),
    element('h3', 'state-panel-title', [title]),
    element('p', 'state-panel-description', [description]),
    action ?? null,
  ]);
  state.setAttribute('role', 'alert');
  return state;
}

export function Skeleton(lines = 3): HTMLElement {
  const skeleton = element('div', 'skeleton');
  skeleton.setAttribute('aria-label', 'Loading');
  skeleton.setAttribute('role', 'status');
  for (let line = 0; line < Math.max(1, Math.min(lines, 8)); line++) {
    skeleton.append(element('span', 'skeleton-line'));
  }
  return skeleton;
}

export function ToastRegion(): HTMLElement {
  const existing = document.getElementById('toast-region');
  if (existing) return existing;
  const region = element('div', 'toast-region');
  region.id = 'toast-region';
  region.setAttribute('role', 'status');
  region.setAttribute('aria-label', 'Notifications');
  region.setAttribute('aria-live', 'polite');
  region.setAttribute('aria-relevant', 'additions');
  document.body.append(region);
  return region;
}

function focusableElements(root: ParentNode): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(
    'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
  )).filter((candidate) => (
    !candidate.hidden
    && candidate.getAttribute('aria-hidden') !== 'true'
    && candidate.getClientRects().length > 0
  ));
}
