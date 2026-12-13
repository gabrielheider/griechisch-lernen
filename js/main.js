// App shell: loads state and decks, owns the bottom navigation and the view registry.
import {
  openState, saveIfCurrent, storedStatus, storedTextChanged, defaultState, importState,
  keepPrevious, readPrevious, forgetPrevious, STATE_KEY,
} from './store.js';
import { localDate } from './scheduler.js';
import { loadDecks, allCards } from './decks.js';
import { loadVerbs } from './verbs.js';
import { EXERCISES, emptyExercises, loadExercises } from './grammatik.js';
import { renderOverview, renderRound as renderExerciseRound } from './views/faelle.js';
import { renderGrammar } from './views/grammatik.js';
import { renderHome } from './views/home.js';
import { renderRound } from './views/round.js';
import { renderDecks, renderDeckList, renderMarked } from './views/decksview.js';
import { renderSettings } from './views/settings.js';
import { renderVerbs, renderVerbRound } from './views/verbs.js';
import { renderVerbList } from './views/verblist.js';
import { renderPlan } from './views/plan.js';
import { el, button } from './views/dom.js';

// verbFehler holds a load error of verben.json; only the Verben view shows it.
export const app = { state: defaultState(), decks: [], cards: [], fehler: [], verbs: [], verbFehler: [], uebungen: emptyExercises() };

// View registry. A view is a function (container, params) => void.
// `nav` names the bottom-navigation entry that is highlighted while the view is shown;
// it may be a function of the view's params.
const views = {
  home: { render: renderHome, nav: 'home' },
  round: { render: renderRound, nav: (params) => (params?.filter ? 'decks' : 'home') },
  decks: { render: renderDecks, nav: 'decks' },
  decklist: { render: renderDeckList, nav: 'decks' },
  marked: { render: renderMarked, nav: 'decks' },
  verbs: { render: renderVerbs, nav: 'verbs' },
  verbround: { render: renderVerbRound, nav: 'verbs' },
  verblist: { render: renderVerbList, nav: 'verbs' },
  grammatik: { render: renderGrammar, nav: 'verbs' },
  plan: { render: renderPlan, nav: 'plan' },
  settings: { render: renderSettings, nav: 'settings' },
};

// Each grammar exercise has an overview and a round, both described by its entry in EXERCISES.
for (const ex of EXERCISES) {
  views[ex.view] = { render: (container) => renderOverview(ex, container), nav: 'verbs' };
  views[ex.roundView] = { render: (container) => renderExerciseRound(ex, container), nav: 'verbs' };
}

// Overview views that show day-dependent numbers; they are drawn again after a day change.
const DAY_VIEWS = ['home', 'verbs', 'grammatik', ...EXERCISES.map((ex) => ex.view)];

// Bottom navigation entries in display order.
const navEntries = [
  { view: 'home', label: 'Lernen' },
  { view: 'decks', label: 'Stapel' },
  { view: 'verbs', label: 'Verben' },
  { view: 'plan', label: 'Plan' },
  { view: 'settings', label: 'Einstellungen' },
];

const ERROR_TEXT = 'Etwas ist schiefgegangen. Lade die Seite neu. Dein Lernstand ist gespeichert.';
const RELOADED_TEXT = 'Der Lernstand wurde in einem anderen Fenster geändert und neu geladen.';
const INPUT_DROPPED_TEXT = 'Deine letzte Eingabe hier wurde nicht gespeichert.';
const BROKEN_TEXT = 'Der gespeicherte Lernstand war nicht lesbar und wurde beiseitegelegt.';
const START_FAILED_TEXT = 'Die App konnte nicht starten. Lade die Seite neu. Dein Lernstand ist nicht verloren.';

let storageNoticeShown = false;
let noticeTransient = false; // the notice disappears on the next navigation
let ready = false; // state and decks are loaded and the first view is shown
// The exact text this tab last read from or wrote to griechisch.v1. When another text is
// stored, another tab (or window) has saved since, and this tab must not overwrite it.
// When the key is missing, the storage was cleared from outside: this tab writes back.
let knownText = null;
let current = { view: 'home', params: undefined, date: '' };
let leaveHandler = null;

/**
 * Shows a line at the top of the page. `action` ({ label, onClick }) adds a button;
 * a transient notice disappears on the next navigation.
 */
export function showNotice(text, { action, transient = false } = {}) {
  const box = document.getElementById('notice');
  box.replaceChildren(el('span', 'notice-text', text));
  if (action) box.append(button(action.label, 'notice-action', action.onClick));
  box.hidden = false;
  noticeTransient = transient;
}

function hideNotice() {
  const box = document.getElementById('notice');
  box.replaceChildren();
  box.hidden = true;
  noticeTransient = false;
}

export function browserStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

// Another tab saved: take its state, leave whatever runs here and show the start page.
// inputDropped: a change made here was refused for it (the notice says so).
function reloadFromStorage(inputDropped) {
  const store = browserStorage();
  let opened;
  try {
    opened = openState(store);
  } catch {
    return;
  }
  app.state = opened.state;
  knownText = opened.text;
  navigate('home');
  if (opened.kaputt) showNotice(BROKEN_TEXT);
  else showNotice(inputDropped ? `${RELOADED_TEXT} ${INPUT_DROPPED_TEXT}` : RELOADED_TEXT);
}

// True (after reloading) when another tab saved a different state. A storage cleared from
// outside gets this tab's state back, without a notice.
function reloadIfChangedElsewhere() {
  const store = browserStorage();
  if (!store) return false;
  const status = storedStatus(store, knownText);
  if (status === 'cleared') commit(app.state);
  if (status !== 'changed') return false;
  reloadFromStorage(false);
  return true;
}

/**
 * Sets the new state and saves it. A storage error shows a notice instead of throwing.
 * Returns false when another tab has saved meanwhile: then nothing is written, the newer
 * state is loaded and the start page is shown; the caller must not draw anything further.
 */
export function commit(newState) {
  let result;
  try {
    const store = browserStorage();
    if (!store) throw new Error('kein localStorage');
    result = saveIfCurrent(store, newState, knownText);
  } catch {
    app.state = newState;
    if (!storageNoticeShown) {
      storageNoticeShown = true;
      showNotice('Speichern ist nicht möglich (Speicher voll oder privater Modus). '
        + 'Der Lernstand geht beim Schließen der Seite verloren.');
    }
    return true;
  }
  if (!result.saved) {
    reloadFromStorage(true);
    return false;
  }
  app.state = newState;
  knownText = result.text;
  return true;
}

/**
 * Replaces the whole state (restoring a backup). The replaced state is kept under
 * griechisch.vorher, and a notice offers "rückgängig" once. Returns false like commit.
 */
export function replaceState(newState) {
  const store = browserStorage();
  // Stale check first, so that a refused restore leaves griechisch.vorher alone.
  if (store && storedTextChanged(store, knownText)) {
    reloadFromStorage(true);
    return false;
  }
  const before = JSON.stringify(app.state);
  const kept = store ? keepPrevious(store, before) : false;
  if (!commit(newState)) return false;
  if (kept) {
    showNotice('Der vorige Stand ist aufgehoben.', {
      transient: true,
      action: { label: 'rückgängig', onClick: undoReplace },
    });
  }
  return true;
}

function undoReplace() {
  hideNotice();
  const store = browserStorage();
  const text = store ? readPrevious(store) : null;
  if (text === null) return;
  const result = importState(text);
  if (!result.ok || !commit(result.state)) return;
  forgetPrevious(store);
  navigate('settings', { meldung: 'Der vorige Stand ist wieder da.' });
}

/** Registers a function that runs once when the current view is left (before the next one renders). */
export function onLeave(teardown) {
  leaveHandler = teardown;
}

export function navigate(view, params) {
  const teardown = leaveHandler;
  leaveHandler = null;
  if (teardown) {
    try {
      teardown();
    } catch (error) {
      reportError(error);
    }
  }
  if (noticeTransient) hideNotice();
  const name = views[view] ? view : 'home';
  const entry = views[name];
  current = { view: name, params, date: localDate(new Date()) };
  const main = document.getElementById('view');
  main.replaceChildren();
  window.scrollTo(0, 0);
  const navView = typeof entry.nav === 'function' ? entry.nav(params) : entry.nav;
  for (const navButton of document.querySelectorAll('#nav button')) {
    const active = navButton.dataset.view === navView;
    navButton.classList.toggle('active', active);
    if (active) navButton.setAttribute('aria-current', 'page');
    else navButton.removeAttribute('aria-current');
  }
  entry.render(main, params);
}

// Back to the page (other tab, app switch, wake-up): take a newer state from another tab,
// and draw an overview again when the day has changed since it was drawn.
function onReturn() {
  if (!ready) return;
  if (reloadIfChangedElsewhere()) return;
  if (DAY_VIEWS.includes(current.view) && localDate(new Date()) !== current.date) {
    navigate(current.view, current.params);
  }
}

function reportError() {
  // A failing storage is the more important message; keep it.
  if (!storageNoticeShown) showNotice(ERROR_TEXT);
}

function buildNav() {
  const nav = document.getElementById('nav');
  for (const { view, label } of navEntries) {
    const b = button(label, null, () => navigate(view));
    b.dataset.view = view;
    nav.append(b);
  }
}

async function fetchJson(path) {
  const response = await fetch('./' + path);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

// Asks the browser not to clear the storage on its own; the answer does not matter.
function requestPersistentStorage() {
  try {
    navigator.storage?.persist?.()?.catch?.(() => {});
  } catch {
    // not supported
  }
}

async function start() {
  buildNav();
  const store = browserStorage();
  try {
    if (!store) throw new Error('kein localStorage');
    const opened = openState(store);
    app.state = opened.state;
    knownText = opened.text;
    if (opened.kaputt) showNotice(BROKEN_TEXT);
  } catch {
    app.state = defaultState();
    storageNoticeShown = true;
    showNotice('Der gespeicherte Lernstand kann nicht gelesen werden (privater Modus?). '
      + 'Fortschritt wird nicht gespeichert.');
  }
  requestPersistentStorage();
  const [{ decks, fehler }, verbResult, exercises] = await Promise.all([
    loadDecks(fetchJson), loadVerbs(fetchJson), loadExercises(fetchJson),
  ]);
  app.decks = decks;
  app.fehler = fehler;
  app.cards = allCards(decks);
  app.verbs = verbResult.verbs;
  app.verbFehler = verbResult.fehler;
  app.uebungen = exercises;
  navigate('home');
  ready = true;
}

window.addEventListener('error', () => reportError());
window.addEventListener('unhandledrejection', () => reportError());
window.addEventListener('storage', (event) => {
  // key null: the whole storage was cleared
  if (ready && (event.key === STATE_KEY || event.key === null)) reloadIfChangedElsewhere();
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') onReturn();
});
window.addEventListener('pageshow', onReturn);

start().catch(() => {
  document.getElementById('view').replaceChildren(el('p', 'error-line', START_FAILED_TEXT));
});
