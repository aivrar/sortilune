/**
 * Sortilune entry point.
 * Builds the shell, wires the chamber tabs, sets up theme switching and
 * the starfield, then mounts the last-used chamber.
 */

import { h, svg } from './lib/dom.js';
import { CHAMBERS, BRAND_ICON } from './chambers/manifest.js';
import { getState, setState, subscribe } from './lib/state.js';
import * as nav from './lib/nav.js';
import * as starfield from './lib/starfield.js';
import entropy from './lib/entropy/index.js';
import { archiveRepository } from './archive/repository.js';
import * as settings from './settings/index.js';
import type { AppContext } from './domain/contracts.js';
import type { ThemeId } from './domain/settings.js';

if (import.meta.env.MODE === 'wdio') {
  await import('@wdio/tauri-plugin');
}

const THEMES: ReadonlyArray<{ id: ThemeId; label: string; icon: string }> = [
  { id: 'cosmic-dark',   label: 'Dark',     icon: dotIcon('M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z') },
  { id: 'cosmic-light',  label: 'Light',    icon: dotIcon('M12 3v1.5M12 19.5V21M4.22 4.22l1.06 1.06M18.72 18.72l1.06 1.06M3 12h1.5M19.5 12H21M4.22 19.78l1.06-1.06M18.72 5.28l1.06-1.06', 'circle') },
  { id: 'high-contrast', label: 'Contrast', icon: dotIcon('M12 3v18M3 12h18') },
];

function dotIcon(path: string, extra?: string): string {
  const base = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/>`;
  const tail = extra === 'circle' ? `<circle cx="12" cy="12" r="4"/></svg>` : `</svg>`;
  return base + tail;
}

function settingsIcon() {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="12" cy="12" r="3"/>
    <path d="M19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3.8a7 7 0 0 0-2.1-1.2L14 3h-4l-.5 2.5a7 7 0 0 0-2.1 1.2l-2.3-.8-2 3.4 2 1.5A7 7 0 0 0 5 12a7 7 0 0 0 .1 1.2l-2 1.5 2 3.4 2.3-.8a7 7 0 0 0 2.1 1.2L10 21h4l.5-2.5a7 7 0 0 0 2.1-1.2l2.3.8 2-3.4-2-1.5c.04-.4.1-.8.1-1.2z"/>
  </svg>`;
}

function archiveIcon() {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
    <rect x="3" y="4" width="18" height="4" rx="1"/>
    <rect x="4" y="8" width="16" height="12" rx="1"/>
    <line x1="9" y1="13" x2="15" y2="13"/>
  </svg>`;
}

function applyTheme(theme: ThemeId): void {
  document.documentElement.setAttribute('data-theme', theme);
}

function buildTabs(onSelect: (id: string) => void | Promise<void>): HTMLElement {
  const tabs = h('div', { class: 'tabs', role: 'tablist' },
    CHAMBERS.map((c) => h('button', {
      class: 'tab',
      role: 'tab',
      'data-id': c.id,
      'aria-selected': 'false',
      tabindex: -1,
      title: `${c.displayName} — ${c.tagline}`,
      onclick: () => onSelect(c.id),
      onkeydown: (event: KeyboardEvent) => handleTabKey(event, onSelect),
    }, [
      h('span', { class: 'tab-icon' }, [svg(c.icon)]),
      h('span', { class: 'tab-label' }, [c.displayName.replace(/^The\s+/, '')]),
    ]))
  );
  return tabs;
}

function handleTabKey(event: KeyboardEvent, onSelect: (id: string) => void | Promise<void>): void {
  const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>('.tab[data-id]'));
  const current = tabs.indexOf(event.currentTarget as HTMLButtonElement);
  let next: number | null = null;
  if (event.key === 'ArrowRight') next = (current + 1) % tabs.length;
  if (event.key === 'ArrowLeft') next = (current - 1 + tabs.length) % tabs.length;
  if (event.key === 'Home') next = 0;
  if (event.key === 'End') next = tabs.length - 1;
  if (next == null) return;
  event.preventDefault();
  const target = tabs[next];
  if (!target) return;
  target.focus();
  const id = target.dataset.id;
  if (id) void onSelect(id);
}

function buildThemeSwitch() {
  const wrap = h('div', { class: 'theme-switch', role: 'group', 'aria-label': 'Theme' },
    THEMES.map((t) => h('button', {
      'data-theme-id': t.id,
      title: t.label,
      'aria-label': `${t.label} theme`,
      onclick: () => { setState({ theme: t.id }); applyTheme(t.id); refreshThemeSwitch(); },
    }, [svg(t.icon)]))
  );
  return wrap;
}

function refreshThemeSwitch() {
  const current = getState().theme;
  document.querySelectorAll('[data-theme-id]').forEach((btn) => {
    btn.setAttribute('aria-pressed', btn.getAttribute('data-theme-id') === current ? 'true' : 'false');
  });
}

function refreshTabs() {
  const current = getState().route.destination;
  document.querySelectorAll<HTMLButtonElement>('.tab[data-id]').forEach((btn) => {
    const selected = btn.getAttribute('data-id') === current;
    btn.setAttribute('aria-selected', selected ? 'true' : 'false');
    btn.tabIndex = selected ? 0 : -1;
  });
}

async function go(id: string, params: Record<string, string> = {}) {
  try {
    await nav.go(id, params);
    refreshTabs();
  } catch (e) {
    console.error('Failed to navigate to chamber', id, e);
  }
}

async function showArchive() {
  document.querySelectorAll<HTMLButtonElement>('.tab[data-id]').forEach((b) => {
    b.setAttribute('aria-selected', 'false');
    b.tabIndex = -1;
  });
  try {
    await nav.go('archive');
  } catch (e) {
    console.error('Failed to open archive', e);
    refreshTabs();
  }
}

function buildShell(app: HTMLElement): HTMLElement {
  const tabs = buildTabs(go);
  const themeSwitch = buildThemeSwitch();

  const topbar = h('header', { class: 'topbar' }, [
    h('div', { class: 'row' }, [
      h('span', { class: 'brand' }, [
        h('span', { class: 'brand-mark' }, [svg(BRAND_ICON)]),
        h('span', null, ['Sortilune']),
      ]),
    ]),
    tabs,
    h('div', { class: 'topbar-right' }, [
      themeSwitch,
      h('button', { class: 'btn btn-ghost btn-icon', title: 'Archive', 'aria-label': 'Open archive', onclick: () => showArchive() }, [svg(archiveIcon())]),
      h('button', { class: 'btn btn-ghost btn-icon', title: 'Settings', 'aria-label': 'Open settings', onclick: () => settings.open() }, [svg(settingsIcon())]),
    ]),
  ]);

  const container = h('main', { class: 'chamber-container', id: 'chamber-root' }, []);

  const shell = h('div', { class: 'shell' }, [topbar, container]);
  app.appendChild(shell);
  return container;
}

async function init() {
  const app = document.getElementById('app');
  if (!app) throw new Error('application root is missing');
  const initial = getState();
  applyTheme(initial.theme);

  const chamberRoot = buildShell(app);

  // Chamber context: the surface every chamber receives.
  const ctx: AppContext = {
    entropy,
    archive: archiveRepository,
    state: { get: getState, set: setState, subscribe },
    settings: { get: getState, set: setState },
    navigate: go,
  };
  nav.attach(chamberRoot, ctx);

  refreshThemeSwitch();
  // Wire enabled-sources to the entropy engine
  entropy.setEnabled?.(initial.enabledSources || {});
  entropy.setPreferred?.(initial.preferredEntropySource);
  await nav.go(initial.route);
  refreshTabs();

  // Starfield (best-effort)
  if (initial.starfield && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    try { starfield.start(document.getElementById('starfield')); } catch (e) { console.warn('starfield disabled', e); }
  }

  // Live-update starfield colors when theme switches
  subscribe((s, prev) => {
    if (s.theme !== prev.theme) {
      applyTheme(s.theme);
      refreshThemeSwitch();
    }
  });
}

init().catch((e) => {
  console.error('Sortilune failed to start', e);
  const app = document.getElementById('app');
  if (!app) return;
  app.innerHTML = '';
  app.appendChild(h('div', { class: 'panel', style: { margin: '64px auto', maxWidth: '560px' } }, [
    h('h2', null, ['Sortilune could not start']),
    h('p', { class: 'muted' }, [String(e?.message || e)]),
  ]));
});
