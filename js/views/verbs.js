// Verb drill: overview and a round in one of three ways (Sprechen, Schreiben, Aufdecken).
// The printable list lives in verblist.js. Verb data is only ever written with textContent.
import { app, commit, navigate, onLeave } from '../main.js';
import { localDate, rate, isDue } from '../scheduler.js';
import { touchDay } from '../store.js';
import { verbItems, buildVerbRound, checkForm, matchSpoken, rateForms } from '../verbs.js';
import { markDifferences } from '../normalize.js';
import { greekText, withSpeaker, RATING_BUTTONS, TURN_GUARD_MS } from './modes.js';
import { stat, progress, renderSummary } from './roundparts.js';
import { el, button, ignoreEarlyTaps } from './dom.js';

const MODES = [
  { key: 'sprechen', label: 'Sprechen' },
  { key: 'schreiben', label: 'Schreiben' },
  { key: 'aufdecken', label: 'Aufdecken' },
];
const RATING_LABELS = { gewusst: 'gewusst', fast: 'fast', nicht: 'nicht gewusst' };
const TYPED_FEEDBACK_MS = 1100;
const SPEAK_HINT = 'Tippe auf das Mikrofon der griechischen Tastatur und sag alle Formen nacheinander';
const MIC_BROKEN_TEXT = 'Die Spracherkennung des Browsers geht hier nicht. Nimm das Mikrofon der Tastatur.';
const NOTHING_HEARD_TEXT = 'Nichts gehört. Versuch es noch einmal.';

let vround = null;
let micBroken = false; // set once the browser's speech recognition failed; lasts for the session
// One recogniser for the whole visit: iOS stops delivering results once a second one is made.
let recognizer = null;
let recognition = null; // the recogniser while a session belongs to the task on screen
let recSession = 0; // counts sessions; handlers of an older session do nothing
let recRunning = false; // between start() and the browser's end event
let writeTimer = null; // pending move to the next person in Schreiben

const splitVariants = (text) => text.split(' / ').map((v) => v.trim()).filter(Boolean);
const sameText = (a, b) => a.trim().toLowerCase().replace(/\s+/g, ' ') === b.trim().toLowerCase().replace(/\s+/g, ' ');

function greek(tag, className, text) {
  const node = el(tag, className, text);
  node.lang = 'el';
  return node;
}

export function verbLoadError() {
  const [first] = app.verbFehler;
  return first ? `Die Verben konnten nicht geladen werden: ${first.grund}` : '';
}

/**
 * Sizes for the start pages: `next` tasks in the next round (of them `fresh` new ones) and
 * `due`, all verb/tense combinations due today (a round takes only part of them).
 */
export function verbRoundCounts(today) {
  const { cards } = app.state;
  const next = buildVerbRound(app.verbs, app.state, today, {});
  const due = verbItems(app.verbs, app.state).filter((it) => cards[it.key] && isDue(cards[it.key], today)).length;
  const fresh = next.filter((it) => !cards[it.key]).length;
  // The round leaves some due combinations for later: the total is worth showing.
  const moreDue = due > next.length - fresh;
  return { next: next.length, fresh, due, moreDue };
}

function modeChooser() {
  const box = el('section', 'setting');
  box.append(el('h2', null, 'Weg'));
  const row = el('div', 'verb-modes');
  const buttons = MODES.map(({ key, label }) => {
    const b = button(label, 'level', () => {
      commit({ ...app.state, settings: { ...app.state.settings, verbModus: key } });
      update();
    });
    b.dataset.mode = key;
    row.append(b);
    return b;
  });
  const update = () => {
    for (const b of buttons) {
      const active = b.dataset.mode === app.state.settings.verbModus;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', String(active));
    }
  };
  update();
  box.append(row);
  return box;
}

/** Start page of the verb drill. */
export function renderVerbs(container) {
  container.append(el('h1', null, 'Verben'));
  const error = verbLoadError();
  if (error) {
    container.append(el('p', 'error-line', error));
    return;
  }
  const today = localDate(new Date());
  const items = verbItems(app.verbs, app.state);
  const { next, fresh, due, moreDue } = verbRoundCounts(today);
  const stats = el('div', 'stats verb-stats');
  stats.append(stat(next - fresh, 'fällig'), stat(fresh, 'neu'));
  container.append(el('p', 'verb-next', `Nächste Runde: ${next} Aufgaben`), stats);
  if (moreDue) container.append(el('p', 'muted verb-due-total', `${due} fällig insgesamt`));
  container.append(modeChooser());

  const actions = el('div', 'actions');
  const start = button('Runde starten', 'primary big', () => navigate('verbround'));
  if (items.length === 0) {
    start.disabled = true;
    actions.append(el('p', 'muted center', 'Keine Zeit ausgewählt oder keine Verben für diese Stufe.'));
  } else if (next === 0) {
    start.disabled = true;
    actions.append(el('p', 'muted center', 'Für heute ist alles erledigt.'));
  }
  actions.append(start, button('alle Tabellen als Liste', 'secondary big', () => navigate('verblist')));
  container.append(actions);
}

// ---------------------------------------------------------------------------------------
// Round

function stopRecognition() {
  if (!recognition) return;
  const rec = recognition;
  recognition = null;
  recSession += 1;
  logMic('weg-stopp');
  try {
    rec.stop(); // stop, not abort: iOS copes badly with abort
  } catch {
    // already stopped
  }
}

export function renderVerbRound(container) {
  stopRecognition();
  const today = localDate(new Date());
  const tasks = verbLoadError() ? [] : buildVerbRound(app.verbs, app.state, today, {});
  if (tasks.length === 0) {
    vround = null;
    container.append(
      el('p', 'placeholder', 'Heute ist kein Verb fällig und es gibt keine neuen mehr.'),
      button('zurück', 'primary big', () => navigate('verbs')),
    );
    return;
  }
  if (!commit(touchDay(app.state, today))) return; // another tab saved: home is shown
  vround = {
    container,
    tasks,
    index: 0,
    counts: { gewusst: 0, fast: 0, nicht: 0 },
    undo: null, // snapshot taken before the last rated task
  };
  const current = vround;
  // Leaving the round (any navigation) stops the microphone and a pending Schreiben timer.
  onLeave(() => {
    stopRecognition();
    clearTimeout(writeTimer);
    writeTimer = null;
    if (vround === current) vround = null;
  });
  showTask(vround);
}

const undoOf = (r) => (r.undo ? () => undoLastTask(r) : null);

function showTask(r) {
  if (vround !== r) return; // the user has left this round
  stopRecognition();
  r.container.replaceChildren();
  window.scrollTo(0, 0);
  if (r.index >= r.tasks.length) {
    showSummary(r);
    return;
  }
  const item = r.tasks[r.index];
  const mode = app.state.settings.verbModus;
  const box = el('div', 'step verb-task');
  r.container.append(progress('Aufgabe', r.index, r.tasks.length, undoOf(r)), box);
  const done = (rating) => finishTask(r, item, rating);
  if (mode === 'sprechen') renderSpeak(box, item, done);
  else if (mode === 'schreiben') renderWrite(box, item, done, () => vround === r && box.isConnected);
  else renderReveal(box, item, done);
}

function finishTask(r, item, rating) {
  if (vround !== r) return;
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
  vround = r; // the summary may already have closed the round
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
      ['fast', counts.fast],
      ['nicht gewusst', counts.nicht],
    ],
    actions: [
      button('noch eine Runde', 'secondary big', () => navigate('verbround')),
      button('fertig', 'primary big', () => navigate('verbs')),
    ],
  });
  vround = null;
}

// ---------------------------------------------------------------------------------------
// Task parts shared by the three ways

// Verb (Greek large, German below) and the tense name.
function taskHead(item, sticky) {
  const head = el('div', `verb-head${sticky ? ' sticky' : ''}`);
  head.append(
    greekText('p', 'verb-el', item.verb.el),
    el('p', 'verb-de', item.verb.de),
    el('p', 'verb-tense', item.tense.name),
  );
  return head;
}

function personsLine(tense) {
  return el('p', 'verb-persons', tense.persons.join(' · '));
}

function hintLine(verb) {
  return verb.hinweis ? el('p', 'hint verb-hint', verb.hinweis) : null;
}

// Table of all forms of the tense, one row per person, each with a speaker button.
function formsTable(item) {
  const list = el('ul', 'verb-forms');
  item.tense.persons.forEach((person, i) => {
    const row = el('li', 'verb-row');
    row.append(el('span', 'verb-person', person), greekText('span', 'verb-form', item.verb.formen[item.tense.key][i]));
    list.append(row);
  });
  return list;
}

// Correct form with the characters highlighted that differ from what was said or typed.
function markedSolution(said, solution) {
  const node = greek('span', 'verb-form');
  if (!said) {
    node.textContent = solution;
  } else {
    for (const part of markDifferences(said, solution)) {
      node.append(part.diff ? el('mark', null, part.text) : document.createTextNode(part.text));
    }
  }
  return withSpeaker(node, solution);
}

// Per person: right or wrong, the correct form, and what was said or typed when it differs.
function resultTable(item, results, saidLabel) {
  const forms = item.verb.formen[item.tense.key];
  const list = el('ul', 'verb-forms results');
  item.tense.persons.forEach((person, i) => {
    const res = results[i];
    const row = el('li', `verb-row ${res.ok ? 'good' : 'bad'}`);
    const top = el('div', 'verb-row-head');
    top.append(el('span', 'verb-person', person), el('span', 'verb-verdict', res.ok ? '✓ richtig' : '✗ falsch'));
    const solution = el('p', 'verb-solution');
    solution.append(markedSolution(res.gesagt, res.loesung));
    const others = splitVariants(forms[i]).filter((v) => v !== res.loesung);
    if (others.length) {
      const also = el('span', 'verb-also', ' auch: ');
      also.append(greek('span', null, others.join(', ')));
      solution.append(also);
    }
    row.append(top, solution);
    if (!sameText(res.gesagt, res.loesung)) {
      const said = el('p', 'verb-said', `${saidLabel}: `);
      said.append(res.gesagt ? greek('span', 'verb-said-text', res.gesagt) : el('span', 'muted', 'nichts'));
      row.append(said);
    }
    list.append(row);
  });
  return list;
}

// Shown after Sprechen and Schreiben: results, rating, hint, "weiter".
function showResults(body, answers, item, results, saidLabel, done) {
  const rating = rateForms(results);
  const wrong = results.filter((r) => !r.ok).length;
  const box = el('div', `feedback ${rating === 'gewusst' ? 'good' : 'bad'}`);
  box.setAttribute('role', 'status');
  box.append(el('p', 'feedback-title', wrong === 0
    ? 'alles richtig'
    : `${wrong} von ${results.length} falsch: ${RATING_LABELS[rating]}`));
  body.append(box, resultTable(item, results, saidLabel));
  const hint = hintLine(item.verb);
  if (hint) body.append(hint);
  answers.replaceChildren(button('weiter', 'primary', () => done(rating)));
}

function taskShell(container, item, sticky) {
  const body = el('div', 'step-body');
  const answers = el('div', 'step-answers');
  body.append(taskHead(item, sticky));
  container.append(body, answers);
  return { body, answers };
}

// ---------------------------------------------------------------------------------------
// Aufdecken

function renderReveal(container, item, done) {
  const { body, answers } = taskShell(container, item, false);
  const persons = personsLine(item.tense);
  body.append(persons);
  const reveal = () => {
    persons.remove();
    body.append(formsTable(item));
    const hint = hintLine(item.verb);
    if (hint) body.append(hint);
    const row = el('div', 'rating-row');
    // The ratings take the place of "aufdecken": the second tap of a double tap is ignored.
    for (const { rating, label, className } of RATING_BUTTONS) {
      row.append(button(label, className, ignoreEarlyTaps(() => done(rating), TURN_GUARD_MS)));
    }
    answers.replaceChildren(row);
  };
  answers.append(button('aufdecken', 'primary', reveal));
}

// ---------------------------------------------------------------------------------------
// Schreiben: one person after the other in one input that stays in place.

function setInputAttributes(input) {
  input.type = 'text';
  input.lang = 'el';
  for (const [name, value] of Object.entries({
    autocapitalize: 'off', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', inputmode: 'text',
  })) input.setAttribute(name, value);
}

// isActive() is false once the learner has left the round; a pending timer then does nothing.
function renderWrite(container, item, done, isActive) {
  const { body, answers } = taskShell(container, item, true);
  const forms = item.verb.formen[item.tense.key];
  const persons = item.tense.persons;
  const results = [];
  let index = 0;
  let showing = false; // feedback for the last form is on screen

  // No autofocus: the keyboard would push verb and tense out of view.
  const form = el('form', 'type-form verb-write');
  form.noValidate = true;
  const label = el('label', 'type-label verb-write-person');
  const input = el('input', 'type-input');
  input.id = 'verb-input';
  label.htmlFor = input.id;
  setInputAttributes(input);
  const submit = el('button', 'primary');
  submit.type = 'submit';
  const feedback = el('div', 'verb-write-feedback');
  feedback.setAttribute('role', 'status');
  const doneList = el('ul', 'verb-forms verb-done');
  form.append(label, input, submit);
  body.append(form, feedback, doneList);

  const prepare = () => {
    label.textContent = persons[index];
    input.value = '';
    input.setAttribute('enterkeyhint', index === persons.length - 1 ? 'done' : 'next');
    submit.textContent = 'prüfen';
    submit.disabled = true;
    feedback.replaceChildren();
  };

  const doneRow = (i) => {
    const res = results[i];
    const row = el('li', `verb-row ${res.ok ? 'good' : 'bad'}`);
    row.append(el('span', 'verb-person', persons[i]), greek('span', 'verb-form', res.loesung),
      el('span', 'verb-verdict', res.ok ? '✓' : '✗'));
    return row;
  };

  const advance = () => {
    clearTimeout(writeTimer);
    writeTimer = null;
    if (!showing || !isActive()) return;
    showing = false;
    doneList.append(doneRow(index));
    index += 1;
    if (index < persons.length) {
      prepare();
      return;
    }
    input.blur();
    form.remove();
    feedback.remove();
    doneList.remove();
    showResults(body, answers, item, results, 'getippt', done);
  };

  const check = () => {
    const value = input.value;
    if (value.trim() === '') return;
    const res = checkForm(value, forms[index]);
    results.push({ ok: res.ok, gesagt: value.trim(), loesung: res.loesung });
    showing = true;
    const line = el('p', `verb-write-line ${res.ok ? 'good' : 'bad'}`, res.ok ? 'richtig: ' : 'falsch, richtig ist: ');
    line.append(markedSolution(res.ok ? '' : value, res.loesung));
    feedback.replaceChildren(line);
    submit.textContent = 'weiter';
    submit.disabled = false;
    writeTimer = setTimeout(advance, TYPED_FEEDBACK_MS);
  };

  input.addEventListener('input', () => {
    if (!showing) submit.disabled = input.value.trim() === '';
  });
  // Typing the next form while the feedback is still shown moves on at once; the
  // new character then lands in the cleared field. Deleting or other edits do not move on.
  input.addEventListener('beforeinput', (event) => {
    if (showing && String(event.inputType).startsWith('insert')) advance();
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (showing) advance();
    else check();
  });

  prepare();
}

// ---------------------------------------------------------------------------------------
// Sprechen: dictation into one text field; optionally the browser's speech recognition.

function recognitionClass() {
  if (micBroken || !window.isSecureContext) return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

const MIC_LABEL = 'mit dem Mikrofon aufnehmen';

// TEMPORARY diagnostics: what the browser reports during each recording, shown under the button.
const micLog = [];
let micLogT0 = 0;
let micLogView = null;
function logMic(text) {
  if (!micLogT0) micLogT0 = Date.now();
  micLog.push(`${((Date.now() - micLogT0) / 1000).toFixed(1)} ${text}`);
  if (micLog.length > 40) micLog.shift();
  if (micLogView) micLogView.textContent = micLog.join(' · ');
}

// TEMPORARY test variants: A reuses one recogniser, B makes a new one per tap, C is B while
// the microphone is held open by getUserMedia for the whole visit.
const MIC_VARIANT_KEY = 'griechisch.micVariante';
let micStream = null;
function micVariant() {
  try {
    return localStorage.getItem(MIC_VARIANT_KEY) || 'B';
  } catch {
    return 'B';
  }
}
let recCount = 0;
function makeRecognizer(Rec) {
  const rec = new Rec();
  recCount += 1;
  const id = recCount;
  logMic(`neu#${id}`);
  rec.addEventListener('end', () => {
    if (rec === recognizer) recRunning = false;
  });
  for (const type of ['start', 'audiostart', 'soundstart', 'speechstart', 'speechend', 'soundend', 'audioend', 'end', 'nomatch']) {
    rec.addEventListener(type, () => logMic(type));
  }
  rec.addEventListener('result', (e) => logMic(`result${e.results?.[e.results.length - 1]?.isFinal ? '!' : ''}`));
  rec.addEventListener('error', (e) => logMic(`error:${e.error}`));
  return rec;
}

function getRecognizer(Rec) {
  if (micVariant() === 'A') {
    if (!recognizer) recognizer = makeRecognizer(Rec);
    return recognizer;
  }
  recognizer = makeRecognizer(Rec);
  recRunning = false; // a fresh recogniser has nothing winding down
  return recognizer;
}

function micVariantBar() {
  const bar = el('div', 'verb-mic-variants');
  const render = () => {
    bar.replaceChildren(el('span', 'muted', 'Test-Variante: '));
    for (const v of ['A', 'B', 'C']) {
      const chosen = micVariant() === v;
      const b = button(chosen ? `[${v}]` : v, 'secondary', async () => {
        try {
          localStorage.setItem(MIC_VARIANT_KEY, v);
        } catch {
          // private mode
        }
        logMic(`Variante ${v}`);
        if (v === 'C' && !micStream) {
          try {
            micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
            logMic('mikro offen');
          } catch (e) {
            logMic(`mikro-fehler:${e?.name}`);
          }
        }
        if (v !== 'C' && micStream) {
          for (const t of micStream.getTracks()) t.stop();
          micStream = null;
          logMic('mikro zu');
        }
        render();
      });
      bar.append(b);
    }
  };
  render();
  return bar;
}

// One tap records one stretch of speech (continuous mode is unreliable on iOS) and appends
// it to the field. Interim results are shown at once, because iOS often marks nothing final.
function micButton(notice, getText, setText) {
  const Rec = recognitionClass();
  if (!Rec) return null;
  const b = button(MIC_LABEL, 'secondary verb-mic', () => (recognition ? stopListening() : startListening()));
  b.setAttribute('aria-pressed', 'false');
  const setListening = (on) => {
    b.textContent = on ? 'Aufnahme beenden' : MIC_LABEL;
    b.setAttribute('aria-pressed', String(on));
  };
  const showNotice = (text) => {
    notice.textContent = text;
    notice.hidden = false;
  };
  const fail = () => {
    micBroken = true;
    recognition = null;
    recSession += 1;
    b.remove();
    showNotice(MIC_BROKEN_TEXT);
  };
  const finish = (my, heard) => {
    if (my !== recSession) return;
    recognition = null;
    recSession += 1;
    if (!b.isConnected) return;
    setListening(false);
    if (!heard) showNotice(NOTHING_HEARD_TEXT);
  };
  let heard = false;
  function stopListening() {
    const rec = recognition;
    const my = recSession;
    logMic('STOPP');
    try {
      rec?.stop();
    } catch {
      // already ended
    }
    // iOS sometimes never sends the end event: free the button anyway.
    setTimeout(() => {
      if (my !== recSession) return;
      logMic('erzwungen');
      try {
        rec?.abort();
      } catch {
        // already ended
      }
      recRunning = false;
      finish(my, heard);
    }, 1500);
  }
  function startListening() {
    let rec;
    try {
      rec = getRecognizer(Rec);
    } catch {
      fail();
      return;
    }
    recSession += 1;
    const my = recSession;
    const base = getText().trim();
    heard = false;
    recognition = rec;
    notice.hidden = true;
    setListening(true);
    const begin = () => {
      if (my !== recSession) return;
      // Handlers are set only now, so a winding-down session cannot end this one.
      rec.onresult = (event) => {
        if (my !== recSession) return;
        let said = '';
        for (let i = 0; i < event.results.length; i++) said += ` ${event.results[i][0].transcript}`;
        said = said.trim();
        if (!said) return;
        heard = true;
        setText(base ? `${base} ${said}` : said);
      };
      rec.onerror = (event) => {
        if (my !== recSession) return;
        const error = event?.error;
        // Nothing heard or stopped: the recognition itself works; the end event follows.
        if (error === 'no-speech' || error === 'aborted') return;
        fail();
      };
      rec.onend = () => finish(my, heard);
      try {
        rec.lang = 'el-GR';
        rec.continuous = false;
        rec.interimResults = true;
        rec.maxAlternatives = 1;
        logMic(`TIPPEN ${micVariant()}${micStream ? '+mikro' : ''}`);
        rec.start();
        recRunning = true;
      } catch (e) {
        logMic(`start-fehler:${e?.name}`);
        fail();
      }
    };
    if (recRunning) {
      logMic('warte');
      // The last session is still winding down: end it first, then start.
      try {
        rec.abort();
      } catch {
        // already ended
      }
      recRunning = false;
      setTimeout(begin, 400);
    } else {
      begin();
    }
  }
  return b;
}

function renderSpeak(container, item, done) {
  const { body, answers } = taskShell(container, item, false);
  const forms = item.verb.formen[item.tense.key];
  body.append(personsLine(item.tense));
  const hint = el('label', 'instruction verb-speak-hint', SPEAK_HINT);
  const area = el('textarea', 'verb-speak');
  area.id = 'verb-speak';
  hint.htmlFor = area.id;
  area.lang = 'el';
  area.rows = 4;
  for (const [name, value] of Object.entries({
    autocapitalize: 'off', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false',
  })) area.setAttribute(name, value);
  const notice = el('p', 'verb-mic-notice');
  notice.setAttribute('role', 'status');
  notice.hidden = true;
  const check = button('prüfen', 'primary', evaluate);
  check.disabled = true;
  const update = () => {
    check.disabled = area.value.trim() === '';
  };
  area.addEventListener('input', update);
  const mic = micButton(notice, () => area.value, (text) => {
    area.value = text;
    update();
  });
  body.append(hint, area, notice);
  if (mic) {
    micLogView = el('p', 'muted verb-mic-log', micLog.join(' · '));
    body.append(mic, micVariantBar(), micLogView);
  }
  answers.append(check);

  function evaluate() {
    if (area.value.trim() === '') return;
    stopRecognition();
    area.readOnly = true;
    area.blur();
    mic?.remove();
    const results = matchSpoken(area.value, forms);
    showResults(body, answers, item, results, 'gesagt', done);
  }
}
