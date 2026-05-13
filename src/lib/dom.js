/**
 * Minimal hyperscript-style DOM helper. Vanilla JS, no framework.
 * Usage: h('div', { class: 'foo' }, [h('span', 'hello')]).
 */

export function h(tag, attrs, children) {
  const attrsIsPlainObject =
    attrs && typeof attrs === 'object' && !Array.isArray(attrs) && !(attrs instanceof Node);
  if (!attrsIsPlainObject) {
    if (children === undefined) {
      // Two-arg form: h(tag, childrenLike)
      children = attrs;
    }
    // Explicit-null/array/string in the attrs slot with children passed
    // separately still ends up with empty attrs but keeps the children.
    attrs = {};
  }
  const el = document.createElement(tag);
  for (const k in attrs) {
    if (attrs[k] == null || attrs[k] === false) continue;
    if (k === 'class' || k === 'className') {
      el.className = attrs[k];
    } else if (k === 'style' && typeof attrs[k] === 'object') {
      Object.assign(el.style, attrs[k]);
    } else if (k.startsWith('on') && typeof attrs[k] === 'function') {
      el.addEventListener(k.slice(2).toLowerCase(), attrs[k]);
    } else if (k === 'html') {
      el.innerHTML = attrs[k];
    } else if (k in el && typeof el[k] !== 'function') {
      try { el[k] = attrs[k]; } catch { el.setAttribute(k, attrs[k]); }
    } else {
      el.setAttribute(k, attrs[k]);
    }
  }
  appendChildren(el, children);
  return el;
}

function appendChildren(el, children) {
  if (children == null || children === false) return;
  if (Array.isArray(children)) {
    for (const c of children) appendChildren(el, c);
    return;
  }
  if (children instanceof Node) {
    el.appendChild(children);
    return;
  }
  el.appendChild(document.createTextNode(String(children)));
}

/** Parse an SVG string into a Node. */
export function svg(markup) {
  const tpl = document.createElement('template');
  tpl.innerHTML = markup.trim();
  return tpl.content.firstChild;
}

/** Remove all children. */
export function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
}
