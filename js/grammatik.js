// Die Liste der Grammatikübungen (Beschreibungen) und das gemeinsame Laden. Rein, ohne DOM.
// Eine Beschreibung legt fest, was eine Übung von den anderen unterscheidet; die Ansicht und die
// Rundenfunktionen sind für alle gleich.
import { validateCases, validateExercise, choiceKind, loadSentences, caseRoundCounts } from './faelle.js';

/**
 * art: 'luecke' (Artikel und Nomen, zwei Spalten) oder 'wahl' (Optionen aus der Datei).
 * spalten: Spaltentitel der Aufgabe; zwei Titel heißen zwei Spalten (Artikel und Rest der Optionen).
 * fallname: ob nach dem Prüfen der griechische Fallname erscheint.
 * loadErrorText: Anfang der Meldung, wenn die Datei nicht geladen werden konnte.
 */
const wahl = (key, name, idForm, spalte) => ({
  key,
  name,
  datei: `g-${key}.json`,
  title: name,
  art: 'wahl',
  spalten: [spalte],
  fallname: false,
  view: `g-${key}`,
  roundView: `g-${key}-round`,
  loadErrorText: `Die Übung „${name}“ konnte nicht geladen werden`,
  validate: (data) => validateExercise(data, choiceKind(new RegExp(`^${idForm.slice(0, 2)}-\\d{4}$`), idForm), name),
});

/** Zu welchem Niveau eine Übung gehört (nur Anzeige; sichtbar sind die Übungen auf jeder Stufe). */
export const NIVEAU = { faelle: 'A1–A2', adjektiv: 'A1–A2', aspekt: 'A2–B1', pronomen: 'A2', praep: 'A1' };

export const EXERCISES = [
  {
    key: 'faelle',
    name: 'Fälle',
    datei: 'faelle.json',
    title: 'Fälle',
    art: 'luecke',
    spalten: ['Artikel', 'Nomen'],
    fallname: true,
    view: 'faelle',
    roundView: 'faelleround',
    loadErrorText: 'Die Fälle konnten nicht geladen werden',
    validate: validateCases,
  },
  {
    // Artikel und Adjektiv zusammen: zwei Spalten wie bei den Fällen, die Optionen sind je zwei Wörter.
    ...wahl('adjektiv', 'Artikel und Adjektiv', 'aj-0001', 'Artikel'),
    spalten: ['Artikel', 'Adjektiv'],
    fallname: true,
  },
  wahl('aspekt', 'Aspekt: einmal oder immer wieder', 'as-0001', 'Verbform'),
  wahl('pronomen', 'Schwache Pronomen', 'pn-0001', 'Pronomen'),
  wahl('praep', 'Präpositionen', 'pp-0001', 'Präposition'),
];

/** Die leere Ablage der Übungen: für jede Übung keine Sätze und keine Fehler. */
export const emptyExercises = () => Object.fromEntries(EXERCISES.map((ex) => [ex.key, { saetze: [], fehler: [] }]));

/** Lädt alle Übungen parallel. Wirft nie; eine fehlende oder ungültige Datei trifft nur ihre Übung. */
export async function loadExercises(fetchJson) {
  const results = await Promise.all(EXERCISES.map((ex) => loadSentences(fetchJson, ex.datei, ex.validate)));
  return Object.fromEntries(EXERCISES.map((ex, i) => [ex.key, results[i]]));
}

/** Zahl der fälligen Aufgaben über alle Übungen (mit Stufenfilter). */
export function grammarDue(exercises, state, today) {
  return EXERCISES.reduce((sum, ex) => sum + caseRoundCounts(exercises[ex.key]?.saetze ?? [], state, today).due, 0);
}
