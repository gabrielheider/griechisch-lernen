// Lückensatz-Übungen (Fälle und die Grammatikübungen): Übersicht und Runde. Satzdaten werden nur mit
// textContent geschrieben. Alle Übungen nutzen dieselbe Ansicht; die Beschreibung aus grammatik.js legt
// Titel, Spalten und Ansichtsnamen fest.
import { app, commit, navigate, onLeave } from '../main.js';
import { localDate, rate } from '../scheduler.js';
import { touchDay } from '../store.js';
import {
  buildCaseRound, caseItems, caseRoundCounts, fullSentence, gapText, GAP, splitOption, optionParts, greekCaseName,
} from '../faelle.js';
import { REGELN } from '../regeln.js';
import { withSpeaker, TURN_GUARD_MS } from './modes.js';
import { stat, progress, renderSummary } from './roundparts.js';
import { el, button, ignoreEarlyTaps } from './dom.js';

let cround = null;
const BACK_TEXT = 'zurück zur Grammatik';

// Sätze und Ladefehler einer Übung.
const dataOf = (ex) => app.uebungen[ex.key] ?? { saetze: [], fehler: [] };

function loadError(ex) {
  const [first] = dataOf(ex).fehler;
  return first ? `${ex.loadErrorText}: ${first.grund}` : '';
}

function shuffle(list) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Startseite einer Übung. */
export function renderOverview(ex, container) {
  container.append(el('h1', null, ex.title));
  const error = loadError(ex);
  if (error) {
    container.append(
      el('p', 'error-line', error),
      button(BACK_TEXT, 'secondary big', () => navigate('grammatik')),
    );
    return;
  }
  const today = localDate(new Date());
  const sentences = dataOf(ex).saetze;
  const items = caseItems(sentences, app.state);
  const { next, fresh, due, moreDue } = caseRoundCounts(sentences, app.state, today);
  const stats = el('div', 'stats verb-stats');
  stats.append(stat(next - fresh, 'fällig'), stat(fresh, 'neu'));
  container.append(el('p', 'verb-next', `Nächste Runde: ${next} ${next === 1 ? 'Aufgabe' : 'Aufgaben'}`), stats);
  if (moreDue) container.append(el('p', 'muted verb-due-total', `${due} fällig insgesamt`));

  const actions = el('div', 'actions');
  const start = button('Runde starten', 'primary big', () => navigate(ex.roundView));
  if (items.length === 0) {
    start.disabled = true;
    actions.append(el('p', 'muted center', 'Keine Sätze für diese Stufe.'));
  } else if (next === 0) {
    start.disabled = true;
    actions.append(el('p', 'muted center', 'Für heute ist alles erledigt.'));
  }
  actions.append(start, button(BACK_TEXT, 'secondary big', () => navigate('grammatik')));
  const rule = ruleBox(ex);
  if (rule) container.append(rule);
  container.append(actions);
}

// „Worum geht es?“: die Regel der Übung zum Aufklappen (Tabelle, Merksätze, Beispiele).
function ruleBox(ex) {
  const regel = REGELN[ex.key];
  if (!regel) return null;
  const box = el('details', 'rule');
  box.append(el('summary', null, 'Worum geht es?'), el('p', null, regel.kurz));
  if (regel.tabelle) {
    const table = el('table', 'rule-table');
    const head = el('tr');
    head.append(...regel.tabelle.kopf.map((text) => el('th', null, text)));
    table.append(head);
    for (const zeile of regel.tabelle.zeilen) {
      const row = el('tr');
      row.append(el('th', null, zeile[0]), ...zeile.slice(1).map((text) => el('td', null, text)));
      table.append(row);
    }
    const wrap = el('div', 'rule-table-wrap');
    wrap.append(table);
    box.append(wrap);
  }
  const list = el('ul', 'rule-points');
  list.append(...regel.punkte.map((text) => el('li', null, text)));
  box.append(list);
  for (const beispiel of regel.beispiele) {
    const line = el('p', 'rule-example');
    const greek = el('span', 'rule-example-el', beispiel.el);
    greek.lang = 'el';
    line.append(greek, el('span', 'rule-example-de', beispiel.de));
    box.append(line);
  }
  return box;
}

// ---------------------------------------------------------------------------------------
// Runde

export function renderRound(ex, container) {
  const today = localDate(new Date());
  const tasks = loadError(ex) ? [] : buildCaseRound(dataOf(ex).saetze, app.state, today);
  if (tasks.length === 0) {
    cround = null;
    container.append(
      el('p', 'placeholder', 'Heute ist kein Satz fällig und es gibt keine neuen mehr.'),
      button('zurück', 'primary big', () => navigate(ex.view)),
    );
    return;
  }
  if (!commit(touchDay(app.state, today))) return; // another tab saved: home is shown
  cround = {
    ex,
    container,
    tasks,
    index: 0,
    counts: { gewusst: 0, nicht: 0 },
    undo: null, // snapshot taken before the last rated task
  };
  const current = cround;
  onLeave(() => {
    if (cround === current) cround = null;
  });
  showTask(cround);
}

const undoOf = (r) => (r.undo ? () => undoLastTask(r) : null);

function showTask(r) {
  if (cround !== r) return; // the user has left this round
  r.container.replaceChildren();
  window.scrollTo(0, 0);
  if (r.index >= r.tasks.length) {
    showSummary(r);
    return;
  }
  const item = r.tasks[r.index];
  const box = el('div', 'step verb-task');
  r.container.append(progress('Aufgabe', r.index, r.tasks.length, undoOf(r)), box);
  renderTask(box, r.ex, item.satz, (rating) => finishTask(r, item, rating));
}

function finishTask(r, item, rating) {
  if (cround !== r) return;
  const today = localDate(new Date());
  r.undo = { index: r.index, key: item.key, entry: app.state.cards[item.key], counts: { ...r.counts } };
  const cards = { ...app.state.cards, [item.key]: rate(app.state.cards[item.key], rating, today) };
  if (!commit({ ...app.state, cards })) return; // another tab saved: home is shown
  r.counts[rating] += 1;
  r.index += 1;
  showTask(r);
}

// Puts the learning state and the round back to the moment before the last rated task.
function undoLastTask(r) {
  const snap = r.undo;
  if (!snap) return;
  const cards = { ...app.state.cards };
  if (snap.entry === undefined) delete cards[snap.key];
  else cards[snap.key] = snap.entry;
  if (!commit({ ...app.state, cards })) return; // another tab saved: home is shown
  cround = r; // the summary may already have closed the round
  Object.assign(r, { index: snap.index, counts: snap.counts, undo: null });
  showTask(r);
}

function showSummary(r) {
  const { counts } = r;
  renderSummary(r.container, {
    onUndo: undoOf(r),
    rows: [
      ['Aufgaben', r.tasks.length],
      ['gewusst', counts.gewusst],
      ['nicht gewusst', counts.nicht],
    ],
    actions: [
      button('noch eine Runde', 'secondary big', () => navigate(r.ex.roundView)),
      button('fertig', 'primary big', () => navigate(r.ex.view)),
    ],
  });
  cround = null;
}

// ---------------------------------------------------------------------------------------
// Eine Aufgabe: Satz mit Lücke, Optionen, danach Auflösung.

// The gap shows what is picked so far; after checking it shows the solution.
function sentenceNode(satz, gapContent, filled) {
  const [before, after] = satz.el.split(GAP);
  const line = el('p', 'case-sentence');
  line.lang = 'el';
  const gap = el('span', filled ? 'case-gap filled' : 'case-gap', gapContent);
  line.append(document.createTextNode(before), gap, document.createTextNode(after));
  return { line, gap };
}

// One column of buttons (articles, noun forms or other options); one of them can be picked, and changed.
function pickColumn(title, values, onChange) {
  const col = el('div', 'case-col');
  col.append(el('p', 'case-col-title', title));
  let picked = null;
  const buttons = values.map((value) => {
    const b = el('button', 'choice', value);
    b.type = 'button';
    b.lang = 'el';
    b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', () => {
      picked = value;
      for (const other of buttons) {
        other.classList.toggle('selected', other === b);
        other.setAttribute('aria-pressed', String(other === b));
      }
      onChange();
    });
    col.append(b);
    return b;
  });
  return {
    col,
    picked: () => picked,
    // Locks the column: the right value turns green, a wrong pick red.
    resolve(solution) {
      buttons.forEach((b, i) => {
        b.disabled = true;
        b.classList.remove('selected');
        if (values[i] === solution) b.classList.add('correct');
        else if (values[i] === picked) b.classList.add('wrong');
      });
    },
  };
}

// Picking from options: one column per entry of ex.spalten (two columns split article and noun/adjective).
function renderTask(container, ex, satz, done) {
  const body = el('div', 'step-body');
  const answers = el('div', 'step-answers');
  container.append(body, answers);

  const sentenceBox = el('div', 'case-sentence-box');
  const open = sentenceNode(satz, '', false);
  sentenceBox.append(open.line);
  body.append(sentenceBox, el('p', 'case-de', satz.de));

  const split = ex.spalten.length === 2;
  const parts = split ? optionParts(satz) : null;
  const solutions = split ? Object.values(splitOption(satz.luecke)) : [satz.luecke];
  let checked = false;
  const check = button('prüfen', 'primary', evaluate);
  check.disabled = true;
  const update = () => {
    open.gap.textContent = columns.map((c) => c.picked()).filter(Boolean).join(' ');
    check.disabled = !columns.every((c) => c.picked());
  };
  const columns = split
    ? [pickColumn(ex.spalten[0], shuffle(parts.artikel), update), pickColumn(ex.spalten[1], shuffle(parts.nomen), update)]
    : [pickColumn(ex.spalten[0], shuffle(satz.optionen), update)];
  const grid = el('div', split ? 'case-cols' : 'case-cols single');
  grid.append(...columns.map((c) => c.col));
  answers.append(grid, check);

  function evaluate() {
    if (checked || !columns.every((c) => c.picked())) return;
    checked = true;
    const right = columns.every((c, i) => c.picked() === solutions[i]);
    columns.forEach((c, i) => c.resolve(solutions[i]));
    sentenceBox.replaceChildren(withSpeaker(sentenceNode(satz, gapText(satz), true).line, fullSentence(satz)));
    // The etikett in German and, where the exercise wants it, the case on its own line in Greek
    // (Greek text keeps its larger size).
    const label = el('div', 'case-label');
    label.append(el('p', 'muted', satz.etikett));
    const greek = ex.fallname ? greekCaseName(satz.etikett) : '';
    if (greek) {
      const greekNode = el('p', 'muted case-label-el', greek);
      greekNode.lang = 'el';
      label.append(greekNode);
    }
    const verdict = el('p', `feedback-title ${right ? 'good' : 'bad'}`, right ? 'richtig' : 'leider falsch');
    verdict.setAttribute('role', 'status');
    body.append(verdict, label);
    const rating = right ? 'gewusst' : 'nicht';
    // "weiter" takes the place of "prüfen": the second tap of a double tap is ignored.
    check.replaceWith(button('weiter', 'primary', ignoreEarlyTaps(() => done(rating), TURN_GUARD_MS)));
  }
}
