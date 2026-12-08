// Leitner-box scheduler. Pure: no DOM, no Node APIs, never mutates inputs.

export const INTERVALS = [0, 1, 3, 7, 21, 60];
export const DEMOTE_BY = 2;
const MAX_FACH = INTERVALS.length - 1;

const pad = (n) => String(n).padStart(2, '0');

export function localDate(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function addDays(date, n) {
  const [y, m, d] = date.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

export function rate(card, rating, today) {
  const prev = card ?? { fach: 0, faellig: today, gesehen: 0, falsch: 0 };
  let fach = prev.fach;
  let falsch = prev.falsch;
  if (rating === 'gewusst') fach = Math.min(fach + 1, MAX_FACH);
  else if (rating === 'nicht') { fach = Math.max(0, fach - DEMOTE_BY); falsch += 1; }
  else if (rating === 'kenneSchon') fach = 4;
  else if (rating !== 'fast') throw new Error(`Unbekannte Bewertung: ${rating}`);
  return {
    fach,
    faellig: addDays(today, INTERVALS[fach]),
    gesehen: prev.gesehen + 1,
    falsch,
  };
}

export function isDue(card, today) {
  return card.faellig <= today;
}

/**
 * Rating in a free round: a card moves only when it is due today or has no state yet.
 * A card that is not due keeps box and date on "gewusst" and "fast" (only gesehen counts);
 * "nicht" demotes it as usual.
 */
export function rateFree(card, rating, today) {
  const rated = rate(card, rating, today); // also rejects unknown ratings
  if (!card || isDue(card, today) || rating === 'nicht') return rated;
  return { ...card, gesehen: rated.gesehen };
}
