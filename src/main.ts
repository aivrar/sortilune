/** Sortilune adaptive shell and application composition root. */

import { h, svg } from './lib/dom.js';
import { APP_MARK, NAVIGATION_BY_ID, NAVIGATION_GROUPS, groupForDestination } from './app/navigation.js';
import { getState, setState, subscribe } from './lib/state.js';
import * as nav from './lib/nav.js';
import * as starfield from './lib/starfield.js';
import entropy from './lib/entropy/index.js';
import { archiveRepository } from './archive/repository.js';
import * as settings from './settings/index.js';
import type { AppContext } from './domain/contracts.js';
import type { RailMode, RouteReference, ThemeId } from './domain/settings.js';
import { createCommandPalette, type CommandPaletteController } from './ui/command-palette.js';
import { packRepository } from './packs/repository.js';
import { contentRegistry } from './packs/content-registry.js';
import { projectRepository } from './projects/repository.js';
import { ProjectService } from './projects/service.js';
import { practiceRepository } from './practices/repository.js';

if (import.meta.env.MODE === 'wdio') await import('@wdio/tauri-plugin');

const THEMES: ReadonlyArray<{ id: ThemeId; label: string; icon: string }> = [
  { id: 'cosmic-dark', label: 'Dark', icon: dotIcon('M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z') },
  { id: 'cosmic-light', label: 'Light', icon: dotIcon('M12 3v1.5M12 19.5V21M4.22 4.22l1.06 1.06M18.72 18.72l1.06 1.06M3 12h1.5M19.5 12H21M4.22 19.78l1.06-1.06M18.72 5.28l1.06-1.06', 'circle') },
  { id: 'high-contrast', label: 'Contrast', icon: contrastIcon() },
];

let shellElement: HTMLElement | null = null;
let pageContext: HTMLElement | null = null;
let railToggle: HTMLButtonElement | null = null;
let commandPalette: CommandPaletteController | null = null;
let starfieldRunning = false;
const compactRailQuery = window.matchMedia('(max-width: 1007px), (max-height: 800px) and (max-width: 1199px)');
const forcedCompactRailQuery = window.matchMedia('(max-width: 640px)');
const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

function dotIcon(path: string, extra?: string): string {
  const base = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/>`;
  return extra === 'circle' ? `${base}<circle cx="12" cy="12" r="4"/></svg>` : `${base}</svg>`;
}

function contrastIcon(): string {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
    <circle cx="12" cy="12" r="9"/>
    <path d="M12 3a9 9 0 0 0 0 18z" fill="currentColor" stroke="none"/>
  </svg>`;
}

function settingsIcon(): string {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3.8a7 7 0 0 0-2.1-1.2L14 3h-4l-.5 2.5a7 7 0 0 0-2.1 1.2l-2.3-.8-2 3.4 2 1.5A7 7 0 0 0 5 12a7 7 0 0 0 .1 1.2l-2 1.5 2 3.4 2.3-.8a7 7 0 0 0 2.1 1.2L10 21h4l.5-2.5a7 7 0 0 0 2.1-1.2l2.3.8 2-3.4-2-1.5c.04-.4.1-.8.1-1.2z"/>
  </svg>`;
}

function commandIcon(): string {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round">
    <circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/>
  </svg>`;
}

function applyTheme(theme: ThemeId): void {
  document.documentElement.dataset.theme = theme;
}

function setTheme(theme: ThemeId): void {
  setState({ theme });
  applyTheme(theme);
  refreshThemeSwitch();
}

function buildRail(onSelect: (id: string) => void | Promise<void>): HTMLElement {
  const rail = h('aside', { class: 'app-rail', 'aria-label': 'Primary navigation' }, [
    h('div', { class: 'rail-brand-row' }, [
      h('div', { class: 'rail-brand', 'aria-label': 'Sortilune' }, [
        h('span', { class: 'rail-brand-mark', 'aria-hidden': 'true' }, [svg(APP_MARK)]),
        h('span', { class: 'rail-label rail-brand-label' }, ['Sortilune']),
      ]),
      h('button', {
        class: 'rail-toggle',
        type: 'button',
        onclick: toggleRail,
        title: 'Toggle navigation width',
      }, [h('span', { 'aria-hidden': 'true' }, ['‹'])]),
    ]),
    h('nav', { class: 'rail-navigation' }, NAVIGATION_GROUPS.map((group) => h('section', {
      class: `rail-group rail-group-${group.id}`,
      'aria-labelledby': `rail-group-${group.id}`,
    }, [
      h('h2', { class: 'rail-group-label rail-label', id: `rail-group-${group.id}` }, [group.label]),
      ...group.items.map((item) => h('button', {
        class: 'rail-item',
        type: 'button',
        'data-destination': item.id,
        'aria-label': `${item.label}. ${item.description}`,
        title: `${item.label} — ${item.description}`,
        onclick: () => onSelect(item.id),
        onkeydown: handleRailKey,
      }, [
        h('span', { class: 'rail-item-icon', 'aria-hidden': 'true' }, [svg(item.icon)]),
        h('span', { class: 'rail-label rail-item-copy' }, [
          h('span', { class: 'rail-item-name' }, [item.label]),
          h('span', { class: 'rail-item-description' }, [item.description]),
        ]),
      ])),
    ]))),
    h('div', { class: 'rail-footer' }, [
      h('button', {
        class: 'rail-item rail-settings',
        type: 'button',
        'aria-label': 'Open Settings',
        title: 'Settings',
        onclick: () => settings.open(),
      }, [
        h('span', { class: 'rail-item-icon', 'aria-hidden': 'true' }, [svg(settingsIcon())]),
        h('span', { class: 'rail-label rail-item-name' }, ['Settings']),
      ]),
    ]),
  ]);
  railToggle = rail.querySelector('.rail-toggle') as HTMLButtonElement | null;
  return rail;
}

function handleRailKey(event: KeyboardEvent): void {
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
  const items = Array.from(document.querySelectorAll<HTMLButtonElement>('.rail-item:not([disabled])'));
  const current = items.indexOf(event.currentTarget as HTMLButtonElement);
  if (current < 0) return;
  const next = event.key === 'Home' ? 0
    : event.key === 'End' ? items.length - 1
      : event.key === 'ArrowDown' ? (current + 1) % items.length
        : (current - 1 + items.length) % items.length;
  event.preventDefault();
  items[next]?.focus();
}

function toggleRail(): void {
  if (isLargeText() || forcedCompactRailQuery.matches) return;
  const next: RailMode = isRailCompact() ? 'expanded' : 'compact';
  setState({ railMode: next });
  refreshRailMode();
}

function refreshRailMode(): void {
  if (!shellElement) return;
  refreshTextScaleMode();
  const mode = getState().railMode;
  const forcedCompact = forcedCompactRailQuery.matches;
  shellElement.dataset.railMode = forcedCompact ? 'compact' : mode;
  if (railToggle) {
    const compact = isRailCompact();
    const largeText = isLargeText();
    railToggle.disabled = largeText || forcedCompact;
    railToggle.setAttribute('aria-label', largeText
      ? 'Navigation remains compact at large text sizes'
      : forcedCompact ? 'Navigation remains compact in this narrow window'
      : compact ? 'Expand navigation rail' : 'Compact navigation rail');
    railToggle.setAttribute('aria-expanded', String(!compact));
    railToggle.querySelector('span')!.textContent = compact ? '›' : '‹';
  }
}

function refreshTextScaleMode(): void {
  const rootSize = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
  document.documentElement.dataset.largeText = String(Number.isFinite(rootSize) && rootSize >= 24);
}

function isRailCompact(): boolean {
  const mode = getState().railMode;
  return isLargeText() || forcedCompactRailQuery.matches || mode === 'compact'
    || (mode === 'auto' && compactRailQuery.matches);
}

function isLargeText(): boolean {
  return document.documentElement.dataset.largeText === 'true';
}

function applyAccessibility(): void {
  const state = getState();
  document.documentElement.dataset.motion = state.reduceMotion;
  const reduced = state.reduceMotion === 'reduce' || (state.reduceMotion === 'system' && reducedMotionQuery.matches);
  const canvas = document.getElementById('starfield');
  if (canvas) canvas.hidden = !state.starfield || reduced;
  if (state.starfield && !reduced && !starfieldRunning) {
    try {
      starfield.start(canvas);
      starfieldRunning = true;
    } catch (error) {
      console.warn('starfield disabled', error);
    }
  } else if ((!state.starfield || reduced) && starfieldRunning) {
    starfield.stop();
    starfieldRunning = false;
  }
}

function buildThemeSwitch(): HTMLElement {
  return h('div', { class: 'theme-switch', role: 'group', 'aria-label': 'Theme' }, THEMES.map((theme) => h('button', {
    'data-theme-id': theme.id,
    type: 'button',
    title: theme.label,
    'aria-label': `${theme.label} theme`,
    onclick: () => setTheme(theme.id),
  }, [svg(theme.icon)])));
}

function refreshThemeSwitch(): void {
  const current = getState().theme;
  document.querySelectorAll('[data-theme-id]').forEach((button) => {
    button.setAttribute('aria-pressed', button.getAttribute('data-theme-id') === current ? 'true' : 'false');
  });
}

function applyNavigationContext(current: string, recordRecent = false): void {
  document.querySelectorAll<HTMLButtonElement>('.rail-item[data-destination]').forEach((button) => {
    const selected = button.dataset.destination === current;
    if (selected) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  const item = NAVIGATION_BY_ID.get(current);
  const group = groupForDestination(current);
  if (pageContext) pageContext.textContent = item ? `${group?.label ?? 'Sortilune'} / ${item.label}` : 'Sortilune';
  if (shellElement) shellElement.dataset.chamber = current;
  if (recordRecent) commandPalette?.recordRecent(current);
}

function refreshNavigation(): void {
  applyNavigationContext(getState().route.destination, true);
}

function previewNavigation(event: Event): void {
  const destination = (event as CustomEvent<{ id?: string }>).detail?.id;
  if (typeof destination === 'string' && NAVIGATION_BY_ID.has(destination)) applyNavigationContext(destination);
}

async function go(destination: string | RouteReference, params: Record<string, string> = {}): Promise<void> {
  try {
    await nav.go(destination, params);
  } catch (error) {
    console.error('Failed to navigate to destination', destination, error);
  }
}

function buildShell(app: HTMLElement): HTMLElement {
  const rail = buildRail(go);
  const contextLabel = h('div', { class: 'page-context', 'aria-live': 'polite' }, ['Sortilune']);
  pageContext = contextLabel;
  const header = h('header', { class: 'page-header' }, [
    contextLabel,
    h('div', { class: 'page-header-actions' }, [
      h('button', {
        class: 'command-trigger',
        type: 'button',
        'aria-label': 'Open command palette',
        onclick: () => commandPalette?.open(),
      }, [
        h('span', { class: 'command-trigger-icon', 'aria-hidden': 'true' }, [svg(commandIcon())]),
        h('span', { class: 'command-trigger-label' }, ['Go to or run…']),
        h('kbd', null, [navigator.platform.includes('Mac') ? '⌘K' : 'Ctrl K']),
      ]),
      buildThemeSwitch(),
    ]),
  ]);
  const chamberRoot = h('main', {
    class: 'chamber-container',
    id: 'chamber-root',
    tabindex: 0,
    'aria-label': 'Current page',
  }, []);
  const workspace = h('div', { class: 'app-workspace' }, [header, chamberRoot]);
  const shell = h('div', { class: 'shell', 'data-rail-mode': getState().railMode }, [rail, workspace]);
  shellElement = shell;
  app.append(shell);
  refreshRailMode();
  return chamberRoot;
}

async function init(): Promise<void> {
  const app = document.getElementById('app');
  if (!app) throw new Error('application root is missing');
  const initial = getState();
  applyTheme(initial.theme);
  applyAccessibility();
  const chamberRoot = buildShell(app);
  refreshTextScaleMode();

  await packRepository.load();
  const projectService = new ProjectService(projectRepository, archiveRepository);
  await projectService.start();
  await practiceRepository.load();

  const context: AppContext = {
    entropy,
    archive: archiveRepository,
    content: contentRegistry,
    packs: packRepository,
    projects: projectService,
    practices: practiceRepository,
    state: { get: getState, set: setState, subscribe },
    settings: { get: getState, set: setState },
    navigate: go,
  };
  nav.attach(chamberRoot, context);
  commandPalette = createCommandPalette({ navigate: go, openSettings: settings.open, setTheme });
  document.addEventListener('chamber-changed', refreshNavigation);
  document.addEventListener('route-navigation-started', previewNavigation);
  document.addEventListener('route-navigation-failed', previewNavigation);

  refreshThemeSwitch();
  entropy.setEnabled?.(initial.enabledSources || {});
  entropy.setPreferred?.(initial.preferredEntropySource);
  await nav.go(initial.route);
  refreshNavigation();

  subscribe((state, previous) => {
    if (state.theme !== previous.theme) {
      applyTheme(state.theme);
      refreshThemeSwitch();
    }
    if (state.railMode !== previous.railMode) refreshRailMode();
    if (state.starfield !== previous.starfield || state.reduceMotion !== previous.reduceMotion) applyAccessibility();
  });
  compactRailQuery.addEventListener('change', refreshRailMode);
  forcedCompactRailQuery.addEventListener('change', refreshRailMode);
  reducedMotionQuery.addEventListener('change', applyAccessibility);
  window.addEventListener('resize', refreshRailMode);
}

init().catch((error) => {
  console.error('Sortilune failed to start', error);
  const app = document.getElementById('app');
  if (!app) return;
  app.innerHTML = '';
  app.append(h('div', { class: 'panel', style: { margin: '64px auto', maxWidth: '560px' } }, [
    h('h2', null, ['Sortilune could not start']),
    h('p', { class: 'muted' }, [String(error instanceof Error ? error.message : error)]),
  ]));
});
