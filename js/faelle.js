// Fälle: Lückensätze, Format, Auswahl, Runden, Prüfung. Rein, ohne DOM und ohne Node-APIs.
import { LEVELS } from './decks.js';
import { isDue } from './scheduler.js';

export const CASES = ['Nominativ', 'Akkusativ', 'Genitiv', 'Vokativ'];
export const GAP = '___';

const REQUIRED_CASES = ['Nominativ', 'Akkusativ', 'Genitiv'];
const ID_PATTERN = /^f-\d{4}$/;

const isFilled = (v) => typeof v === 'string' && v.trim() !== '';
const countGaps = (text) => text.split(GAP).length - 1;

/** Der Fall eines Etiketts: sein erstes Wort, wenn es in CASES steht, sonst null. */
export function caseOf(etikett) {
  if (typeof etikett !== 'string') return null;
  const first = etikett.trim().split(/\s+/)[0];
  return CASES.includes(first) ? first : null;
}

function validateSatz(satz, index, seenIds) {
  if (satz === null || typeof satz !== 'object' || Array.isArray(satz)) {
    return [`Satz Nr. ${index + 1}: ist kein Objekt.`];
  }
  const label = isFilled(satz.id) ? satz.id : `Satz Nr. ${index + 1}`;
  const errors = [];
  for (const field of ['id', 'nomen', 'el', 'luecke', 'de', 'etikett', 'stufe']) {
    if (!isFilled(satz[field])) errors.push(`${label}: Pflichtfeld "${field}" fehlt oder ist leer.`);
  }
  if (isFilled(satz.id)) {
    if (!ID_PATTERN.test(satz.id)) errors.push(`${label}: Id muss die Form f-0001 haben.`);
    if (seenIds.has(satz.id)) errors.push(`${label}: Id kommt mehrfach vor.`);
    seenIds.add(satz.id);
  }
  if (isFilled(satz.stufe) && !['A1', 'A2'].includes(satz.stufe)) {
    errors.push(`${label}: stufe muss A1 oder A2 sein, nicht "${satz.stufe}".`);
  }
  if (isFilled(satz.el) && countGaps(satz.el) !== 1) {
    errors.push(`${label}: "el" muss genau eine Lücke "${GAP}" enthalten.`);
  }
  if (isFilled(satz.etikett) && !caseOf(satz.etikett)) {
    errors.push(`${label}: etikett muss mit einem Fall beginnen (${CASES.join(', ')}).`);
  }
  if (!Array.isArray(satz.optionen)) {
    errors.push(`${label}: "optionen" fehlt oder ist keine Liste.`);
    return errors;
  }
  if (satz.optionen.length < 3 || satz.optionen.length > 4) {
    errors.push(`${label}: "optionen" braucht 3 oder 4 Einträge.`);
  }
  if (!satz.optionen.every(isFilled)) {
    errors.push(`${label}: "optionen" enthält einen leeren Eintrag.`);
    return errors;
  }
  if ([satz.luecke, ...satz.optionen].some((v) => typeof v === 'string' && v !== v.trim())) {
    errors.push(`${label}: "luecke" und "optionen" dürfen keinen Leerraum am Rand haben.`);
    return errors;
  }
  const options = satz.optionen.map((o) => o.trim());
  if (new Set(options).size !== options.length) errors.push(`${label}: "optionen" enthält doppelte Einträge.`);
  if (isFilled(satz.luecke) && options.filter((o) => o === satz.luecke.trim()).length !== 1) {
    errors.push(`${label}: "luecke" muss genau einmal in "optionen" stehen.`);
  }
  return errors;
}

/** Prüft faelle.json. Gibt deutsche Fehlertexte zurück; leer heißt gültig. */
export function validateCases(data) {
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    return ['Fälle: Datei ist kein Objekt.'];
  }
  if (!Array.isArray(data.saetze)) return ['Fälle: "saetze" fehlt oder ist keine Liste.'];
  const seenIds = new Set();
  return data.saetze.flatMap((satz, index) => validateSatz(satz, index, seenIds));
}

/**
 * Prüft die Bezüge zu den Stapelkarten (cards: flache Liste mit id, art, stufe) und die Abdeckung:
 * je Nomen mindestens ein Satz für Nominativ, Akkusativ und Genitiv.
 */
export function checkCaseReferences(saetze, cards) {
  const byId = new Map(cards.map((c) => [c.id, c]));
  const errors = [];
  const covered = new Map();
  for (const satz of saetze) {
    const card = byId.get(satz.nomen);
    if (!card) {
      errors.push(`${satz.id}: Nomen "${satz.nomen}" gibt es in keinem Stapel.`);
      continue;
    }
    if (card.art !== 'nomen') errors.push(`${satz.id}: "${satz.nomen}" ist kein Nomen (art "${card.art}").`);
    if (LEVELS.indexOf(satz.stufe) < LEVELS.indexOf(card.stufe)) {
      errors.push(`${satz.id}: Stufe ${satz.stufe} liegt unter der Stufe ${card.stufe} des Nomens ${satz.nomen}.`);
    }
    if (!covered.has(satz.nomen)) covered.set(satz.nomen, new Set());
    const fall = caseOf(satz.etikett);
    if (fall) covered.get(satz.nomen).add(fall);
  }
  for (const [nomen, set] of covered) {
    for (const fall of REQUIRED_CASES) {
      if (!set.has(fall)) errors.push(`${nomen}: Es fehlt ein Satz im ${fall}.`);
    }
  }
  return errors;
}

/** Lädt daten/faelle.json. Fehler landen in `fehler`, `saetze` ist dann leer. */
export async function loadCases(fetchJson) {
  try {
    const data = await fetchJson('daten/faelle.json');
    const problems = validateCases(data);
    if (problems.length > 0) return { saetze: [], fehler: [{ datei: 'faelle.json', grund: problems.join(' ') }] };
    return { saetze: data.saetze, fehler: [] };
  } catch (error) {
    const grund = error instanceof Error ? error.message : String(error);
    return { saetze: [], fehler: [{ datei: 'faelle.json', grund }] };
  }
}

/** Alle angebotenen Sätze bis zur eingestellten Stufe, in Dateireihenfolge. */
export function caseItems(saetze, state) {
  const max = LEVELS.indexOf(state?.settings?.stufe);
  return saetze
    .filter((satz) => LEVELS.indexOf(satz.stufe) <= max)
    .map((satz) => ({ key: satz.id, satz }));
}

/**
 * Fällige Sätze zuerst (älteste zuerst, höchstens maxDue), dann neue (höchstens maxNew,
 * höchstens einer je Nomen). Die Runde ist deterministisch.
 */
export function buildCaseRound(saetze, state, today, { maxNew = 4, maxDue = 12 } = {}) {
  const cards = state?.cards ?? {};
  const items = caseItems(saetze, state);
  const due = items
    .filter((it) => cards[it.key] && isDue(cards[it.key], today))
    .sort((a, b) => (cards[a.key].faellig < cards[b.key].faellig ? -1 : cards[a.key].faellig > cards[b.key].faellig ? 1 : 0))
    .slice(0, maxDue);
  const fresh = [];
  const usedNouns = new Set();
  for (const it of items) {
    if (fresh.length >= maxNew) break;
    if (cards[it.key] || usedNouns.has(it.satz.nomen)) continue;
    usedNouns.add(it.satz.nomen);
    fresh.push(it);
  }
  return [...due, ...fresh];
}

/** Zahlen für die Übersicht: gleiche Bedeutung wie verbRoundCounts. */
export function caseRoundCounts(saetze, state, today) {
  const cards = state?.cards ?? {};
  const next = buildCaseRound(saetze, state, today);
  const due = caseItems(saetze, state).filter((it) => cards[it.key] && isDue(cards[it.key], today)).length;
  const fresh = next.filter((it) => !cards[it.key]).length;
  const moreDue = due > next.length - fresh;
  return { next: next.length, fresh, due, moreDue };
}

/** Der Text in der Lücke: am Satzanfang mit großem Anfangsbuchstaben (Akzent bleibt). */
export function gapText(satz) {
  if (!/^\s*___/.test(satz.el)) return satz.luecke;
  const [first = '', ...rest] = Array.from(satz.luecke);
  return first.toUpperCase() + rest.join('');
}

/** Der ganze Satz mit der richtigen Lösung in der Lücke. */
export function fullSentence(satz) {
  const text = gapText(satz);
  return satz.el.replace(GAP, () => text);
}

/** Teilt eine Option in Artikel (erstes Wort, auch στον/στη/στο …) und Nomen (der Rest). */
export function splitOption(option) {
  const text = option.trim();
  const at = text.indexOf(' ');
  return at < 0 ? { artikel: '', nomen: text } : { artikel: text.slice(0, at), nomen: text.slice(at + 1).trim() };
}

/** Die verschiedenen Artikel und Nomenformen aus den Optionen eines Satzes, in Optionsreihenfolge. */
export function optionParts(satz) {
  const parts = satz.optionen.map(splitOption);
  return {
    artikel: [...new Set(parts.map((p) => p.artikel))],
    nomen: [...new Set(parts.map((p) => p.nomen))],
  };
}

const GREEK_CASES = { Nominativ: 'Ονομαστική', Akkusativ: 'Αιτιατική', Genitiv: 'Γενική', Vokativ: 'Κλητική' };

/** Der Fall des Etiketts auf Griechisch, mit Zahl: „Αιτιατική πληθυντικού“. Leer bei unbekanntem Fall. */
export function greekCaseName(etikett) {
  const name = GREEK_CASES[caseOf(etikett)];
  if (!name) return '';
  return `${name} ${/Plural/.test(etikett) ? 'πληθυντικού' : 'ενικού'}`;
}
