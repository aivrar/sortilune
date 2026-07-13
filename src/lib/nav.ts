import type { AppContext } from '../domain/contracts.js';
import type { RouteReference } from '../domain/settings.js';
import { getState, setState } from './state.js';
import { RouteRegistry, type RouteModule } from './routes.js';

export const routes = new RouteRegistry()
  .register({ id: 'today', kind: 'workspace', load: () => import('../features/today/index.js') })
  .register({ id: 'oracle', kind: 'chamber', load: () => import('../chambers/oracle/index.js') })
  .register({ id: 'decider', kind: 'chamber', load: () => import('../chambers/decider/index.js') })
  .register({ id: 'diary', kind: 'chamber', load: () => import('../chambers/diary/index.js') })
  .register({ id: 'constraint', kind: 'chamber', load: () => import('../chambers/constraint/index.js') })
  .register({ id: 'canvas', kind: 'chamber', load: () => import('../chambers/canvas/index.js') })
  .register({ id: 'symphony', kind: 'chamber', load: () => import('../chambers/symphony/index.js') })
  .register({ id: 'beacon', kind: 'chamber', load: () => import('../chambers/beacon/index.js') })
  .register({ id: 'lottery', kind: 'chamber', load: () => import('../chambers/lottery/index.js') })
  .register({ id: 'projects', kind: 'workspace', load: () => import('../features/projects/index.js') })
  .register({ id: 'practices', kind: 'workspace', load: () => import('../features/practices/index.js') })
  .register({ id: 'journal', kind: 'workspace', load: () => import('../features/journal/index.js') })
  .register({ id: 'archive', kind: 'system', load: () => import('../archive/browser.js') });

let rootElement: HTMLElement | null = null;
let appContext: AppContext | null = null;
let currentModule: RouteModule | null = null;
let currentRoute: RouteReference | null = null;
let requestedNavigation = 0;
let navigationQueue: Promise<void> = Promise.resolve();

export function attach(root: HTMLElement, context: AppContext): void {
  rootElement = root;
  appContext = context;
}

export function go(destination: string | RouteReference, params: Record<string, string> = {}): Promise<void> {
  let route: RouteReference;
  try {
    route = routes.resolve(destination, params);
  } catch (error) {
    return Promise.reject(error);
  }
  const requestId = ++requestedNavigation;
  if (rootElement) {
    rootElement.setAttribute('aria-busy', 'true');
    dispatchNavigationStatus('route-navigation-started', route);
  }
  navigationQueue = navigationQueue.catch(() => {}).then(() => performGo(route, requestId));
  return navigationQueue;
}

async function performGo(route: RouteReference, requestId: number): Promise<void> {
  if (!rootElement || !appContext) throw new Error('navigation is not attached');
  if (requestId !== requestedNavigation) return;
  if (currentRoute && routesEqual(currentRoute, route)) {
    rootElement.setAttribute('aria-busy', 'false');
    return;
  }

  const previous = currentModule;
  currentModule = null;
  currentRoute = null;
  if (previous) {
    try {
      await previous.unmount?.();
    } catch (error) {
      console.error('unmount failed', error);
    }
  }
  appContext.projects.resetRouteHost();
  if (requestId !== requestedNavigation) return;

  rootElement.innerHTML = '';
  let module: RouteModule;
  try {
    module = await routes.get(route.destination).load();
    if (requestId !== requestedNavigation) return;
    const routeRoot = appContext.projects.createRouteHost(rootElement, route, appContext.navigate);
    await module.mount(routeRoot, appContext, route);
  } catch (error) {
    if (requestId === requestedNavigation) {
      renderNavigationError(rootElement, route.destination, error);
      rootElement.setAttribute('aria-busy', 'false');
      dispatchNavigationStatus('route-navigation-failed', route);
    }
    throw error;
  }
  if (requestId !== requestedNavigation) {
    try {
      await module.unmount?.();
    } catch {
      // Stale module cleanup is best-effort.
    }
    return;
  }
  currentModule = module;
  currentRoute = route;
  const definition = routes.get(route.destination);
  const statePatch: Parameters<typeof setState>[0] = { route };
  if (definition.kind === 'chamber') statePatch.currentChamber = route.destination;
  setState(statePatch);
  rootElement.setAttribute('aria-busy', 'false');
  document.dispatchEvent(new CustomEvent('chamber-changed', { detail: { id: route.destination, route } }));
  const pageTitle = rootElement.querySelector<HTMLElement>('[data-page-title], h1');
  if (pageTitle) {
    if (!pageTitle.hasAttribute('tabindex')) pageTitle.tabIndex = -1;
    pageTitle.focus({ preventScroll: true });
  }
}

function dispatchNavigationStatus(type: 'route-navigation-started' | 'route-navigation-failed', route: RouteReference): void {
  document.dispatchEvent(new CustomEvent(type, { detail: { id: route.destination, route } }));
}

function renderNavigationError(root: HTMLElement, destination: string, error: unknown): void {
  root.innerHTML = '';
  const panel = document.createElement('div');
  panel.className = 'panel';
  const title = document.createElement('h2');
  title.textContent = `Could not open ${destination}`;
  const detail = document.createElement('p');
  detail.className = 'muted';
  detail.textContent = error instanceof Error ? error.message : String(error);
  panel.append(title, detail);
  root.appendChild(panel);
}

function routesEqual(left: RouteReference, right: RouteReference): boolean {
  return left.destination === right.destination
    && JSON.stringify(left.params) === JSON.stringify(right.params);
}

export function currentId(): string {
  return currentRoute?.destination ?? getState().route.destination;
}
