// Parses the Markdown subset of the learning plan into plain data. Pure module: no DOM.
//
// Blocks:
//   { type: 'heading', level: 1 | 2 | 3, children }
//   { type: 'paragraph', children }
//   { type: 'list', ordered, start, items: [{ children, task: null | { checked }, id }] }
//     (`id` only on task items: a short hash of the item text, see textId)
//   { type: 'table', head: [children], rows: [[children]] }
//   { type: 'hr' }
// Inline nodes (`children`):
//   { type: 'text', text } | { type: 'code', text } | { type: 'strong', children }
//   | { type: 'em', children } | { type: 'link', href, children }

const HEADING_RE = /^(#{1,3})\s+(.*?)\s*#*\s*$/;
const HR_RE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const BULLET_RE = /^\s{0,3}[-*+]\s+(.*)$/;
const ORDERED_RE = /^\s{0,3}(\d{1,9})[.)]\s+(.*)$/;
const TASK_RE = /^\[([ xX])\]\s+(.*)$/;
const TABLE_ROW_RE = /^\s*\|/;
const TABLE_SEPARATOR_RE = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/;
const LINK_RE = /^\[([^\]]+)\]\(([^)\s]+)\)/;
const ESCAPABLE = '\\`*_[]()#|-+.!';

/** A short, stable id for a text (FNV-1a over the text with collapsed white space, base 36). */
export function textId(text) {
  const clean = text.trim().replace(/\s+/g, ' ');
  let hash = 0x811c9dc5;
  for (let i = 0; i < clean.length; i++) {
    hash ^= clean.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

/** The text of inline nodes without any markup. */
export function plainText(nodes) {
  return nodes.map((node) => (node.children ? plainText(node.children) : node.text)).join('');
}

// Position of the closing single "*" of an emphasis that opens before `from`, or -1.
// A "**" inside (bold within italic) is skipped.
function closingStar(text, from) {
  for (let j = from; j < text.length; j++) {
    if (text[j] === '\\') {
      j++;
    } else if (text[j] === '*') {
      if (text[j + 1] === '*') {
        const end = text.indexOf('**', j + 2);
        if (end === -1) return -1;
        j = end + 1;
      } else {
        return j;
      }
    }
  }
  return -1;
}

/** Parses inline Markdown: **bold**, *italic*, `code`, [text](href) and backslash escapes. */
export function parseInline(text) {
  const out = [];
  let buffer = '';
  const flush = () => {
    if (buffer) out.push({ type: 'text', text: buffer });
    buffer = '';
  };
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '\\' && i + 1 < text.length && ESCAPABLE.includes(text[i + 1])) {
      buffer += text[i + 1];
      i += 2;
      continue;
    }
    if (ch === '`') {
      const end = text.indexOf('`', i + 1);
      if (end > i + 1) {
        flush();
        out.push({ type: 'code', text: text.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }
    if (text.startsWith('**', i) && text[i + 2] && text[i + 2] !== ' ') {
      const end = text.indexOf('**', i + 2);
      if (end > i + 2) {
        flush();
        out.push({ type: 'strong', children: parseInline(text.slice(i + 2, end)) });
        i = end + 2;
        continue;
      }
    }
    if (ch === '*' && text[i + 1] && text[i + 1] !== ' ' && text[i + 1] !== '*') {
      const end = closingStar(text, i + 1);
      if (end > i + 1) {
        flush();
        out.push({ type: 'em', children: parseInline(text.slice(i + 1, end)) });
        i = end + 1;
        continue;
      }
    }
    if (ch === '[') {
      const match = LINK_RE.exec(text.slice(i));
      if (match) {
        flush();
        out.push({ type: 'link', href: match[2], children: parseInline(match[1]) });
        i += match[0].length;
        continue;
      }
    }
    buffer += ch;
    i++;
  }
  flush();
  return out;
}

function tableCells(line) {
  let row = line.trim();
  if (row.startsWith('|')) row = row.slice(1);
  if (row.endsWith('|') && !row.endsWith('\\|')) row = row.slice(0, -1);
  const cells = [];
  let cell = '';
  for (let i = 0; i < row.length; i++) {
    if (row[i] === '\\' && row[i + 1] === '|') {
      cell += '\\|';
      i++;
    } else if (row[i] === '|') {
      cells.push(cell);
      cell = '';
    } else {
      cell += row[i];
    }
  }
  cells.push(cell);
  return cells.map((c) => parseInline(c.trim()));
}

function listItem(content) {
  const task = TASK_RE.exec(content);
  if (!task) return { children: parseInline(content), task: null };
  const children = parseInline(task[2]);
  return { children, task: { checked: task[1] !== ' ' }, id: textId(plainText(children)) };
}

function startsBlock(line, next) {
  return HEADING_RE.test(line) || HR_RE.test(line) || BULLET_RE.test(line) || ORDERED_RE.test(line)
    || (TABLE_ROW_RE.test(line) && next !== undefined && TABLE_SEPARATOR_RE.test(next));
}

/** Parses a Markdown document into a list of blocks (see the top of this file). */
export function parseMarkdown(source) {
  const lines = source.replace(/^﻿/, '').split(/\r?\n/);
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.trim() === '') {
      i++;
      continue;
    }
    const heading = HEADING_RE.exec(line);
    if (heading) {
      blocks.push({ type: 'heading', level: heading[1].length, children: parseInline(heading[2]) });
      i++;
      continue;
    }
    if (HR_RE.test(line)) {
      blocks.push({ type: 'hr' });
      i++;
      continue;
    }
    if (TABLE_ROW_RE.test(line) && TABLE_SEPARATOR_RE.test(lines[i + 1] ?? '')) {
      const head = tableCells(line);
      const rows = [];
      i += 2;
      while (i < lines.length && TABLE_ROW_RE.test(lines[i])) {
        rows.push(tableCells(lines[i]));
        i++;
      }
      blocks.push({ type: 'table', head, rows });
      continue;
    }
    const bullet = BULLET_RE.exec(line);
    const ordered = bullet ? null : ORDERED_RE.exec(line);
    if (bullet || ordered) {
      const itemRe = bullet ? BULLET_RE : ORDERED_RE;
      const contentOf = (match) => (bullet ? match[1] : match[2]);
      const texts = [];
      while (i < lines.length && lines[i].trim() !== '') {
        const match = itemRe.exec(lines[i]);
        if (match) texts.push(contentOf(match));
        else if (/^\s+\S/.test(lines[i]) && texts.length > 0) texts[texts.length - 1] += ` ${lines[i].trim()}`;
        else break;
        i++;
      }
      blocks.push({
        type: 'list',
        ordered: Boolean(ordered),
        start: ordered ? Number(ordered[1]) : 1,
        items: texts.map(listItem),
      });
      continue;
    }
    const text = [line.trim()];
    i++;
    while (i < lines.length && lines[i].trim() !== '' && !startsBlock(lines[i], lines[i + 1])) {
      text.push(lines[i].trim());
      i++;
    }
    blocks.push({ type: 'paragraph', children: parseInline(text.join(' ')) });
  }
  return blocks;
}
