/**
 * Shared placeholder renderer used by every chamber while its real
 * implementation is still pending in the roadmap. Renders the chamber's
 * name, tagline, description, the phase it lands in, and a sample of the
 * design system so the foundation can be reviewed visually.
 */

import { h, svg, clear } from '../lib/dom.js';

export function mountPlaceholder(rootEl, chamber) {
  clear(rootEl);
  const frame = h('div', { class: 'chamber-frame reveal' }, [
    h('header', { class: 'chamber-header' }, [
      h('div', null, [
        h('div', { class: 'chamber-id' }, [`Chamber · ${String(chamber.phase).padStart(2, '0')}/08`]),
        h('h1', { class: 'chamber-title-big' }, [chamber.displayName]),
        h('p', { class: 'chamber-tagline' }, [chamber.tagline]),
      ]),
      h('div', null, [
        h('span', { class: 'phase-tag' }, [`Phase ${chamber.phase}`]),
      ]),
    ]),

    h('section', { class: 'panel placeholder' }, [
      h('div', { class: 'placeholder-hero' }, [svg(chamber.icon)]),
      h('p', { class: 'placeholder-blurb selectable' }, [chamber.description]),
    ]),

    h('section', { class: 'panel placeholder-meta-panel', style: { padding: '24px 32px' } }, [
      h('div', { class: 'placeholder-meta' }, [
        h('div', { class: 'meta-row' }, [
          h('span', { class: 'meta-key' }, ['id']),
          h('span', { class: 'mono' }, [chamber.id]),
        ]),
        h('div', { class: 'meta-row' }, [
          h('span', { class: 'meta-key' }, ['status']),
          h('span', null, [
            h('span', { class: 'badge badge-accent' }, ['Pending']),
          ]),
        ]),
        h('div', { class: 'meta-row' }, [
          h('span', { class: 'meta-key' }, ['roadmap']),
          h('span', { class: 'mono' }, [`phase ${chamber.phase}`]),
        ]),
        h('div', { class: 'meta-row' }, [
          h('span', { class: 'meta-key' }, ['archive']),
          h('span', { class: 'mono' }, [`/${chamber.id}/`]),
        ]),
      ]),
    ]),

    h('div', { class: 'hr-tick' }, ['• • •']),

    h('section', { class: 'provenance' }, [
      h('div', { class: 'pv-row' }, [
        h('span', { class: 'pv-key' }, ['note']),
        h('span', { class: 'pv-val' }, ['the foundation is here; this chamber is on the roadmap.']),
      ]),
      h('div', { class: 'pv-row' }, [
        h('span', { class: 'pv-key' }, ['source']),
        h('span', { class: 'pv-val' }, ['(no entropy fetched yet — the engine arrives in phase 2)']),
      ]),
    ]),
  ]);

  rootEl.appendChild(frame);
}

export function unmountPlaceholder() {
  /* no listeners attached */
}
