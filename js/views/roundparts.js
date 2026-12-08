// Building blocks shared by the card round, the verb round and the start pages:
// number tiles, the progress header with "rückgängig", and the end-of-round summary.
import { el, button } from './dom.js';

/** A big number with a label under it. */
export function stat(value, label) {
  const box = el('div', 'stat');
  box.append(el('span', 'stat-value', String(value)), el('span', 'stat-label', label));
  return box;
}

export function undoButton(onUndo) {
  return button('rückgängig', 'undo', onUndo);
}

/**
 * "<label> x von n" with a progress bar; `onUndo` (optional) adds "rückgängig".
 * index is zero-based and counts the finished steps.
 */
export function progress(label, index, total, onUndo) {
  const box = el('div', 'progress');
  const head = el('div', 'progress-head');
  head.append(el('p', 'progress-text', `${label} ${index + 1} von ${total}`));
  if (onUndo) head.append(undoButton(onUndo));
  box.append(head);
  const bar = el('div', 'bar');
  bar.setAttribute('role', 'progressbar');
  bar.setAttribute('aria-label', 'Fortschritt der Runde');
  bar.setAttribute('aria-valuemin', '0');
  bar.setAttribute('aria-valuemax', String(total));
  bar.setAttribute('aria-valuenow', String(index));
  const fill = el('div', 'bar-fill');
  fill.style.width = `${Math.round((index / total) * 100)}%`;
  bar.append(fill);
  box.append(bar);
  return box;
}

function summaryLine(label, value) {
  const row = el('div', 'summary-row');
  row.append(el('span', null, label), el('span', 'summary-value', String(value)));
  return row;
}

/**
 * Appends "Runde geschafft" (with "rückgängig" when onUndo is given), the rows
 * ([label, value] pairs), an optional muted `note` and the action buttons.
 */
export function renderSummary(container, { onUndo, rows, note, actions }) {
  const head = el('div', 'summary-head');
  head.append(el('h1', null, 'Runde geschafft'));
  if (onUndo) head.append(undoButton(onUndo));
  const list = el('div', 'summary');
  list.append(...rows.map(([label, value]) => summaryLine(label, value)));
  const actionBox = el('div', 'actions');
  actionBox.append(...actions);
  container.append(head, list);
  if (note) container.append(el('p', 'muted summary-note', note));
  container.append(actionBox);
}
