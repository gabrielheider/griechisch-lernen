// Verben konjugieren: Format, Auswahl, Runden, Prüfung. Rein, ohne DOM und ohne Node-APIs.
import { LEVELS } from './decks.js';
import { levenshtein, normalizeGreek } from './normalize.js';
import { isDue } from './scheduler.js';

export const PERSONS = ['ich', 'du', 'er/sie/es', 'wir', 'ihr', 'sie'];
const IMPERATIVE_PERSONS = ['du', 'ihr'];

export const TENSES = [
  { key: 'praesens', name: 'Gegenwart', stufe: 'A1', persons: PERSONS },
  { key: 'aorist', name: 'Vergangenheit (Aorist)', stufe: 'A2', persons: PERSONS },
  { key: 'futur', name: 'Zukunft (θα)', stufe: 'A2', persons: PERSONS },
  { key: 'na', name: 'να-Form', stufe: 'A2', persons: PERSONS },
  { key: 'imperativ', name: 'Befehlsform', stufe: 'A2', persons: IMPERATIVE_PERSONS },
  { key: 'paratatikos', name: 'Vergangenheit im Verlauf (Paratatikos)', stufe: 'B1', persons: PERSONS },
  { key: 'perfekt', name: 'Perfekt', stufe: 'B1', persons: PERSONS },
];

const GREEK_LETTER = /[\u0370-\u03FF\u1F00-\u1FFF]/;
const PRONOUNS = new Set(
  ['εγώ', 'εσύ', 'αυτός', 'αυτή', 'αυτό', 'εμείς', 'εσείς', 'αυτοί', 'αυτές', 'αυτά', 'και']
    .map(normalizeGreek),
);

const isFilled = (v) => typeof v === 'string' && v.trim() !== '';
const splitVariants = (text) => text.split(' / ').map((v) => v.trim()).filter(Boolean);
const wordsOf = (text) => text.trim().split(/\s+/).filter(Boolean);

function validateVerb(verb, index, seenIds) {
  if (verb === null || typeof verb !== 'object' || Array.isArray(verb)) {
    return [`Verb Nr. ${index + 1}: ist kein Objekt.`];
  }
  const label = isFilled(verb.id) ? verb.id : `Verb Nr. ${index + 1}`;
  const errors = [];
  for (const field of ['id', 'el', 'de', 'stufe']) {
    if (!isFilled(verb[field])) errors.push(`${label}: Pflichtfeld "${field}" fehlt oder ist leer.`);
  }
  if (isFilled(verb.id)) {
    if (seenIds.has(verb.id)) errors.push(`${label}: Id kommt mehrfach vor.`);
    seenIds.add(verb.id);
  }
  if (isFilled(verb.stufe) && !LEVELS.includes(verb.stufe)) {
    errors.push(`${label}: unbekannte stufe "${verb.stufe}".`);
  }
  if (isFilled(verb.el) && !GREEK_LETTER.test(verb.el)) {
    errors.push(`${label}: "el" enthält keinen griechischen Buchstaben.`);
  }
  if (verb.hinweis !== undefined && !isFilled(verb.hinweis)) {
    errors.push(`${label}: "hinweis" muss ein nicht leerer Text sein.`);
  }
  const formen = verb.formen;
  if (formen === null || typeof formen !== 'object' || Array.isArray(formen)) {
    errors.push(`${label}: "formen" fehlt oder ist kein Objekt.`);
    return errors;
  }
  if (!('praesens' in formen)) errors.push(`${label}: Zeit "praesens" fehlt (Pflicht).`);
  for (const [key, forms] of Object.entries(formen)) {
    const tense = TENSES.find((t) => t.key === key);
    if (!tense) {
      errors.push(`${label}: unbekannte Zeit "${key}".`);
      continue;
    }
    if (!Array.isArray(forms) || forms.length !== tense.persons.length) {
      errors.push(`${label}: Zeit "${key}" braucht genau ${tense.persons.length} Formen.`);
      continue;
    }
    forms.forEach((form, i) => {
      if (!isFilled(form) || !splitVariants(form).length) {
        errors.push(`${label}: Zeit "${key}", Form ${i + 1} ist leer.`);
      } else if (!splitVariants(form).every((v) => GREEK_LETTER.test(v))) {
        errors.push(`${label}: Zeit "${key}", Form ${i + 1} enthält keinen griechischen Buchstaben.`);
      }
    });
  }
  errors.push(...validateExamples(verb, label));
  return errors;
}

// beispiele (optional): je Zeit ein Satz { el, de }; nur für Zeiten, die das Verb in formen hat.
function validateExamples(verb, label) {
  const beispiele = verb.beispiele;
  if (beispiele === undefined) return [];
  if (beispiele === null || typeof beispiele !== 'object' || Array.isArray(beispiele)) {
    return [`${label}: "beispiele" ist kein Objekt.`];
  }
  const errors = [];
  for (const [key, satz] of Object.entries(beispiele)) {
    if (!(key in verb.formen)) {
      errors.push(`${label}: Beispiel für "${key}", aber das Verb hat diese Zeit nicht.`);
    } else if (satz === null || typeof satz !== 'object' || !isFilled(satz.el) || !isFilled(satz.de)) {
      errors.push(`${label}: Beispiel für "${key}" braucht "el" und "de".`);
    } else if (!GREEK_LETTER.test(satz.el)) {
      errors.push(`${label}: Beispiel für "${key}" enthält keinen griechischen Buchstaben.`);
    }
  }
  return errors;
}

/** Prüft verben.json. Gibt deutsche Fehlertexte zurück; leer heißt gültig. */
export function validateVerbs(data) {
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    return ['Verben: Datei ist kein Objekt.'];
  }
  if (!Array.isArray(data.verben)) return ['Verben: "verben" fehlt oder ist keine Liste.'];
  const seenIds = new Set();
  return data.verben.flatMap((verb, index) => validateVerb(verb, index, seenIds));
}

/** Lädt daten/verben.json. Fehler landen in `fehler`, `verbs` ist dann leer. */
export async function loadVerbs(fetchJson) {
  try {
    const data = await fetchJson('daten/verben.json');
    const problems = validateVerbs(data);
    if (problems.length > 0) return { verbs: [], fehler: [{ datei: 'verben.json', grund: problems.join(' ') }] };
    return { verbs: data.verben, fehler: [] };
  } catch (error) {
    const grund = error instanceof Error ? error.message : String(error);
    return { verbs: [], fehler: [{ datei: 'verben.json', grund }] };
  }
}

/** Alle angebotenen Kombinationen aus Verb und Zeit, in Datei- und Zeitenreihenfolge. */
export function verbItems(verbs, state) {
  const settings = state?.settings ?? {};
  const max = LEVELS.indexOf(settings.stufe);
  const off = Array.isArray(settings.verbZeiten) ? settings.verbZeiten : [];
  const items = [];
  for (const verb of verbs) {
    if (LEVELS.indexOf(verb.stufe) > max) continue;
    for (const tense of TENSES) {
      if (!verb.formen[tense.key]) continue;
      if (LEVELS.indexOf(tense.stufe) > max || off.includes(tense.key)) continue;
      items.push({ key: `${verb.id}:${tense.key}`, verb, tense });
    }
  }
  return items;
}

/**
 * Fällige Einträge zuerst (älteste zuerst, höchstens maxDue), dann neue (höchstens maxNew,
 * höchstens eine neue Zeit je Verb). Die Runde ist deterministisch.
 */
export function buildVerbRound(verbs, state, today, { maxNew = 4, maxDue = 12 } = {}) {
  const cards = state?.cards ?? {};
  const items = verbItems(verbs, state);
  const due = items
    .filter((it) => cards[it.key] && isDue(cards[it.key], today))
    .sort((a, b) => (cards[a.key].faellig < cards[b.key].faellig ? -1 : cards[a.key].faellig > cards[b.key].faellig ? 1 : 0))
    .slice(0, maxDue);
  const fresh = [];
  const usedVerbs = new Set();
  for (const it of items) {
    if (fresh.length >= maxNew) break;
    if (cards[it.key] || usedVerbs.has(it.verb.id)) continue;
    usedVerbs.add(it.verb.id);
    fresh.push(it);
  }
  return [...due, ...fresh];
}

/**
 * Wortweiser Vergleich einer Verbform: gleiche Wortzahl; jedes Wort nach normalizeGreek gleich,
 * oder (höchstens ein Wort) ein Tippfehler im Stamm: Lösungswort mit mindestens 7 Zeichen,
 * gleiche letzte 3 Zeichen, Abstand genau 1. Gibt { ok, typo } zurück.
 */
function compareForm(input, solution) {
  const a = wordsOf(input).map(normalizeGreek);
  const b = wordsOf(solution).map(normalizeGreek);
  if (!a.length || a.length !== b.length || a.includes('') || b.includes('')) return { ok: false, typo: 0 };
  let typo = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i]) continue;
    const sol = [...b[i]];
    const inp = [...a[i]];
    const sameEnd = sol.length >= 3 && inp.length >= 3 && sol.slice(-3).join('') === inp.slice(-3).join('');
    if (sol.length < 7 || !sameEnd || levenshtein(a[i], b[i]) !== 1) return { ok: false, typo: 0 };
    typo += 1;
  }
  return { ok: typo <= 1, typo };
}

/** Vergleicht die ganze Eingabe mit der Lösung (keine Artikel-Behandlung). */
export function checkForm(input, solution) {
  const variants = splitVariants(solution);
  const inputs = splitVariants(input);
  let best = null;
  for (const sol of variants) {
    for (const inp of inputs) {
      const m = compareForm(inp, sol);
      if (!m.ok) continue;
      const exact = inp.toLowerCase().replace(/\s+/g, ' ') === sol.toLowerCase().replace(/\s+/g, ' ');
      if (!best || (exact && !best.exact) || (exact === best.exact && m.typo < best.dist)) {
        best = { exact, dist: m.typo, loesung: sol };
      }
    }
  }
  if (best) return { ok: true, exact: best.exact, loesung: best.loesung };
  return { ok: false, exact: false, loesung: variants[0] ?? '' };
}

/**
 * Ordnet einen diktierten Text den Formen zu: aufeinanderfolgende Wortgruppen werden den Formen
 * in Reihenfolge zugewiesen, so dass möglichst viele Formen stimmen. Formen können fehlen,
 * Wörter übrig bleiben. Übrige Wörter vor einer falschen Form werden als deren `gesagt` gezeigt.
 * Bei gleich vielen richtigen Formen gewinnt die Zuordnung, die keine gesagten Wörter verliert
 * (etwa wenn eine falsche Form gleich lautet wie die richtige Nachbarform).
 */
export function matchSpoken(text, forms) {
  const words = wordsOf(String(text ?? ''))
    .map((w) => w.replace(/[^\p{L}\p{M}]/gu, ''))
    .filter((w) => w && !PRONOUNS.has(normalizeGreek(w)));
  const F = forms.length;
  const W = words.length;
  const variantsOf = forms.map((f) => splitVariants(f));

  // matches[i][j]: possible { n, loesung, typo } for form i starting at word j (one per length).
  const matchesAt = (i, j) => {
    const found = new Map();
    for (const variant of variantsOf[i]) {
      const n = wordsOf(variant).length;
      if (j + n > W) continue;
      const m = compareForm(words.slice(j, j + n).join(' '), variant);
      const prev = found.get(n);
      if (m.ok && (!prev || m.typo < prev.typo)) found.set(n, { n, loesung: variant, typo: m.typo });
    }
    return [...found.values()].sort((a, b) => a.n - b.n);
  };

  // A "gap" is the stretch between two matched forms (or text start/end). Its state g has the
  // bits WORD (a said word was skipped) and FORM (a form was left unmatched). A gap with
  // skipped words but no unmatched form loses those words: nobody shows them as `gesagt`.
  // best[i][j][g]: { score, lost } for forms i.. and words j.. in gap state g: most correct
  // forms first, then fewest lost gaps. choice remembers the decision.
  const WORD = 1;
  const FORM = 2;
  const losesWords = (g) => (g & WORD) !== 0 && (g & FORM) === 0;
  const better = (a, b) => a.score > b.score || (a.score === b.score && a.lost < b.lost);
  const best = Array.from({ length: F + 1 }, () => Array.from({ length: W + 1 }, () => new Array(4)));
  const choice = Array.from({ length: F + 1 }, () => Array.from({ length: W + 1 }, () => new Array(4)));
  for (let j = 0; j <= W; j++) {
    for (let g = 0; g < 4; g++) {
      best[F][j][g] = { score: 0, lost: losesWords(j < W ? g | WORD : g) ? 1 : 0 };
    }
  }
  for (let i = F - 1; i >= 0; i--) {
    for (let j = W; j >= 0; j--) {
      const found = matchesAt(i, j);
      for (let g = 0; g < 4; g++) {
        // Order of preference on a full tie: skip the form, skip a word, match.
        let value = best[i + 1][j][g | FORM];
        let pick = { type: 'skipForm' };
        if (j < W && better(best[i][j + 1][g | WORD], value)) {
          value = best[i][j + 1][g | WORD];
          pick = { type: 'skipWord' };
        }
        for (const m of found) {
          const next = best[i + 1][j + m.n][0];
          const v = { score: next.score + 1, lost: next.lost + (losesWords(g) ? 1 : 0) };
          if (!better(value, v)) {
            value = v;
            pick = { type: 'match', m };
          }
        }
        best[i][j][g] = value;
        choice[i][j][g] = pick;
      }
    }
  }

  const results = variantsOf.map((v) => ({ ok: false, gesagt: '', loesung: v[0] ?? '' }));
  let i = 0;
  let j = 0;
  let g = 0;
  let lastMatched = -1;
  let pending = [];
  const flush = (untilForm) => {
    if (pending.length) {
      for (let k = lastMatched + 1; k < untilForm; k++) {
        if (!results[k].ok) { results[k].gesagt = pending.join(' '); break; }
      }
    }
    pending = [];
  };
  while (i < F) {
    const pick = choice[i][j][g];
    if (pick.type === 'match') {
      flush(i);
      results[i] = { ok: true, gesagt: words.slice(j, j + pick.m.n).join(' '), loesung: pick.m.loesung };
      j += pick.m.n;
      lastMatched = i;
      i++;
      g = 0;
    } else if (pick.type === 'skipWord') {
      pending.push(words[j]);
      j++;
      g |= WORD;
    } else {
      i++;
      g |= FORM;
    }
  }
  pending.push(...words.slice(j));
  flush(F);
  return results;
}

/** Alle richtig: gewusst; genau eine falsch: fast; sonst nicht. */
export function rateForms(results) {
  const wrong = results.filter((r) => !r.ok).length;
  if (wrong === 0) return 'gewusst';
  return wrong === 1 ? 'fast' : 'nicht';
}
