const LINE_BREAK = /\r\n|[\r\n\u2028\u2029]/;

export function getTextStatistics(text = '') {
  const characters = Array.from(text).length;
  const trimmed = text.trim();
  const words = trimmed ? trimmed.split(/\s+/).length : 0;
  const lines = text.length ? text.split(LINE_BREAK).length : 0;
  return { characters, words, lines };
}

export function formatStatsSummary(text = '') {
  const stats = getTextStatistics(text);
  return `Characters: ${stats.characters}\nWords: ${stats.words}\nLines: ${stats.lines}`;
}

function hasFinalNewline(value) {
  return LINE_BREAK.test(value.slice(-1));
}

function getLines(value) {
  if (value === '') return [];
  const lines = value.split(LINE_BREAK);
  if (hasFinalNewline(value)) lines.pop();
  return lines;
}

function normalizeLine(line, ignoreWhitespace) {
  return ignoreWhitespace ? line.replace(/[ \t]+/g, ' ').trim() : line;
}

const MAX_DIFF_CELLS = 1_000_000;

export function computeTextDiff(original, modified, ignoreWhitespace = false) {
  const before = getLines(original);
  const after = getLines(modified);
  const beforeKeys = before.map(line => normalizeLine(line, ignoreWhitespace));
  const afterKeys = after.map(line => normalizeLine(line, ignoreWhitespace));
  const result = [];
  let i = 0;
  let j = 0;
  let beforeEnd = before.length;
  let afterEnd = after.length;

  while (i < beforeEnd && j < afterEnd && beforeKeys[i] === afterKeys[j]) {
    result.push({ type: 'equal', text: before[i++] });
    j += 1;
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
      result.push({ type: 'added', text: after[j++] });
    } else if (j === afterEnd) {
      result.push({ type: 'removed', text: before[i++] });
    } else if (beforeKeys[i] === afterKeys[j]) {
      result.push({ type: 'equal', text: before[i++] });
      j += 1;
    } else if (lengths) {
      const at = (i - beforeStart) * stride + j - afterStart;
      if (lengths[at + 1] > lengths[at + stride]) {
        result.push({ type: 'added', text: after[j++] });
      } else {
        result.push({ type: 'removed', text: before[i++] });
      }
    } else if (j + 1 < afterEnd && beforeKeys[i] === afterKeys[j + 1]) {
      result.push({ type: 'added', text: after[j++] });
    } else {
      result.push({ type: 'removed', text: before[i++] });
      if (i === beforeEnd || beforeKeys[i] !== afterKeys[j]) {
        result.push({ type: 'added', text: after[j++] });
      }
    }
  }
  for (let suffix = beforeEnd; suffix < before.length; suffix += 1) {
    result.push({ type: 'equal', text: before[suffix] });
  }
  const beforeEndsWithNewline = hasFinalNewline(original);
  const afterEndsWithNewline = hasFinalNewline(modified);
  if (beforeEndsWithNewline !== afterEndsWithNewline) {
    result.push({ type: 'eof', text: afterEndsWithNewline ? 'Final newline added' : 'Final newline removed' });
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
  // Keep quoted attribute contents inside their opening tag, and keep script
  // and style contents opaque as raw text. A script/style opener must be
  // followed by whitespace, '/', or '>' so custom elements such as
  // <script-loader> are not mistaken for raw-text elements. Inside a script,
  // a double-escaped region (<!-- ... <script> ... </script>) does not end
  // the element; only a later </script> does, so comment-looking script text
  // after the inner </script> stays inside the script token.
  const pattern = /<!--[\s\S]*?-->|<script(?=[\s/>])(?:"[^"]*"|'[^']*'|[^"'<>])*>(?:(?:<!--(?:(?!-->|<\/script(?=[\s/>])|<script(?=[\s/>]))[\s\S])*?<script(?=[\s/>])(?:"[^"]*"|'[^']*'|[^"'<>])*>(?:(?!<\/script(?=[\s/>]))[\s\S])*?<\/script(?=[\s/>])(?:"[^"]*"|'[^']*'|[^"'<>])*>(?:(?:(?!-->|<\/script(?=[\s/>])|<script(?=[\s/>]))[\s\S])*?<script(?=[\s/>])(?:"[^"]*"|'[^']*'|[^"'<>])*>(?:(?!<\/script(?=[\s/>]))[\s\S])*?<\/script(?=[\s/>])(?:"[^"]*"|'[^']*'|[^"'<>])*>)*|(?!<\/script(?=[\s/>]))[\s\S])*?<\/script(?=[\s/>])(?:"[^"]*"|'[^']*'|[^"'<>])*>|[\s\S]*$)|<style(?=[\s/>])(?:"[^"]*"|'[^']*'|[^"'<>])*>(?:[\s\S]*?<\/style(?=[\s/>])(?:"[^"]*"|'[^']*'|[^"'<>])*>|[\s\S]*$)|<![^>]*>|<[a-z](?:"[^"]*"|'[^']*'|[^"'<>])*>|<[^>]*>|[^<]+/gi;
  const tokens = (input.match(pattern) || []).filter(token => !/^<!--/.test(token));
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
    const beforeIsTag = before.startsWith('<');
    const afterIsTag = after.startsWith('<');
    if (!beforeIsTag || !afterIsTag) return true;
    return !BLOCK_ELEMENTS.has(tagName(before)) && !BLOCK_ELEMENTS.has(tagName(after));
  }).join('');
}
