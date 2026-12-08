// Small DOM helpers shared by the views. Text is always set with textContent.

export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function button(label, className, onClick) {
  const b = el('button', className, label);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

const clock = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/**
 * Wraps a click handler so that taps in the first `ms` milliseconds are ignored: a double
 * tap on a button must not also hit the button that takes its place.
 */
export function ignoreEarlyTaps(onClick, ms, now = clock) {
  const shownAt = now();
  return (...args) => {
    if (now() - shownAt < ms) return;
    onClick(...args);
  };
}

/**
 * Fills `box` with a hint and a read-only text field holding `text`, selected for copying.
 * Used where copying or saving directly is not possible.
 */
export function showCopyField(box, text, { hint, label }) {
  const area = el('textarea', 'copy-field');
  area.readOnly = true;
  area.value = text;
  area.rows = Math.min(12, text.split('\n').length + 1);
  area.setAttribute('aria-label', label);
  area.addEventListener('focus', () => area.select());
  box.replaceChildren(el('p', 'muted', hint), area);
  area.focus();
  area.select();
}
