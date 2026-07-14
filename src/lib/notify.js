import { h } from './dom.js';
import { ToastRegion } from '../ui/primitives.js';

/** Show a short, non-blocking status message. */
export function toast(message, kind = 'info') {
  const el = h('div', {
    class: `toast toast-${kind}`,
    role: kind === 'danger' ? 'alert' : 'status',
    'aria-live': kind === 'danger' ? 'assertive' : 'polite',
  }, [String(message)]);
  ToastRegion().appendChild(el);
  el.offsetWidth;
  el.classList.add('visible');
  setTimeout(() => {
    el.classList.remove('visible');
    setTimeout(() => el.remove(), 300);
  }, 2800);
}
