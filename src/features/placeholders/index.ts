import type { AppContext } from '../../domain/contracts.js';
import type { RouteReference } from '../../domain/settings.js';
import { clear, h, svg } from '../../lib/dom.js';
import { NAVIGATION_BY_ID } from '../../app/navigation.js';
import { EmptyState, ResultStage } from '../../ui/primitives.js';

export const id = 'workspace-placeholder';

export function mount(root: HTMLElement, _context: AppContext, route?: RouteReference): void {
  clear(root);
  const destination = route?.destination ?? 'today';
  const item = NAVIGATION_BY_ID.get(destination) ?? NAVIGATION_BY_ID.get('today')!;
  const isToday = destination === 'today';
  const empty = EmptyState(
    isToday ? 'The daily constellation arrives in Phase 3' : 'Project workspaces arrive in Phase 7',
    isToday
      ? 'This coded shell state establishes Today’s place in navigation without inventing a daily result before its deterministic domain exists.'
      : 'Projects are visible now so the shell hierarchy is stable; creation remains unavailable until its repository and workflow contracts are implemented.',
  );
  const stage = ResultStage({
    label: `${item.label} preview`,
    status: 'idle',
    className: 'workspace-placeholder-stage',
    children: [
      h('div', { class: 'workspace-placeholder-mark', 'aria-hidden': 'true' }, [svg(item.icon)]),
      empty,
    ],
  });
  root.append(h('div', { class: 'chamber-frame reveal' }, [
    h('header', { class: 'chamber-header' }, [
      h('div', null, [
        h('div', { class: 'chamber-id' }, [isToday ? 'Daily root · preview' : 'Workspace · preview']),
        h('h1', { class: 'chamber-title-big', 'data-page-title': 'true', tabindex: -1 }, [item.label]),
        h('p', { class: 'chamber-tagline' }, [item.description]),
      ]),
    ]),
    stage,
  ]));
}

export function unmount(): void {}
