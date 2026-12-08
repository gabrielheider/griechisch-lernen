// Learning plan: daten/lernplan.md rendered as a page, with a table of contents and
// checklists whose ticks are kept in the state (state.plan.erledigt). Text is only ever set
// with textContent or text nodes.
import { app, commit } from '../main.js';
import { parseMarkdown, plainText } from '../markdown.js';
import { planDone, togglePlanItem } from '../store.js';
import { el, button } from './dom.js';

const GREEK_LETTER = /[Ͱ-Ͽἀ-῿]/;
const LATIN_LETTER = /[A-Za-zÄÖÜäöüß]/;
const SAFE_LINK = /^https?:\/\//i;

// The parsed plan, loaded once. A failed load is forgotten, so the next visit tries again.
let planLoad = null;

async function fetchText(path) {
  const response = await fetch('./' + path);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.text();
}

function loadPlan() {
  if (!planLoad) {
    planLoad = fetchText('daten/lernplan.md').then(parseMarkdown);
    planLoad.catch(() => {
      planLoad = null;
    });
  }
  return planLoad;
}

function reasonOf(error) {
  return error instanceof Error ? error.message : String(error);
}

// Greek text set in italics or as code gets lang="el" (and with it the Greek font size).
function markGreek(node, text) {
  if (GREEK_LETTER.test(text) && !LATIN_LETTER.test(text)) node.lang = 'el';
  return node;
}

function appendInline(parent, nodes) {
  for (const node of nodes) {
    if (node.type === 'text') {
      parent.append(document.createTextNode(node.text));
    } else if (node.type === 'code') {
      parent.append(markGreek(el('code', null, node.text), node.text));
    } else if (node.type === 'strong' || node.type === 'em') {
      const tag = el(node.type);
      appendInline(tag, node.children);
      parent.append(node.type === 'em' ? markGreek(tag, plainText(node.children)) : tag);
    } else if (node.type === 'link') {
      // Only web links open (in a new tab); anything else stays plain text.
      const link = el(SAFE_LINK.test(node.href) ? 'a' : 'span');
      if (link.tagName === 'A') {
        link.href = node.href;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
      }
      appendInline(link, node.children);
      parent.append(link);
    }
  }
}

function inlineBlock(tag, className, children) {
  const node = el(tag, className);
  appendInline(node, children);
  return node;
}

function tableBlock(block) {
  const wrap = el('div', 'plan-table-wrap');
  const table = el('table', 'plan-table');
  const head = el('thead');
  const headRow = el('tr');
  for (const cell of block.head) headRow.append(inlineBlock('th', null, cell));
  head.append(headRow);
  const body = el('tbody');
  for (const row of block.rows) {
    const tr = el('tr');
    for (const cell of row) tr.append(inlineBlock('td', null, cell));
    body.append(tr);
  }
  table.append(head, body);
  wrap.append(table);
  return wrap;
}

function countText(items) {
  const done = planDone(app.state);
  const n = items.filter((item) => done.has(item.id)).length;
  return `${n} von ${items.length} abgehakt`;
}

// A list whose items are all tasks becomes a checklist with a counter above it.
function checklist(block) {
  const box = el('div', 'plan-checklist');
  const count = el('p', 'plan-count', countText(block.items));
  count.setAttribute('aria-live', 'polite');
  const list = el('ul', 'plan-tasks');
  const done = planDone(app.state);
  for (const item of block.items) {
    const li = el('li', 'plan-task');
    const label = el('label', 'plan-task-label');
    const check = el('input', 'plan-check');
    check.type = 'checkbox';
    check.checked = done.has(item.id);
    check.addEventListener('change', () => {
      if (!commit(togglePlanItem(app.state, item.id))) return; // reloaded: the home view is shown
      check.checked = planDone(app.state).has(item.id);
      count.textContent = countText(block.items);
    });
    label.append(check, inlineBlock('span', 'plan-task-text', item.children));
    li.append(label);
    list.append(li);
  }
  box.append(count, list);
  return box;
}

function listBlock(block) {
  if (block.items.length > 0 && block.items.every((item) => item.task)) return checklist(block);
  const list = el(block.ordered ? 'ol' : 'ul', 'plan-list');
  if (block.ordered && block.start !== 1) list.start = block.start;
  for (const item of block.items) list.append(inlineBlock('li', null, item.children));
  return list;
}

function blockNode(block) {
  if (block.type === 'heading') return inlineBlock(`h${block.level}`, `plan-h${block.level}`, block.children);
  if (block.type === 'paragraph') return inlineBlock('p', null, block.children);
  if (block.type === 'list') return listBlock(block);
  if (block.type === 'table') return tableBlock(block);
  return el('hr', 'plan-hr');
}

// Contents from the level-2 headings; a tap scrolls to the heading (the URL stays as it is).
function contents(targets) {
  const nav = el('nav', 'plan-toc no-print');
  nav.setAttribute('aria-label', 'Inhalt');
  nav.append(el('h2', 'plan-toc-title', 'Inhalt'));
  const list = el('div', 'plan-toc-list');
  for (const { title, node } of targets) {
    list.append(button(title, 'plan-toc-link', () => {
      node.scrollIntoView({ behavior: 'smooth', block: 'start' });
      node.focus({ preventScroll: true });
    }));
  }
  nav.append(list);
  return nav;
}

function drawPlan(page, blocks) {
  const nodes = blocks.map(blockNode);
  const targets = [];
  blocks.forEach((block, i) => {
    if (block.type === 'heading' && block.level === 2) {
      nodes[i].tabIndex = -1;
      targets.push({ title: plainText(block.children), node: nodes[i] });
    }
  });
  // The contents come right after the title (or first, if there is none).
  const at = blocks[0]?.type === 'heading' && blocks[0].level === 1 ? 1 : 0;
  if (targets.length > 0) nodes.splice(at, 0, contents(targets));
  page.replaceChildren(...nodes);
}

/** The learning plan. Only this view shows a load error of lernplan.md. */
export function renderPlan(container) {
  const page = el('article', 'plan');
  page.append(el('p', 'placeholder', 'Lädt …'));
  container.append(page);
  loadPlan().then(
    (blocks) => {
      if (page.isConnected) drawPlan(page, blocks);
    },
    (error) => {
      if (page.isConnected) {
        page.replaceChildren(el('p', 'error-line', `Der Lernplan konnte nicht geladen werden: ${reasonOf(error)}`));
      }
    },
  );
}
