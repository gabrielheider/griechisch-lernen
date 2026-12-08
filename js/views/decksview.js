// Decks overview (free rounds per deck or theme), printable deck list, marked cards.
// Card data is only ever written with textContent.
import { app, commit, navigate } from '../main.js';
import { toggleMarked } from '../store.js';
import { deckBar } from './home.js';
import { el, button, showCopyField } from './dom.js';

function greek(tag, className, text) {
  const node = el(tag, className, text);
  node.lang = 'el';
  return node;
}

// Themes of a deck in order of first appearance, with their card counts.
function themesOf(deck) {
  const themes = new Map();
  for (const card of deck.karten) themes.set(card.thema, (themes.get(card.thema) ?? 0) + 1);
  return [...themes].map(([name, count]) => ({ name, count }));
}

function cardsByTheme(deck) {
  const groups = new Map();
  for (const card of deck.karten) {
    if (!groups.has(card.thema)) groups.set(card.thema, []);
    groups.get(card.thema).push(card);
  }
  return groups;
}

function startFree(filter, label) {
  navigate('round', { filter, label });
}

function deckSection(deck) {
  const box = el('section', 'deck-box');
  box.append(deckBar(deck, app.state));
  box.append(el('p', 'muted deck-info', `${deck.karten.length} Karten, ${themesOf(deck).length} Themen`));
  const actions = el('div', 'deck-actions');
  actions.append(
    button('Stapel üben', 'primary', () => startFree({ stapel: deck.id }, deck.name)),
    button('als Liste zeigen', 'secondary', () => navigate('decklist', { deckId: deck.id })),
  );
  box.append(actions);
  const themes = themesOf(deck);
  if (themes.length > 0) {
    box.append(el('h3', 'theme-head', 'Themen'));
    const list = el('div', 'themes');
    for (const { name, count } of themes) {
      const b = button('', 'theme', () => startFree({ stapel: deck.id, thema: name }, name));
      b.append(el('span', 'theme-name', name), el('span', 'theme-count', String(count)));
      list.append(b);
    }
    box.append(list);
  }
  return box;
}

export function renderDecks(container) {
  container.append(el('h1', null, 'Stapel'));
  const markedCount = markedEntries().length; // same filter as the list
  container.append(button(`Markierte Karten (${markedCount})`, 'secondary marked-link', () => navigate('marked')));
  container.append(el('p', 'muted', 'Antippen eines Stapels oder Themas startet eine freie Runde. '
    + 'Sie zählt nicht zu den neuen Karten des Tages.'));
  for (const { datei, grund } of app.fehler) {
    container.append(el('p', 'error-line', `Fehler in ${datei}: ${grund}`));
  }
  if (app.decks.length === 0) container.append(el('p', 'muted', 'Keine Stapel geladen.'));
  for (const deck of app.decks) container.append(deckSection(deck));
}

// One table row per card: Greek side left, German side right. The example sentence comes
// right after the word on both sides, so that it and its translation sit side by side.
function listRow(card) {
  const row = el('tr', 'list-card');
  const left = el('td');
  const right = el('td');
  left.append(greek('p', 'list-el', card.el));
  right.append(el('p', 'list-de', card.de));
  if (card.bsp?.el) left.append(greek('p', 'list-bsp', card.bsp.el));
  if (card.bsp?.de) right.append(el('p', 'list-bsp', card.bsp.de));
  if (card.aorist) {
    const line = el('p', 'list-extra', 'Aorist: ');
    line.append(greek('span', 'list-greek-inline', card.aorist));
    left.append(line);
  }
  if (card.hinweis) right.append(el('p', 'list-extra list-hint', card.hinweis));
  left.append(el('p', 'list-id', card.id));
  row.append(left, right);
  return row;
}

function themeTable(theme, cards) {
  const section = el('section', 'list-theme');
  section.append(el('h2', 'list-theme-head', `${theme} (${cards.length})`));
  const table = el('table', 'list-table');
  const head = el('thead');
  const headRow = el('tr');
  headRow.append(el('th', null, 'Griechisch'), el('th', null, 'Deutsch'));
  head.append(headRow);
  const body = el('tbody');
  for (const card of cards) body.append(listRow(card));
  table.append(head, body);
  section.append(table);
  return section;
}

/** Plain list of all cards of a deck for proofreading, grouped by theme. params: { deckId }. */
export function renderDeckList(container, params) {
  const deck = app.decks.find((d) => d.id === params?.deckId);
  const bar = el('div', 'list-actions no-print');
  bar.append(button('zurück', 'secondary', () => navigate('decks')));
  if (!deck) {
    container.append(el('p', 'placeholder', 'Stapel nicht gefunden.'), bar);
    return;
  }
  bar.append(button('drucken', 'primary', () => window.print()));
  const page = el('div', 'list-view');
  page.append(bar, el('h1', 'list-title', deck.name), el('p', 'list-sub', `${deck.karten.length} Karten`));
  for (const [theme, cards] of cardsByTheme(deck)) page.append(themeTable(theme, cards));
  container.append(page);
}

function markedEntries() {
  const ids = Object.keys(app.state.markiert).filter((id) => app.state.markiert[id]);
  const byId = new Map(app.cards.map((card) => [card.id, card]));
  const known = app.cards.filter((card) => ids.includes(card.id));
  const unknown = ids.filter((id) => !byId.has(id)).map((id) => ({ id, el: '', de: '', fehlt: true }));
  return [...known, ...unknown];
}

function markedText(entries) {
  return entries.map((c) => `${c.id}\t${c.el}\t${c.de}`).join('\n');
}

const CLIPBOARD_TIMEOUT_MS = 1500;

async function copyList(box, text) {
  if (navigator.clipboard?.writeText && window.isSecureContext) {
    try {
      // writeText may stay pending (e.g. while a permission is undecided); then fall back.
      await Promise.race([
        navigator.clipboard.writeText(text),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), CLIPBOARD_TIMEOUT_MS)),
      ]);
      box.replaceChildren(el('p', 'status-good', 'Liste kopiert.'));
      return;
    } catch {
      // fall through to the text field
    }
  }
  // Fallback when the clipboard API is missing (plain http): a read-only text field.
  showCopyField(box, text, {
    hint: 'Kopieren ist hier nicht direkt möglich. Text markieren und kopieren:',
    label: 'Liste zum Kopieren',
  });
}

export function renderMarked(container) {
  container.append(el('h1', null, 'Markierte Karten'));
  const entries = markedEntries();
  const back = button('zurück', 'secondary', () => navigate('decks'));
  if (entries.length === 0) {
    container.append(el('p', 'placeholder', 'Keine Karten markiert.'), back);
    return;
  }
  const list = el('ul', 'marked-list');
  for (const card of entries) {
    const item = el('li', 'marked-item');
    const text = el('div', 'marked-text');
    if (card.fehlt) text.append(el('p', 'muted', 'Karte nicht mehr im Stapel'));
    else text.append(greek('p', 'marked-el', card.el), el('p', 'marked-de', card.de));
    text.append(el('p', 'list-id', card.id));
    item.append(text, button('entmarkieren', 'secondary', () => {
      if (!commit(toggleMarked(app.state, card.id))) return; // reloaded: the home view is shown
      container.replaceChildren();
      renderMarked(container);
    }));
    list.append(item);
  }
  container.append(list);
  const copyBox = el('div', 'copy-box');
  copyBox.setAttribute('role', 'status');
  const actions = el('div', 'actions');
  actions.append(button('Liste kopieren', 'primary big', () => copyList(copyBox, markedText(entries))), back);
  container.append(copyBox, actions);
}
