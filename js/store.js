// Lernstand: load, save, export, import, day streak. Storage is always passed in.
import { addDays, localDate } from './scheduler.js';
import { TENSES } from './verbs.js';

export const STATE_KEY = 'griechisch.v1';
const KEY = STATE_KEY;
// A copy of a state that could not be read at start; the oldest copy is kept.
const BROKEN_KEY = 'griechisch.kaputt';
// The state an import replaced, for "rückgängig".
const PREVIOUS_KEY = 'griechisch.vorher';
const STUFEN = ['A1', 'A2', 'B1', 'B2'];
const VERB_MODES = ['sprechen', 'schreiben', 'aufdecken'];

export function defaultState() {
  return {
    version: 1,
    settings: { stufe: 'A1', neuProTag: 8, tippen: true, ton: true, verbModus: 'aufdecken', verbZeiten: [] },
    cards: {},
    markiert: {},
    tage: { letzter: '', serie: 0, neuDatum: '', neuAnzahl: 0 },
  };
}

function isPlainObject(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function objectOr(v) {
  return isPlainObject(v) ? { ...v } : {};
}

const DATE_RE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const isCount = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const isDateText = (v) => typeof v === 'string' && DATE_RE.test(v);
const dateOr = (v, fallback) => (isDateText(v) ? v : fallback);
const wholeCountOr = (v, fallback) => (Number.isInteger(v) && v >= 0 ? v : fallback);
const booleanOr = (v, fallback) => (typeof v === 'boolean' ? v : fallback);

// Repairs one card entry; anything that is not a plain object is dropped (returns null).
function normalizeCard(entry, today) {
  if (!isPlainObject(entry)) return null;
  const fach = Number.isInteger(entry.fach) ? Math.min(5, Math.max(0, entry.fach)) : 0;
  return {
    ...entry,
    fach,
    faellig: typeof entry.faellig === 'string' && DATE_RE.test(entry.faellig) ? entry.faellig : today,
    gesehen: isCount(entry.gesehen) ? entry.gesehen : 0,
    falsch: isCount(entry.falsch) ? entry.falsch : 0,
  };
}

function normalizeCards(raw, today) {
  const out = {};
  for (const [id, entry] of Object.entries(objectOr(raw))) {
    const card = normalizeCard(entry, today);
    if (card) out[id] = card;
  }
  return out;
}

// Ticked checklist items of the learning plan: { erledigt: [id] }, ids from markdown.js textId.
// Optional: returns null (the key is left out) when missing or of an unknown shape.
const PLAN_ID_RE = /^[0-9a-z]{1,16}$/;
const MAX_PLAN_ITEMS = 1000;

function normalizePlan(raw) {
  if (!isPlainObject(raw) || !Array.isArray(raw.erledigt)) return null;
  const ids = raw.erledigt.filter((id) => typeof id === 'string' && PLAN_ID_RE.test(id));
  return { erledigt: [...new Set(ids)].slice(0, MAX_PLAN_ITEMS) };
}

// Completes missing fields from defaultState() and replaces values of the wrong type by the
// default; input must be a plain object with version 1.
function normalizeState(raw, today) {
  const def = defaultState();
  const s = objectOr(raw.settings);
  const t = objectOr(raw.tage);
  const neu = Number(s.neuProTag);
  const settings = { ...def.settings, ...s };
  settings.neuProTag = typeof s.neuProTag === 'number' && Number.isFinite(neu)
    ? Math.min(30, Math.max(0, Math.round(neu)))
    : def.settings.neuProTag;
  settings.tippen = booleanOr(s.tippen, def.settings.tippen);
  settings.ton = booleanOr(s.ton, def.settings.ton);
  if (!STUFEN.includes(settings.stufe)) settings.stufe = 'A1';
  if (!VERB_MODES.includes(settings.verbModus)) settings.verbModus = def.settings.verbModus;
  const knownTenses = TENSES.map((t) => t.key);
  settings.verbZeiten = Array.isArray(settings.verbZeiten)
    ? [...new Set(settings.verbZeiten.filter((k) => knownTenses.includes(k)))]
    : [];
  const state = {
    version: 1,
    settings,
    cards: normalizeCards(raw.cards, today),
    markiert: objectOr(raw.markiert),
    tage: {
      ...t,
      letzter: dateOr(t.letzter, def.tage.letzter),
      serie: wholeCountOr(t.serie, def.tage.serie),
      neuDatum: dateOr(t.neuDatum, def.tage.neuDatum),
      neuAnzahl: wholeCountOr(t.neuAnzahl, def.tage.neuAnzahl),
    },
  };
  const plan = normalizePlan(raw.plan);
  if (plan) state.plan = plan;
  return state;
}

function parseState(text, today) {
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, grund: 'Der Text ist kein gültiges JSON.' };
  }
  if (!isPlainObject(raw)) {
    return { ok: false, grund: 'Der Inhalt ist kein Lernstand (Objekt erwartet).' };
  }
  if (raw.version !== 1) {
    return { ok: false, grund: 'Unbekannte Version des Lernstands (erwartet: Version 1).' };
  }
  return { ok: true, state: normalizeState(raw, today) };
}

function readItem(storage, key) {
  try {
    return storage.getItem(key) ?? null;
  } catch {
    return null;
  }
}

/**
 * Reads the stored state. Returns { state, text, kaputt }: text is exactly what was read
 * (null when nothing is stored), kaputt is true when that text could not be read as a
 * state. A broken text is copied to griechisch.kaputt unless an older copy is there.
 */
export function openState(storage, today = localDate(new Date())) {
  const text = storage.getItem(KEY) ?? null;
  if (text === null) return { state: defaultState(), text: null, kaputt: false };
  const r = parseState(text, today);
  if (r.ok) return { state: r.state, text, kaputt: false };
  try {
    if (storage.getItem(BROKEN_KEY) === null) storage.setItem(BROKEN_KEY, text);
  } catch {
    // keeping the copy failed; the broken text itself stays stored until the next save
  }
  return { state: defaultState(), text, kaputt: true };
}

export function loadState(storage, today) {
  return openState(storage, today).state;
}

/** Saves the state and returns the text written. */
export function saveState(storage, state) {
  const text = JSON.stringify(state);
  storage.setItem(KEY, text);
  return text;
}

/**
 * Compares the stored state text with `known`, the text this tab last read or wrote:
 * - 'same': unchanged (also when storage cannot be read; saving reports its own error)
 * - 'changed': another tab or window saved a different state since
 * - 'cleared': the key is gone although this tab knows a text. The app never removes it,
 *   so the storage was cleared from outside. That is not newer progress: this tab's state
 *   must be written back.
 */
export function storedStatus(storage, known) {
  let text;
  try {
    text = storage.getItem(KEY) ?? null;
  } catch {
    return 'same';
  }
  if (text === known) return 'same';
  if (text === null) return 'cleared';
  return 'changed';
}

/** True when another tab or window saved a different state since this tab last read or wrote. */
export function storedTextChanged(storage, known) {
  return storedStatus(storage, known) === 'changed';
}

/**
 * Saves unless another tab saved a different state since `known` (a cleared storage is
 * written back). Returns { saved: true, text } or { saved: false }. A failing write throws.
 */
export function saveIfCurrent(storage, state, known) {
  if (storedTextChanged(storage, known)) return { saved: false };
  return { saved: true, text: saveState(storage, state) };
}

/** Keeps the text of a state that an import is about to replace. Never throws. */
export function keepPrevious(storage, text) {
  try {
    storage.setItem(PREVIOUS_KEY, text);
    return true;
  } catch {
    return false;
  }
}

export function readPrevious(storage) {
  return readItem(storage, PREVIOUS_KEY);
}

export function forgetPrevious(storage) {
  try {
    storage.removeItem(PREVIOUS_KEY);
  } catch {
    // nothing to do
  }
}

/** The copy of a state that could not be read, or null. */
export function readBroken(storage) {
  return readItem(storage, BROKEN_KEY);
}

export function exportState(state) {
  return JSON.stringify(state, null, 2);
}

export function importState(text, today = localDate(new Date())) {
  return parseState(text, today);
}

export function touchDay(state, today) {
  const { letzter, serie } = state.tage;
  if (letzter === today) return { ...state, tage: { ...state.tage } };
  const next = letzter !== '' && addDays(letzter, 1) === today ? serie + 1 : 1;
  return { ...state, tage: { ...state.tage, letzter: today, serie: next } };
}

export function newCountToday(state, today) {
  return state.tage.neuDatum === today ? state.tage.neuAnzahl : 0;
}

export function addNewToday(state, today) {
  const count = newCountToday(state, today) + 1;
  return { ...state, tage: { ...state.tage, neuDatum: today, neuAnzahl: count } };
}

/** Ids of the ticked checklist items of the learning plan. */
export function planDone(state) {
  return new Set(state.plan?.erledigt ?? []);
}

/** Ticks or unticks a checklist item of the learning plan. */
export function togglePlanItem(state, id) {
  const done = state.plan?.erledigt ?? [];
  const erledigt = done.includes(id) ? done.filter((x) => x !== id) : [...done, id];
  return { ...state, plan: { erledigt } };
}

export function toggleMarked(state, cardId) {
  const markiert = { ...state.markiert };
  if (markiert[cardId]) delete markiert[cardId];
  else markiert[cardId] = true;
  return { ...state, markiert };
}
