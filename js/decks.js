// Stapelformat: Prüfung, Laden und Zusammenfassen. Rein, ohne DOM und ohne Node-APIs.

export const DECK_TYPES = ['wort', 'hain', 'satz'];
export const LEVELS = ['A1', 'A2', 'B1', 'B2'];
export const KINDS = ['nomen', 'verb', 'adjektiv', 'adverb', 'wendung', 'satz', 'sonst'];
const REQUIRED_CARD_FIELDS = ['id', 'el', 'de', 'stufe', 'thema', 'art'];
const ARTICLES = ['ο', 'η', 'το', 'οι', 'τα', 'ένας', 'μια', 'μία', 'ένα'];
const GREEK_LETTER = /[\u0370-\u03FF\u1F00-\u1FFF]/;

function isFilled(value) {
  return typeof value === 'string' && value.trim() !== '';
}

function startsWithArticle(el) {
  const first = el.trim().split(/\s+/)[0].toLowerCase();
  return ARTICLES.includes(first);
}

function validateCard(card, index, seenIds) {
  if (card === null || typeof card !== 'object' || Array.isArray(card)) {
    return [`Karte Nr. ${index + 1}: ist kein Objekt.`];
  }
  const label = isFilled(card.id) ? card.id : `Karte Nr. ${index + 1}`;
  const errors = [];
  for (const field of REQUIRED_CARD_FIELDS) {
    if (!isFilled(card[field])) errors.push(`${label}: Pflichtfeld "${field}" fehlt oder ist leer.`);
  }
  if (isFilled(card.id)) {
    if (seenIds.has(card.id)) errors.push(`${label}: Id kommt im Stapel mehrfach vor.`);
    seenIds.add(card.id);
  }
  if (isFilled(card.stufe) && !LEVELS.includes(card.stufe)) {
    errors.push(`${label}: unbekannte stufe "${card.stufe}".`);
  }
  if (isFilled(card.art) && !KINDS.includes(card.art)) {
    errors.push(`${label}: unbekannte art "${card.art}".`);
  }
  if (isFilled(card.el)) {
    if (!GREEK_LETTER.test(card.el)) {
      errors.push(`${label}: "el" enthält keinen griechischen Buchstaben.`);
    } else if (card.art === 'nomen' && !startsWithArticle(card.el)) {
      errors.push(`${label}: Nomen in "el" muss mit einem Artikel beginnen.`);
    }
  }
  return errors;
}

/** Prüft einen Stapel. Gibt deutsche Fehlertexte zurück; leer heißt gültig. */
export function validateDeck(deck) {
  if (deck === null || typeof deck !== 'object' || Array.isArray(deck)) {
    return ['Stapel ist kein Objekt.'];
  }
  const errors = [];
  for (const field of ['id', 'name']) {
    if (!isFilled(deck[field])) errors.push(`Stapel: Pflichtfeld "${field}" fehlt oder ist leer.`);
  }
  if (!DECK_TYPES.includes(deck.typ)) errors.push(`Stapel: unbekannter typ "${deck.typ}".`);
  if (!Array.isArray(deck.karten)) {
    errors.push('Stapel: "karten" fehlt oder ist keine Liste.');
    return errors;
  }
  const seenIds = new Set();
  deck.karten.forEach((card, index) => {
    errors.push(...validateCard(card, index, seenIds));
    if (deck.typ === 'satz' && card && card.art !== 'satz') {
      errors.push(`${card.id ?? `Karte Nr. ${index + 1}`}: In einem Satz-Stapel muss art "satz" sein.`);
    }
  });
  return errors;
}

function reasonOf(error) {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Lädt index.json und alle darin genannten Stapel. `fetchJson` bekommt Pfade
 * relativ zu app/ (z. B. "daten/index.json"). Kaputte Dateien landen in `fehler`.
 */
export async function loadDecks(fetchJson) {
  const decks = [];
  const fehler = [];
  const owner = new Map(); // card id -> id of the deck that first has it
  let files;
  try {
    const index = await fetchJson('daten/index.json');
    if (!index || !Array.isArray(index.stapel)) throw new Error('"stapel" fehlt oder ist keine Liste.');
    files = index.stapel;
  } catch (error) {
    return { decks, fehler: [{ datei: 'index.json', grund: reasonOf(error) }] };
  }
  for (const datei of files) {
    try {
      const deck = await fetchJson(`daten/${datei}`);
      const problems = validateDeck(deck);
      const clashes = problems.length > 0 ? [] : deck.karten.filter((card) => owner.has(card.id));
      if (problems.length > 0) {
        fehler.push({ datei, grund: problems.join(' ') });
      } else if (clashes.length > 0) {
        fehler.push({
          datei,
          grund: clashes.map((card) => `${card.id}: Id kommt schon in Stapel ${owner.get(card.id)} vor und nochmals in Stapel ${deck.id}.`).join(' '),
        });
      } else {
        for (const card of deck.karten) owner.set(card.id, deck.id);
        decks.push(deck);
      }
    } catch (error) {
      fehler.push({ datei, grund: reasonOf(error) });
    }
  }
  return { decks, fehler };
}

/** Alle Karten aller Stapel, jede ergänzt um `typ` und `stapel` (Stapel-Id). */
export function allCards(decks) {
  return decks.flatMap((deck) =>
    deck.karten.map((card) => ({ ...card, typ: deck.typ, stapel: deck.id })),
  );
}
