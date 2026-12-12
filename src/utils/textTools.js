export function getTextStatistics(text = '') {
  const characters = text.length;
  const trimmed = text.trim();
  const words = trimmed ? trimmed.split(/\s+/).length : 0;
  const lines = trimmed ? text.split(/\r\n|\r|\n/).length : 0;
  return { characters, words, lines };
}

export function formatStatsSummary(text = '') {
  const stats = getTextStatistics(text);
  return `Characters: ${stats.characters}\nWords: ${stats.words}\nLines: ${stats.lines}`;
}

function getLines(value) {
  if (value === '') return [];
  const lines = value.split(/\r\n|\r|\n/);
  if (/\r\n$|\r$|\n$/.test(value)) lines.pop();
  return lines;
}

function normalizeLine(line, ignoreWhitespace) {
  return ignoreWhitespace ? line.replace(/[ \t]+/g, ' ').trim() : line;
}

export function computeTextDiff(original, modified, ignoreWhitespace = false) {
  const before = getLines(original);
  const after = getLines(modified);
  const result = [];
  const equal = (left, right) => normalizeLine(left, ignoreWhitespace) === normalizeLine(right, ignoreWhitespace);
  let i = 0;
  let j = 0;
  while (i < before.length || j < after.length) {
    if (i < before.length && j < after.length && equal(before[i], after[j])) {
      result.push({ type: 'equal', text: before[i] });
      i += 1;
      j += 1;
    } else if (j < after.length && (i >= before.length || (j + 1 < after.length && equal(before[i], after[j + 1])))) {
      result.push({ type: 'added', text: after[j++] });
    } else if (i < before.length && (j >= after.length || (i + 1 < before.length && equal(before[i + 1], after[j])))) {
      result.push({ type: 'removed', text: before[i++] });
    } else {
      if (i < before.length) result.push({ type: 'removed', text: before[i++] });
      if (j < after.length) result.push({ type: 'added', text: after[j++] });
    }
  }
  return result;
}

const BLOCK_ELEMENTS = new Set(['address','article','aside','blockquote','body','caption','dd','details','dialog','div','dl','dt','fieldset','figcaption','figure','footer','form','h1','h2','h3','h4','h5','h6','header','hr','li','main','nav','ol','p','pre','section','summary','table','tbody','td','tfoot','th','thead','tr','ul']);
const WHITESPACE_SENSITIVE_ELEMENTS = new Set(['pre', 'textarea', 'code']);

function tagName(token) {
  const match = token.match(/^<\s*\/?\s*([a-z][\w:-]*)/i);
  return match ? match[1].toLowerCase() : '';
}

export function minifyHtmlSafely(input) {
  const tokens = (input.match(/<!--[\s\S]*?-->|<![^>]*>|<[^>]*>|[^<]+/g) || []).filter(token => !/^<!--/.test(token));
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
      // These HTML elements stay open even if the start tag ends with a slash.
      preserveStack.push(name);
      return true;
    }

    if (!/^\s+$/.test(token) || insideSensitive) return true;
    let previous = index - 1;
    let next = index + 1;
    while (previous >= 0 && /^\s+$/.test(tokens[previous])) previous -= 1;
    while (next < tokens.length && /^\s+$/.test(tokens[next])) next += 1;
    const before = tokens[previous] || '';
    const after = tokens[next] || '';
    if (!before.startsWith('<') || !after.startsWith('<')) return true;
    return !BLOCK_ELEMENTS.has(tagName(before)) && !BLOCK_ELEMENTS.has(tagName(after));
  }).join('').trim();
}
