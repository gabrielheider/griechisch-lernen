// Greek speech output through the browser's speechSynthesis. Never throws: without
// speech support greekVoiceAvailable() resolves false and speak() does nothing.

const VOICE_WAIT_MS = 2000;

let voice = null;
let availability = null;

function synth() {
  try {
    return typeof window !== 'undefined' && window.speechSynthesis ? window.speechSynthesis : null;
  } catch {
    return null;
  }
}

// First voice whose language starts with "el".
function findGreekVoice(s) {
  try {
    return s.getVoices().find((v) => String(v.lang || '').toLowerCase().startsWith('el')) ?? null;
  } catch {
    return null;
  }
}

function onVoicesChanged(s, listener) {
  if (typeof s.addEventListener === 'function') s.addEventListener('voiceschanged', listener);
}

/** Resolves true once a Greek voice exists. getVoices() may start empty: waits at most 2 s. */
export function greekVoiceAvailable() {
  if (availability) return availability;
  availability = new Promise((resolve) => {
    const s = synth();
    if (!s) {
      resolve(false);
      return;
    }
    voice = findGreekVoice(s);
    if (voice) {
      resolve(true);
      return;
    }
    const timer = setTimeout(() => resolve(false), VOICE_WAIT_MS);
    // Keeps listening after the timeout: voices that arrive late are used for later steps.
    onVoicesChanged(s, () => {
      if (voice) return;
      voice = findGreekVoice(s);
      if (!voice) return;
      clearTimeout(timer);
      availability = Promise.resolve(true);
      resolve(true);
    });
  });
  return availability;
}

/** Speaks Greek text; of " / " alternatives only the first. Cancels a running utterance first. */
export function speak(text) {
  const s = synth();
  if (!s || typeof SpeechSynthesisUtterance === 'undefined') return;
  const first = String(text ?? '').split(' / ')[0].trim();
  if (!first) return;
  try {
    s.cancel();
    const utterance = new SpeechSynthesisUtterance(first);
    utterance.lang = 'el-GR';
    if (voice) utterance.voice = voice;
    utterance.rate = 0.9;
    s.speak(utterance);
  } catch {
    // Speech is optional; a failing engine must not break the round.
  }
}
