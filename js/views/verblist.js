// Printable list of all verb tables: per verb one compact table (tenses as rows, persons as
// columns), German meaning, hint and id. Print rules in style.css keep a verb on one page.
import { app, navigate } from '../main.js';
import { PERSONS, TENSES } from '../verbs.js';
import { verbLoadError } from './verbs.js';
import { el, button } from './dom.js';

function greek(tag, className, text) {
  const node = el(tag, className, text);
  node.lang = 'el';
  return node;
}

function verbTable(verb) {
  const table = el('table', 'verb-table');
  const head = el('thead');
  const headRow = el('tr');
  headRow.append(el('th', null, 'Zeit'), ...PERSONS.map((p) => el('th', null, p)));
  head.append(headRow);
  const tbody = el('tbody');
  for (const tense of TENSES) {
    const forms = verb.formen[tense.key];
    if (!forms) continue;
    const row = el('tr');
    row.append(el('th', 'verb-table-tense', tense.name));
    const cells = PERSONS.map(() => el('td'));
    // The imperative has only "du" and "ihr": its forms go into those two columns.
    tense.persons.forEach((person, i) => {
      cells[PERSONS.indexOf(person)].append(greek('span', 'verb-table-form', forms[i]));
    });
    row.append(...cells);
    tbody.append(row);
  }
  table.append(head, tbody);
  return table;
}

function verbSection(verb) {
  const section = el('section', 'verb-print');
  const title = el('h2', 'list-theme-head');
  title.append(greek('span', 'verb-print-el', verb.el), document.createTextNode(` – ${verb.de}`));
  section.append(title);
  if (verb.hinweis) section.append(el('p', 'list-extra list-hint', verb.hinweis));
  const wrap = el('div', 'verb-table-wrap');
  wrap.append(verbTable(verb));
  section.append(wrap, el('p', 'list-id', verb.id));
  return section;
}

/** All verb tables, printable like the deck list. */
export function renderVerbList(container) {
  const bar = el('div', 'list-actions no-print');
  bar.append(button('zurück', 'secondary', () => navigate('verbs')));
  const error = verbLoadError();
  if (error) {
    container.append(el('p', 'error-line', error), bar);
    return;
  }
  bar.append(button('drucken', 'primary', () => window.print()));
  const page = el('div', 'list-view');
  page.append(bar, el('h1', 'list-title', 'Verben'), el('p', 'list-sub', `${app.verbs.length} Verben`));
  for (const verb of app.verbs) page.append(verbSection(verb));
  container.append(page);
}
