// Settings: level, new cards per day, typing and sound switches, verb tenses, backup and restore, about.
// Every change is saved at once through commit.
import { app, commit, replaceState, browserStorage } from '../main.js';
import { exportState, importState, readBroken } from '../store.js';
import { localDate } from '../scheduler.js';
import { LEVELS } from '../decks.js';
import { TENSES } from '../verbs.js';
import { el, button, showCopyField } from './dom.js';

const NEW_MIN = 0;
const NEW_MAX = 30;

function setSetting(key, value) {
  commit({ ...app.state, settings: { ...app.state.settings, [key]: value } });
}

function joinGerman(items) {
  return items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} und ${items.at(-1)}`;
}

// "B1 und B2 haben noch keine Karten" for levels without any deck card; empty when all have cards.
function emptyLevelsNote() {
  const present = new Set(app.cards.map((card) => card.stufe));
  const missing = LEVELS.filter((level) => !present.has(level));
  if (missing.length === 0) return '';
  return `${joinGerman(missing)} ${missing.length === 1 ? 'hat' : 'haben'} noch keine Karten`;
}

// onChange runs after the level changed (the verb tenses depend on it).
function levelSection(onChange) {
  const box = el('section', 'setting');
  box.append(el('h2', null, 'Stufe'));
  const row = el('div', 'level-buttons');
  const buttons = LEVELS.map((level) => {
    const b = button(level, 'level', () => {
      setSetting('stufe', level);
      update();
      onChange();
    });
    row.append(b);
    return b;
  });
  const update = () => {
    for (const b of buttons) {
      const active = b.textContent === app.state.settings.stufe;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', String(active));
    }
  };
  update();
  box.append(row);
  const note = emptyLevelsNote();
  if (note) box.append(el('p', 'muted setting-note', note));
  return box;
}

function newCardsSection() {
  const box = el('section', 'setting');
  box.append(el('h2', null, 'Neue Karten pro Tag'));
  const row = el('div', 'stepper');
  const value = el('span', 'stepper-value');
  value.setAttribute('aria-live', 'polite');
  const change = (delta) => {
    const next = Math.min(NEW_MAX, Math.max(NEW_MIN, app.state.settings.neuProTag + delta));
    setSetting('neuProTag', next);
    update();
  };
  const minus = button('−', 'stepper-button', () => change(-1));
  minus.setAttribute('aria-label', 'weniger');
  const plus = button('+', 'stepper-button', () => change(1));
  plus.setAttribute('aria-label', 'mehr');
  const update = () => {
    const n = app.state.settings.neuProTag;
    value.textContent = String(n);
    minus.disabled = n <= NEW_MIN;
    plus.disabled = n >= NEW_MAX;
  };
  update();
  row.append(minus, value, plus);
  box.append(row);
  return box;
}

function switchRow(key, label) {
  const b = button('', 'switch', () => {
    setSetting(key, !app.state.settings[key]);
    update();
  });
  b.setAttribute('role', 'switch');
  const text = el('span', 'switch-label', label);
  const knob = el('span', 'switch-track');
  knob.setAttribute('aria-hidden', 'true');
  const state = el('span', 'switch-state');
  b.append(text, state, knob);
  const update = () => {
    const on = app.state.settings[key] === true;
    b.setAttribute('aria-checked', String(on));
    state.textContent = on ? 'ein' : 'aus';
  };
  update();
  return b;
}

// One switch per tense; settings.verbZeiten lists the tenses switched off. Tenses above the
// current level are not offered yet and their switch is disabled.
function verbTensesSection() {
  const box = el('section', 'setting switches');
  box.append(el('h2', null, 'Verben: Zeiten'));
  const updates = TENSES.map((tense) => {
    const b = button('', 'switch', () => {
      const off = app.state.settings.verbZeiten;
      setSetting('verbZeiten', off.includes(tense.key) ? off.filter((k) => k !== tense.key) : [...off, tense.key]);
      update();
    });
    b.setAttribute('role', 'switch');
    const text = el('span', 'switch-label');
    text.append(el('span', null, tense.name), el('span', 'switch-sub', `ab ${tense.stufe}`));
    const knob = el('span', 'switch-track');
    knob.setAttribute('aria-hidden', 'true');
    const state = el('span', 'switch-state');
    b.append(text, state, knob);
    const update = () => {
      const allowed = LEVELS.indexOf(tense.stufe) <= LEVELS.indexOf(app.state.settings.stufe);
      const on = allowed && !app.state.settings.verbZeiten.includes(tense.key);
      b.disabled = !allowed;
      b.setAttribute('aria-checked', String(on));
      state.textContent = allowed ? (on ? 'ein' : 'aus') : '';
    };
    update();
    box.append(b);
    return update;
  });
  return { box, update: () => updates.forEach((u) => u()) };
}

const BACKUP_TYPE = 'application/json';
const REVOKE_AFTER_MS = 60000;

function backupFileName() {
  return `griechisch-stand-${localDate(new Date())}.json`;
}

function downloadBackup(text, name) {
  const blob = new Blob([text], { type: BACKUP_TYPE });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  // Slow devices may still be reading the file; a minute is plenty.
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS);
}

// A File for the share sheet, or null when this browser cannot share files.
function shareableFile(text, name) {
  try {
    if (typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') return null;
    const file = new File([text], name, { type: BACKUP_TYPE });
    return navigator.canShare({ files: [file] }) ? file : null;
  } catch {
    return null;
  }
}

// Share sheet first where files can be shared (iPhone: "In Dateien sichern", Mail, ...),
// otherwise a download. A cancelled share is fine; any other failure falls back to the download.
async function saveBackup() {
  const text = exportState(app.state);
  const name = backupFileName();
  const file = shareableFile(text, name);
  if (file) {
    try {
      await navigator.share({ files: [file], title: name });
      return;
    } catch (error) {
      if (error?.name === 'AbortError') return;
    }
  }
  downloadBackup(text, name);
}

// In-page confirmation (window.confirm is unreliable in home-screen web apps).
// `source` says where the new state comes from ("aus der Datei", "aus dem Text").
function confirmReplace(source, onYes) {
  const overlay = el('div', 'dialog-backdrop');
  const dialog = el('div', 'dialog');
  dialog.setAttribute('role', 'alertdialog');
  dialog.setAttribute('aria-modal', 'true');
  const title = el('p', 'dialog-title', 'Der jetzige Stand wird ersetzt.');
  title.id = 'dialog-title';
  dialog.setAttribute('aria-labelledby', title.id);
  const close = () => {
    overlay.remove();
    document.removeEventListener('keydown', onKey);
  };
  const onKey = (event) => {
    if (event.key === 'Escape') close();
  };
  const cancel = button('abbrechen', 'secondary', close);
  const ok = button('ersetzen', 'primary', () => {
    close();
    onYes();
  });
  const actions = el('div', 'dialog-actions');
  actions.append(cancel, ok);
  dialog.append(title, el('p', 'muted', `Der Lernstand ${source} tritt an seine Stelle.`), actions);
  overlay.append(dialog);
  document.addEventListener('keydown', onKey);
  document.body.append(overlay);
  cancel.focus();
}

// Read-only text field for copying by hand, shown in `box`.
function showTextField(box, text, label) {
  showCopyField(box, text, { hint: 'Text markieren und kopieren, zum Beispiel in eine Notiz oder Mail:', label });
}

// Restoring from pasted text: a text field and a button, opened by "Text einfügen".
function pasteBox(onText) {
  const box = el('div', 'paste-box');
  box.hidden = true;
  const area = el('textarea', 'copy-field paste-field');
  area.id = 'paste-field';
  area.rows = 6;
  for (const [name, value] of Object.entries({
    autocapitalize: 'off', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false',
  })) area.setAttribute(name, value);
  const label = el('label', 'muted', 'Gesicherten Text hier einfügen:');
  label.htmlFor = area.id;
  const go = button('Text zurückspielen', 'primary', () => onText(area.value));
  go.disabled = true;
  area.addEventListener('input', () => {
    go.disabled = area.value.trim() === '';
  });
  box.append(label, area, go);
  const open = () => {
    box.hidden = false;
    area.focus();
  };
  return { box, open };
}

// After a successful restore the whole view is drawn again in place (no scrolling), so the
// level, stepper and switches show the restored settings and the message stays in view.
function backupSection(container, message) {
  const box = el('section', 'setting');
  box.append(el('h2', null, 'Sichern'));
  const status = el('p', 'backup-status');
  status.setAttribute('role', 'status');
  const say = (text, kind) => {
    status.textContent = text;
    status.className = `backup-status ${kind}`;
  };
  if (message) say(message, 'good');

  // Both ways of restoring go through importState and the same confirmation.
  const restore = (text, source) => {
    const result = importState(text);
    if (!result.ok) {
      say(`Nicht zurückgespielt: ${result.grund} Der Stand bleibt unverändert.`, 'bad');
      return;
    }
    say('', '');
    confirmReplace(source, () => {
      if (!replaceState(result.state)) return; // another tab saved: home is shown
      container.replaceChildren();
      renderSettings(container, { meldung: 'Stand zurückgespielt.' });
    });
  };

  const input = el('input');
  input.type = 'file';
  input.accept = '.json,application/json';
  input.hidden = true;
  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    input.value = ''; // so that the same file can be chosen again
    if (!file) return;
    let text;
    try {
      text = await file.text();
    } catch {
      say('Die Datei kann nicht gelesen werden.', 'bad');
      return;
    }
    restore(text, 'aus der Datei');
  });

  const textBox = el('div', 'copy-box');
  const paste = pasteBox((text) => restore(text, 'aus dem Text'));
  const actions = el('div', 'backup-actions');
  actions.append(
    button('Stand sichern', 'primary', saveBackup),
    button('Sicherung als Text zeigen', 'secondary', () => showTextField(textBox, exportState(app.state), 'Sicherung als Text')),
    button('Stand zurückspielen', 'secondary', () => input.click()),
    button('Text einfügen', 'secondary', paste.open),
  );
  box.append(actions, input, textBox, paste.box, status);
  return box;
}

// Only when a state could not be read at some start: show that text for copying.
function brokenSection() {
  const store = browserStorage();
  const text = store ? readBroken(store) : null;
  if (text === null) return null;
  const box = el('section', 'setting');
  box.append(el('h2', null, 'Beiseitegelegter Stand'));
  box.append(el('p', 'muted', 'Ein gespeicherter Lernstand war nicht lesbar. Er liegt noch hier.'));
  const textBox = el('div', 'copy-box');
  box.append(button('beiseitegelegten Stand zeigen', 'secondary', () => showTextField(textBox, text, 'Beiseitegelegter Stand')), textBox);
  return box;
}

function aboutSection() {
  const box = el('section', 'setting about');
  box.append(el('h2', null, 'Über'));
  const list = el('ul', 'about-list');
  for (const deck of app.decks) {
    const item = el('li');
    item.append(el('span', null, deck.name), el('span', 'muted', `${deck.karten.length} Karten`));
    list.append(item);
  }
  box.append(list, el('p', 'muted', 'Lernstand liegt nur auf diesem Gerät. Regelmäßig sichern.'));
  return box;
}

/** params: { meldung } shows a success line in the backup section. */
export function renderSettings(container, params) {
  container.append(el('h1', null, 'Einstellungen'));
  const tenses = verbTensesSection();
  container.append(levelSection(tenses.update), newCardsSection());
  const switches = el('section', 'setting switches');
  switches.append(switchRow('tippen', 'Tippen üben'), switchRow('ton', 'Ton (Aussprache)'));
  container.append(switches, tenses.box, backupSection(container, params?.meldung));
  const broken = brokenSection();
  if (broken) container.append(broken);
  container.append(aboutSection());
}
