// Forgiving answer check for typed Greek. Pure module: no DOM, no Node APIs.

const VOWELS = 'αεηιουω';
const ARTICLES = new Set(['ο', 'η', 'το', 'οι', 'τα', 'ενας', 'μια', 'ενα']);

function stripMarks(text) {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').normalize('NFC');
}

export function normalizeGreek(text) {
  let s = stripMarks(text)
    .replace(/ς/g, 'σ')
    .replace(/[^\p{L} ]/gu, '')
    .replace(/ +/g, ' ')
    .trim();
  s = s.replace(/[ευο]ι/g, 'ι');
  s = s.replace(/αι/g, 'ε').replace(/[ηυ]/g, 'ι').replace(/ω/g, 'ο');
  let out = '';
  for (const ch of s) {
    if (ch === out.slice(-1) && ch !== ' ' && !VOWELS.includes(ch)) continue;
    out += ch;
  }
  return out;
}

export function levenshtein(a, b) {
  const x = [...a];
  const y = [...b];
  let prev = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const cur = [i];
    for (let j = 1; j <= y.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[y.length];
}

function allowedDistance(length) {
  if (length <= 3) return 0;
  if (length <= 8) return 1;
  return 2;
}

// Splits a leading article off (only if more words follow). The article is matched
// case-, accent- and punctuation-insensitively.
function splitArticle(variant) {
  const words = variant.trim().split(/\s+/).filter(Boolean);
  const first = stripMarks(words[0] ?? '').replace(/[^\p{L}]/gu, '');
  if (words.length > 1 && ARTICLES.has(first)) {
    return { article: first, rest: words.slice(1).join(' ') };
  }
  return { article: null, rest: words.join(' ') };
}

const splitVariants = (text) => text.split(' / ').map((v) => v.trim()).filter(Boolean);
const lower = (text) => text.trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * Splits `solution` into runs of characters; `diff: true` marks characters that are not
 * part of a longest common subsequence with `input` (compared case-insensitively, accents count).
 */
export function markDifferences(input, solution) {
  const a = [...input.trim().toLowerCase().normalize('NFC')];
  const b = [...solution];
  const bl = b.map((ch) => ch.toLowerCase().normalize('NFC'));
  // lcs[i][j]: length of the LCS of a[i..] and b[j..].
  const lcs = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i][j] = a[i] === bl[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }
  const parts = [];
  const add = (ch, diff) => {
    const last = parts[parts.length - 1];
    if (last && last.diff === diff) last.text += ch;
    else parts.push({ text: ch, diff });
  };
  let i = 0;
  for (let j = 0; j < b.length; j++) {
    while (i < a.length && a[i] !== bl[j] && lcs[i + 1][j] >= lcs[i][j + 1]) i++;
    if (i < a.length && a[i] === bl[j]) {
      add(b[j], false);
      i++;
    } else {
      add(b[j], true);
    }
  }
  return parts;
}

export function checkAnswer(input, solution) {
  const variants = splitVariants(solution);
  const fallback = { ok: false, exact: false, artikelFehlt: false, loesung: variants[0] ?? '' };
  const inputs = splitVariants(input);
  if (!inputs.length) return fallback;

  let best = null;
  for (const sol of variants) {
    const s = splitArticle(sol);
    const solNorm = normalizeGreek(s.rest);
    if (!solNorm) continue;
    for (const inp of inputs) {
      const i = splitArticle(inp);
      const inpNorm = normalizeGreek(i.rest);
      if (!inpNorm) continue;
      const dist = levenshtein(inpNorm, solNorm);
      if (dist > allowedDistance([...solNorm].length)) continue;
      const exact = lower(inp) === lower(sol);
      if (!best || (exact && !best.exact) || (exact === best.exact && dist < best.dist)) {
        best = { exact, dist, loesung: sol, artikelFehlt: s.article !== null && s.article !== i.article };
      }
    }
  }
  if (best) return { ok: true, exact: best.exact, artikelFehlt: best.artikelFehlt, loesung: best.loesung };
  return fallback;
}
