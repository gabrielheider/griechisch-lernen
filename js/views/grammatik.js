// Grammatik: die Übersicht aller Übungen mit der Zahl der Aufgaben in der nächsten Runde.
import { app, navigate } from '../main.js';
import { localDate } from '../scheduler.js';
import { caseItems, caseRoundCounts } from '../faelle.js';
import { EXERCISES, NIVEAU } from '../grammatik.js';
import { deckProgress, progressText, progressBar } from './home.js';
import { el, button } from './dom.js';

export function renderGrammar(container) {
  const today = localDate(new Date());
  container.append(el('h1', null, 'Grammatik'));
  const list = el('div', 'grammar-list');
  for (const ex of EXERCISES) {
    const data = app.uebungen[ex.key] ?? { saetze: [], fehler: [] };
    let note;
    if (data.fehler.length > 0) {
      note = 'Nicht geladen.';
    } else if (caseItems(data.saetze, app.state).length === 0) {
      note = 'Keine Sätze für diese Stufe.';
    } else {
      const { next } = caseRoundCounts(data.saetze, app.state, today);
      note = next === 0 ? 'Für heute ist alles erledigt.' : `Nächste Runde: ${next} ${next === 1 ? 'Aufgabe' : 'Aufgaben'}`;
    }
    const row = button(ex.title, 'verb-link grammar-row', () => navigate(ex.view));
    row.append(el('span', 'verb-link-sub', `${NIVEAU[ex.key]} · ${note}`));
    // Fortschritt wie bei den Stapeln: jeder Satz der eingestellten Stufe zählt als eine Karte.
    const items = caseItems(data.saetze, app.state);
    if (data.fehler.length === 0 && items.length > 0) {
      const progress = deckProgress({ karten: items.map((it) => ({ id: it.key })) }, app.state);
      row.append(el('span', 'verb-link-sub', progressText(progress)), progressBar(ex.title, progress));
    }
    list.append(row);
  }
  const actions = el('div', 'actions');
  actions.append(button('zurück zu den Verben', 'secondary big', () => navigate('verbs')));
  container.append(list, actions);
}
