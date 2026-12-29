const LINE_BREAK = /\r\n|[\r\n\u2028\u2029]/;

let graphemeSegmenter;

function countCharacters(text) {
  if (typeof globalThis.Intl?.Segmenter !== 'function') return Array.from(text).length;
  graphemeSegmenter ??= new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  // Count as we go instead of storing a segment object for every character.
  const segments = graphemeSegmenter.segment(text)[Symbol.iterator]();
  let count = 0;
  while (!segments.next().done) count++;
  return count;
}

export function getTextStatistics(text = '') {
  const characters = countCharacters(text);
  const bytes = new TextEncoder().encode(text).byteLength;
  const trimmed = text.trim();
  const words = trimmed ? trimmed.split(/\s+/).length : 0;
  const lines = text.length ? text.split(LINE_BREAK).length : 0;
  return { characters, words, lines, bytes };
}

export function formatStatsSummary(text = '') {
  const stats = getTextStatistics(text);
  return `Characters: ${stats.characters}\nWords: ${stats.words}\nLines: ${stats.lines}\nUTF-8 bytes: ${stats.bytes}`;
}

function hasFinalNewline(value) {
  return LINE_BREAK.test(value.slice(-1));
}

function getLines(value, ignoreBlankLines) {
  if (value === '') return [];
  const lines = value.split(LINE_BREAK);
  if (hasFinalNewline(value)) lines.pop();
  const numbered = lines.map((text, index) => ({ text, number: index + 1 }));
  return ignoreBlankLines ? numbered.filter(line => /[^\p{White_Space}]/u.test(line.text)) : numbered;
}

function normalizeLine(line, ignoreWhitespace) {
  return ignoreWhitespace ? line.replace(/\p{White_Space}+/gu, ' ').trim() : line;
}

/** Counts the lines of a `computeTextDiff` result. The final-newline marker is not a line. */
export function countDiffLines(lines) {
  const counts = { added: 0, removed: 0, equal: 0 };
  for (const { type } of lines) if (type in counts) counts[type] += 1;
  return counts;
}

/** Runs of up to this many unchanged lines are always shown in full. */
export const MAX_UNCOLLAPSED_LINES = 10;
/** Unchanged lines that stay visible at each end of a collapsed run. */
export const DIFF_CONTEXT_LINES = 3;

/**
 * Splits a `computeTextDiff` result into `{ start, lines, collapsed }` groups for display.
 * Together the groups hold every line once, in order; `start` is the index of their first line.
 */
export function groupDiffLines(lines) {
  const groups = [];
  const add = (start, end, collapsed) => groups.push({ start, lines: lines.slice(start, end), collapsed });
  let shownFrom = 0;
  let index = 0;
  while (index < lines.length) {
    let end = index;
    while (end < lines.length && lines[end].type === 'equal') end += 1;
    if (end - index > MAX_UNCOLLAPSED_LINES) {
      add(shownFrom, index + DIFF_CONTEXT_LINES, false);
      add(index + DIFF_CONTEXT_LINES, end - DIFF_CONTEXT_LINES, true);
      shownFrom = end - DIFF_CONTEXT_LINES;
    }
    index = Math.max(end, index + 1);
  }
  if (shownFrom < lines.length) add(shownFrom, lines.length, false);
  return groups;
}

const MAX_DIFF_CELLS = 1_000_000;

function alignRows(before, after, ignoreWhitespace) {
  const beforeKeys = before.map(line => normalizeLine(line.text, ignoreWhitespace));
  const afterKeys = after.map(line => normalizeLine(line.text, ignoreWhitespace));
  const result = [];
  // Line numbers refer to the source inputs; null means the row has no line on that side.
  const pushEqual = (left, right) => result.push({ type: 'equal', text: left.text, originalLine: left.number, modifiedLine: right.number });
  const pushRemoved = line => result.push({ type: 'removed', text: line.text, originalLine: line.number, modifiedLine: null });
  const pushAdded = line => result.push({ type: 'added', text: line.text, originalLine: null, modifiedLine: line.number });
  let i = 0;
  let j = 0;
  let beforeEnd = before.length;
  let afterEnd = after.length;

  while (i < beforeEnd && j < afterEnd && beforeKeys[i] === afterKeys[j]) {
    pushEqual(before[i++], after[j++]);
  }
  while (beforeEnd > i && afterEnd > j && beforeKeys[beforeEnd - 1] === afterKeys[afterEnd - 1]) {
    beforeEnd -= 1;
    afterEnd -= 1;
  }

  // Align the changed middle using the longest common subsequence. Keep the
  // previous linear look-ahead for large regions instead of allocating a grid.
  const rows = beforeEnd - i;
  const columns = afterEnd - j;
  const stride = columns + 1;
  const cells = (rows + 1) * stride;
  const lengths = rows && columns && cells <= MAX_DIFF_CELLS ? new Uint32Array(cells) : null;
  const beforeStart = i;
  const afterStart = j;
  if (lengths) {
    for (let r = rows - 1; r >= 0; r -= 1) {
      for (let c = columns - 1; c >= 0; c -= 1) {
        const at = r * stride + c;
        lengths[at] = beforeKeys[beforeStart + r] === afterKeys[afterStart + c]
          ? 1 + lengths[at + stride + 1]
          : Math.max(lengths[at + stride], lengths[at + 1]);
      }
    }
  }

  while (i < beforeEnd || j < afterEnd) {
    if (i === beforeEnd) {
      pushAdded(after[j++]);
    } else if (j === afterEnd) {
      pushRemoved(before[i++]);
    } else if (beforeKeys[i] === afterKeys[j]) {
      pushEqual(before[i++], after[j++]);
    } else if (lengths) {
      const at = (i - beforeStart) * stride + j - afterStart;
      if (lengths[at + 1] > lengths[at + stride]) {
        pushAdded(after[j++]);
      } else {
        pushRemoved(before[i++]);
      }
    } else if (j + 1 < afterEnd && beforeKeys[i] === afterKeys[j + 1]) {
      pushAdded(after[j++]);
    } else {
      pushRemoved(before[i++]);
      if (i === beforeEnd || beforeKeys[i] !== afterKeys[j]) {
        pushAdded(after[j++]);
      }
    }
  }
  for (let suffix = 0; beforeEnd + suffix < before.length; suffix += 1) {
    pushEqual(before[beforeEnd + suffix], after[afterEnd + suffix]);
  }
  return result;
}

// Pair rows only inside a single replacement block. Keep the original rows
// untouched so counts, copy and download always use the plain line diff.
export function highlightDiffWords(lines) {
  if (typeof Intl.Segmenter !== 'function') return lines;
  const words = new Intl.Segmenter(undefined, { granularity: 'word' });
  const tokenize = text => Array.from(words.segment(text), ({ segment }) => ({ text: segment }));
  const result = lines.slice();
  let budget = MAX_DIFF_CELLS;
  let index = 0;
  while (index < lines.length && budget > 0) {
    const removed = [];
    const added = [];
    while (index < lines.length && ['removed', 'added'].includes(lines[index].type)) {
      if (lines[index].type === 'removed') removed.push(index);
      else added.push(index);
      index += 1;
    }
    index += 1; // Skip the unchanged line or final-newline marker.
    for (let i = 0; i < Math.min(removed.length, added.length); i += 1) {
      const left = lines[removed[i]];
      const right = lines[added[i]];
      // Bound both segmentation and alignment across the whole comparison.
      const size = left.text.length + right.text.length;
      if (size > 16384 || size > budget) continue;
      budget -= size;
      const before = tokenize(left.text);
      const after = tokenize(right.text);
      const cells = (before.length + 1) * (after.length + 1);
      if (cells > budget) continue;
      budget -= cells;
      const parts = alignRows(before, after, false);
      result[removed[i]] = { ...left, parts: parts.filter(part => part.type !== 'added') };
      result[added[i]] = { ...right, parts: parts.filter(part => part.type !== 'removed') };
    }
  }
  return result;
}

export function computeTextDiff(original, modified, ignoreWhitespace = false, ignoreBlankLines = false) {
  const before = getLines(original, ignoreBlankLines);
  const after = getLines(modified, ignoreBlankLines);
  const result = alignRows(before, after, ignoreWhitespace);
  const beforeEndsWithNewline = hasFinalNewline(original);
  const afterEndsWithNewline = hasFinalNewline(modified);
  if (beforeEndsWithNewline !== afterEndsWithNewline) {
    result.push({
      type: 'eof',
      text: afterEndsWithNewline ? 'Final newline added' : 'Final newline removed',
      originalLine: null,
      modifiedLine: null,
    });
  }
  return result;
}

const UNIFIED_DIFF_CONTEXT = 3;
const NO_NEWLINE_MARKER = '\\ No newline at end of file';

function splitLinesForDiff(value) {
  if (value === '') return { lines: [], hasFinalNewline: false };
  const lines = value.split(LINE_BREAK);
  const endsWithNewline = hasFinalNewline(value);
  if (endsWithNewline) lines.pop();
  return { lines, hasFinalNewline: endsWithNewline };
}

// A line without a final newline is a different line from the same text with one,
// so equal rows whose newline state differs become a removal plus an addition.
function unifiedDiffRows(original, modified, originalInfo, modifiedInfo) {
  const rows = computeTextDiff(original, modified, false, false).filter(row => row.type !== 'eof');
  const result = [];
  for (const row of rows) {
    if (row.type === 'equal') {
      const originalMissingNewline = !originalInfo.hasFinalNewline && row.originalLine === originalInfo.lines.length;
      const modifiedMissingNewline = !modifiedInfo.hasFinalNewline && row.modifiedLine === modifiedInfo.lines.length;
      if (originalMissingNewline !== modifiedMissingNewline) {
        result.push({ type: 'removed', text: row.text, originalLine: row.originalLine, modifiedLine: null });
        result.push({ type: 'added', text: row.text, originalLine: null, modifiedLine: row.modifiedLine });
        continue;
      }
    }
    result.push(row);
  }
  return result;
}

function formatUnifiedRange(start, count) {
  return count === 1 ? String(start) : `${start},${count}`;
}

/**
 * Builds a standard unified diff with git-style `a/` and `b/` headers and
 * three lines of context that turns `original` into `modified`. It compares the
 * exact inputs, so the readable comparison options never change the patch.
 * Returns an empty string when the inputs are identical.
 */
export function buildUnifiedDiff(original, modified, options = {}) {
  const originalText = String(original ?? '');
  const modifiedText = String(modified ?? '');
  const context = Number.isInteger(options.context) && options.context >= 0 ? options.context : UNIFIED_DIFF_CONTEXT;
  const originalLabel = String(options.originalLabel || 'original.txt').replace(/[\r\n]/g, ' ');
  // Both headers name the same file, as in a normal git diff, so the patch
  // applies to the original file without a rename.
  const modifiedLabel = String(options.modifiedLabel || options.originalLabel || 'original.txt').replace(/[\r\n]/g, ' ');
  const originalInfo = splitLinesForDiff(originalText);
  const modifiedInfo = splitLinesForDiff(modifiedText);
  const rows = unifiedDiffRows(originalText, modifiedText, originalInfo, modifiedInfo);
  const changes = [];
  rows.forEach((row, index) => {
    if (row.type !== 'equal') changes.push(index);
  });
  if (!changes.length) return '';

  // Changes separated by more than twice the context belong to separate hunks.
  const hunks = [];
  let firstChange = changes[0];
  let lastChange = changes[0];
  for (let index = 1; index < changes.length; index += 1) {
    if (changes[index] - lastChange - 1 <= 2 * context) {
      lastChange = changes[index];
    } else {
      hunks.push([firstChange, lastChange]);
      firstChange = changes[index];
      lastChange = changes[index];
    }
  }
  hunks.push([firstChange, lastChange]);

  const lineBefore = (rowIndex, key) => {
    for (let index = rowIndex - 1; index >= 0; index -= 1) {
      if (rows[index][key] != null) return rows[index][key];
    }
    return 0;
  };

  const output = [`--- a/${originalLabel}`, `+++ b/${modifiedLabel}`];
  for (const [first, last] of hunks) {
    const start = Math.max(0, first - context);
    const end = Math.min(rows.length, last + context + 1);
    const hunkRows = rows.slice(start, end);
    let oldStart = null;
    let newStart = null;
    let oldCount = 0;
    let newCount = 0;
    for (const row of hunkRows) {
      if (row.type !== 'added') {
        if (oldStart === null) oldStart = row.originalLine;
        oldCount += 1;
      }
      if (row.type !== 'removed') {
        if (newStart === null) newStart = row.modifiedLine;
        newCount += 1;
      }
    }
    // An empty side reports the line before the hunk (0 at the start of a file).
    if (oldCount === 0) oldStart = lineBefore(start, 'originalLine');
    if (newCount === 0) newStart = lineBefore(start, 'modifiedLine');
    output.push(`@@ -${formatUnifiedRange(oldStart, oldCount)} +${formatUnifiedRange(newStart, newCount)} @@`);
    for (const row of hunkRows) {
      const prefix = row.type === 'added' ? '+' : row.type === 'removed' ? '-' : ' ';
      output.push(prefix + row.text);
      const originalLast = row.type !== 'added' && !originalInfo.hasFinalNewline
        && row.originalLine === originalInfo.lines.length;
      const modifiedLast = row.type !== 'removed' && !modifiedInfo.hasFinalNewline
        && row.modifiedLine === modifiedInfo.lines.length;
      if (originalLast || modifiedLast) output.push(NO_NEWLINE_MARKER);
    }
  }
  return `${output.join('\n')}\n`;
}

const BLOCK_ELEMENTS = new Set(['address','article','aside','blockquote','body','caption','dd','details','dialog','div','dl','dt','fieldset','figcaption','figure','footer','form','h1','h2','h3','h4','h5','h6','header','hr','li','main','nav','ol','p','pre','section','summary','table','tbody','td','tfoot','th','thead','tr','ul']);
const WHITESPACE_SENSITIVE_ELEMENTS = new Set(['pre', 'textarea', 'code']);

function tagName(token) {
  const match = token.match(/^<\s*\/?\s*([a-z][\w:-]*)/i);
  return match ? match[1].toLowerCase() : '';
}


function hasHtmlTagNameDelimiter(character) {
  return character === '>' || character === '/' || /[\t\n\f\r ]/.test(character ?? '');
}

function findTagEnd(input, start) {
  let quote = null;
  for (let index = start; index < input.length; index += 1) {
    const character = input[index];
    if (quote) {
      if (character === quote) quote = null;
    } else if (character === '"' || character === "'") {
      quote = character;
    } else if (character === '>') {
      return index + 1;
    }
  }
  return input.length;
}

function startsWithTagSequence(input, index, sequence) {
  return input.slice(index, index + sequence.length).toLowerCase() === sequence;
}

function findRawTextEnd(input, start, tag) {
  if (tag === 'plaintext') return input.length;

  if (tag !== 'script') {
    const closeToken = `</${tag}`;
    for (let index = start; index < input.length; index += 1) {
      if (startsWithTagSequence(input, index, closeToken) && hasHtmlTagNameDelimiter(input[index + closeToken.length])) {
        return findTagEnd(input, index);
      }
    }
    return input.length;
  }

  // Legacy escaped script content has two extra states. The first </script>
  // inside a double-escaped region is text; only the next one closes the element.
  let state = 'data';
  for (let index = start; index < input.length;) {
    if (startsWithTagSequence(input, index, '</script') && hasHtmlTagNameDelimiter(input[index + 8])) {
      const end = findTagEnd(input, index);
      if (state === 'double-escaped') {
        state = 'escaped';
        index = end;
        continue;
      }
      return end;
    }

    if (startsWithTagSequence(input, index, '<script') && hasHtmlTagNameDelimiter(input[index + 7])) {
      const end = findTagEnd(input, index);
      if (state === 'escaped') state = 'double-escaped';
      index = end;
      continue;
    }

    if (input.startsWith('<!--', index)) {
      if (state === 'data') state = 'escaped';
      index += 4;
      continue;
    }

    if (input.startsWith('-->', index)) {
      if (state === 'escaped') state = 'data';
      index += 3;
      continue;
    }

    index += 1;
  }

  return input.length;
}

// Outlook and old Internet Explorer read these comments, so they are not disposable.
const CONDITIONAL_COMMENT = /^<!--(?:\[if\b[^\]]*\]>|\s*<!\[endif\]\s*-->)/i;
const CONDITIONAL_COMMENT_END = /<!\[endif\]\s*-->/gi;

function findConditionalCommentEnd(input, token, start) {
  // `<!--[if mso]>...<![endif]-->` is a single comment and already complete.
  if (!/^<!--\[if\b/i.test(token) || /<!\[endif\]/i.test(token)) return start;
  // `<!--[if !mso]><!-->...<!--<![endif]-->` has ordinary markup between two comments.
  CONDITIONAL_COMMENT_END.lastIndex = start;
  return CONDITIONAL_COMMENT_END.test(input) ? CONDITIONAL_COMMENT_END.lastIndex : start;
}

function tokenizeHtmlForMinification(input) {
  // Keep quoted attribute contents inside their opening tag.
  const pattern = /<!--[\s\S]*?-->|<![^>]*>|<[a-z](?:"[^"]*"|'[^']*'|[^"'<>])*>|<[^>]*>|[^<]+/gi;
  const tokens = [];
  let match;

  while ((match = pattern.exec(input))) {
    const token = match[0];
    if (CONDITIONAL_COMMENT.test(token)) {
      const end = findConditionalCommentEnd(input, token, pattern.lastIndex);
      tokens.push(input.slice(match.index, end));
      pattern.lastIndex = end;
      continue;
    }

    const rawTag = token.match(/^<(script|style|title|textarea|xmp|iframe|noembed|noframes|plaintext)(?=[\t\n\f\r />])/i)?.[1].toLowerCase();
    if (!rawTag) {
      tokens.push(token);
      continue;
    }

    const end = findRawTextEnd(input, pattern.lastIndex, rawTag);
    tokens.push(input.slice(match.index, end));
    pattern.lastIndex = end;
  }

  return tokens;
}

export function minifyHtmlSafely(input) {
  const tokens = tokenizeHtmlForMinification(input).filter(token => !/^<!--/.test(token) || CONDITIONAL_COMMENT.test(token));
  const preserveStack = [];

  return tokens.filter((token, index) => {
    const isClosingTag = /^<\s*\//.test(token);
    const isOpeningTag = /^<\s*[a-z]/i.test(token);
    const name = token.startsWith('<') ? tagName(token) : '';

    if (isClosingTag && WHITESPACE_SENSITIVE_ELEMENTS.has(name)) {
      const matchIndex = preserveStack.lastIndexOf(name);
      if (matchIndex !== -1) preserveStack.length = matchIndex;
      return true;
    }

    const insideSensitive = preserveStack.length > 0;

    if (isOpeningTag && WHITESPACE_SENSITIVE_ELEMENTS.has(name)) {
      // RCDATA textarea tokens already span to their closing tag (or EOF), so do not leave the stack open.
      if (name !== 'textarea') {
        preserveStack.push(name);
      }
      return true;
    }

    if (!/^\s+$/.test(token) || insideSensitive) return true;
    let previous = index - 1;
    let next = index + 1;
    while (previous >= 0 && /^\s+$/.test(tokens[previous])) previous -= 1;
    while (next < tokens.length && /^\s+$/.test(tokens[next])) next += 1;
    const before = tokens[previous] || '';
    const after = tokens[next] || '';
    const beforeIsTag = before.startsWith('<');
    const afterIsTag = after.startsWith('<');
    if (!beforeIsTag || !afterIsTag) return true;
    return !BLOCK_ELEMENTS.has(tagName(before)) && !BLOCK_ELEMENTS.has(tagName(after));
  }).join('');
}
