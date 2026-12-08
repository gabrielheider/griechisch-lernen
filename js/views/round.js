// A practice round: works through the steps, rates and saves after every step, ends with a summary.
// The last answered step can be taken back once ("rückgängig").
import { app, commit, navigate, onLeave } from '../main.js';
import { localDate, rate, rateFree } from '../scheduler.js';
import { touchDay, addNewToday } from '../store.js';
import { buildRound, buildFreeRound, nextNew, secondStep, MIN_GAP } from '../session.js';
import { renderStep } from './modes.js';
import { progress, renderSummary } from './roundparts.js';
import { el, button } from './dom.js';

let round = null;

// A replacement card is introduced right after the current step; its second step follows
// MIN_GAP places later, or at the end when the rest of the round is shorter.
function insertReplacement(r, card) {
  const at = r.index + 1;
  r.queue.splice(at, 0, { mode: 'flip', cardIds: [card.id], richtung: 'el-de', neu: true });
  r.queue.splice(Math.min(at + MIN_GAP, r.queue.length), 0, secondStep(card, app.cards, Math.random));
}

/**
 * params: none for the daily round; { filter: { stapel, thema? }, label } for a free round.
 * A free round has no new-card introductions, so it never changes tage.neuAnzahl, and it
 * moves only cards that are due (see rateFree).
 */
export function renderRound(container, params) {
  const today = localDate(new Date());
  const free = params?.filter ? params : null;
  const steps = free
    ? buildFreeRound(app.cards, app.state, free.filter, Math.random)
    : buildRound(app.cards, app.state, today, Math.random);
  if (steps.length === 0) {
    round = null;
    container.append(
      el('p', 'placeholder', free
        ? 'Hier gibt es keine Karten zum Üben.'
        : 'Heute ist nichts fällig und es gibt keine neuen Karten mehr.'),
      button('zurück', 'primary big', () => navigate(free ? 'decks' : 'home')),
    );
    return;
  }
  if (!commit(touchDay(app.state, today))) return; // another tab saved: home is shown
  round = {
    free,
    container,
    queue: steps,
    index: 0,
    cards: new Map(app.cards.map((card) => [card.id, card])),
    repeated: new Set(),
    seen: new Set(),
    counts: { gewusst: 0, fast: 0, nicht: 0, kenneSchon: 0 },
    learnedNew: 0,
    undo: null, // snapshot taken before the last answered step
  };
  const current = round;
  onLeave(() => {
    if (round === current) round = null;
  });
  showStep(round);
}

function freeLabel(r) {
  return el('p', 'round-label', `freie Runde: ${r.free.label}`);
}

function roundProgress(r) {
  const box = progress('Schritt', r.index, r.queue.length, r.undo ? () => undoLastStep(r) : null);
  if (r.free) box.prepend(freeLabel(r));
  return box;
}

function showStep(r) {
  if (round !== r) return; // the user has left this round
  r.container.replaceChildren();
  window.scrollTo(0, 0);
  if (r.index >= r.queue.length) {
    showSummary(r);
    return;
  }
  const step = r.queue[r.index];
  if (step.cardIds.some((id) => !r.cards.has(id))) {
    // A card that is no longer in the decks (removed by an update): skip the step.
    r.index += 1;
    showStep(r);
    return;
  }
  const stepBox = el('div', 'step-box');
  r.container.append(roundProgress(r), stepBox);
  let handled = false;
  renderStep(stepBox, step, { cards: r.cards, allCards: app.cards }, (results) => {
    if (handled) return;
    handled = true;
    finishStep(r, step, results);
  });
}

// Everything finishStep changes, so that undoLastStep can put it back.
function snapshot(r, results) {
  const { cards, tage } = app.state;
  return {
    index: r.index,
    queue: [...r.queue],
    cards: Object.fromEntries(results.map(({ cardId }) => [cardId, cards[cardId]])),
    neuDatum: tage.neuDatum,
    neuAnzahl: tage.neuAnzahl,
    counts: { ...r.counts },
    repeated: new Set(r.repeated),
    seen: new Set(r.seen),
    learnedNew: r.learnedNew,
  };
}

function finishStep(r, step, results) {
  if (round !== r) return;
  r.undo = snapshot(r, results);
  const today = localDate(new Date());
  let state = app.state;
  if (step.mode === 'flip' && step.neu && results.length === 0) {
    state = addNewToday(state, today);
    r.learnedNew += 1;
  }
  const rateCard = r.free ? rateFree : rate;
  for (const { cardId, rating } of results) {
    state = { ...state, cards: { ...state.cards, [cardId]: rateCard(state.cards[cardId], rating, today) } };
    r.counts[rating] += 1;
    r.seen.add(cardId);
    if (rating === 'nicht' && !r.repeated.has(cardId)) {
      r.repeated.add(cardId);
      r.queue.push({ mode: 'flip', cardIds: [cardId], richtung: step.richtung ?? 'el-de', neu: false });
    }
    if (rating === 'kenneSchon') {
      const later = r.queue.slice(r.index + 1).filter((s) => !(s.cardIds.length === 1 && s.cardIds[0] === cardId));
      r.queue = [...r.queue.slice(0, r.index + 1), ...later];
      const inRound = new Set(r.queue.flatMap((s) => s.cardIds));
      const replacement = nextNew(app.cards, state, inRound);
      if (replacement) insertReplacement(r, replacement);
    }
  }
  if (!commit(state)) return; // another tab saved: home is shown
  r.index += 1;
  showStep(r);
}

// Restores the learning state and the round to the moment before the last answered step.
function undoLastStep(r) {
  const snap = r.undo;
  if (!snap) return;
  const cards = { ...app.state.cards };
  for (const [cardId, entry] of Object.entries(snap.cards)) {
    if (entry === undefined) delete cards[cardId];
    else cards[cardId] = entry;
  }
  const tage = { ...app.state.tage, neuDatum: snap.neuDatum, neuAnzahl: snap.neuAnzahl };
  if (!commit({ ...app.state, cards, tage })) return; // another tab saved: home is shown
  round = r; // the summary may already have closed the round
  Object.assign(r, {
    index: snap.index,
    queue: snap.queue,
    counts: snap.counts,
    repeated: snap.repeated,
    seen: snap.seen,
    learnedNew: snap.learnedNew,
    undo: null,
  });
  showStep(r);
}

function showSummary(r) {
  const { container, counts } = r;
  if (r.free) container.append(freeLabel(r));
  const rows = [
    ['Karten geübt', r.seen.size],
    ['neu gelernt', r.learnedNew],
    ['gewusst', counts.gewusst],
    ['fast', counts.fast],
    ['nicht gewusst', counts.nicht],
  ];
  if (counts.kenneSchon > 0) rows.push(['kannte ich schon', counts.kenneSchon]);
  renderSummary(container, {
    onUndo: r.undo ? () => undoLastStep(r) : null,
    rows,
    note: r.free ? 'Freies Üben verschiebt nur fällige Karten.' : '',
    actions: [
      button('noch eine Runde', 'secondary big', () => navigate('round', r.free ?? undefined)),
      button('fertig', 'primary big', () => navigate(r.free ? 'decks' : 'home')),
    ],
  });
  round = null;
}
