// Alternatives are ordered: whatever may contain punctuation (comments, strings,
// unquoted URLs and escapes) is consumed whole before punctuation is matched.
// The lone quote, "/*", "url(" and backslash alternatives only match when the
// complete form above them did not, which means the input is malformed.
const cssToken = new RegExp([
  /\/\*[\s\S]*?\*\//,
  /\/\*/,
  /"(?:\\(?:\r\n|[\s\S])|[^"\\\r\n\f])*"/,
  /'(?:\\(?:\r\n|[\s\S])|[^'\\\r\n\f])*'/,
  /(?<![-\w\\])url\((?![ \t\r\n\f]*["'])(?:\\[\s\S]|[^)\\])*\)/,
  /(?<![-\w\\])url\((?![ \t\r\n\f]*["'])/,
  /\\(?:[\da-f]{1,6}(?:\r\n|[ \t\r\n\f])?|[^\r\n\f])/,
  /[ \t\r\n\f]+/,
  /[{}()[\];:,"'\\]/,
  /(?:(?!url\()[^ \t\r\n\f{}()[\];:,"'\\/])+/,
  /[\s\S]/,
].map(part => part.source).join('|'), 'gi')

const closers = { '{': '}', '(': ')', '[': ']' }
const unfinished = { '/*': 'comment', '"': 'string', "'": 'string', '\\': 'escape' }

const isSpace = token => /^[ \t\r\n\f]+$/.test(token.text)
const isComment = token => token.text.startsWith('/*')

function fail(message, line) {
  throw new SyntaxError(`${message} on line ${line}.`)
}

function tokenize(css) {
  let line = 1
  return Array.from(css.matchAll(cssToken), ([text]) => {
    const token = { text, line }
    if (Object.hasOwn(unfinished, text)) fail(`Unclosed ${unfinished[text]}`, line)
    if (/^url\([ \t\r\n\f]*(?!["' \t\r\n\f])/i.test(text) && !text.endsWith(')')) fail('Unclosed url()', line)
    line += text.match(/\r\n|[\r\n\f]/g)?.length ?? 0
    return token
  })
}

function trimSpace(tokens) {
  let start = 0
  let end = tokens.length
  while (start < end && isSpace(tokens[start])) start += 1
  while (end > start && isSpace(tokens[end - 1])) end -= 1
  return tokens.slice(start, end)
}

// Any run of whitespace means the same as one space outside strings, comments
// and custom property values.
const collapse = tokens => trimSpace(tokens).map(token => isSpace(token) ? ' ' : token.text).join('')

// Splits a selector list at its own commas, not those inside :is() or [attr].
function splitSelectors(tokens) {
  const selectors = [[]]
  let depth = 0
  for (const token of tokens) {
    if (token.text === '(' || token.text === '[') depth += 1
    else if (token.text === ')' || token.text === ']') depth -= 1
    if (token.text === ',' && depth === 0) selectors.push([])
    else selectors.at(-1).push(token)
  }
  return selectors.map(collapse)
}

function formatDeclaration(tokens) {
  const colon = tokens.findIndex(token => token.text === ':')
  if (colon === -1) return collapse(tokens)
  const property = collapse(tokens.slice(0, colon))
  const rest = tokens.slice(colon + 1)
  const value = property.startsWith('--')
    ? trimSpace(rest).map(token => token.text).join('')
    : collapse(rest)
  return `${property}: ${value}`
}

/**
 * Re-indents a stylesheet. Only whitespace and the optional last semicolon of a
 * block change; strings, comments, URLs, escapes and custom property values are
 * copied as written. Throws a SyntaxError for structurally malformed input.
 */
export function formatCss(css, indentUnit = '  ') {
  const lines = []
  const blocks = [] // line number of each open rule block
  const nested = [] // open (), [] and {} inside the current statement
  let statement = []

  const push = text => lines.push(indentUnit.repeat(blocks.length) + text)
  const first = () => statement.find(token => !isSpace(token) && !isComment(token))
  const isAtRule = () => first()?.text.startsWith('@')
  const isCustomProperty = () => {
    const meaningful = statement.filter(token => !isSpace(token) && !isComment(token))
    return meaningful[0]?.text.startsWith('--') && meaningful[1]?.text === ':'
  }
  const endStatement = () => {
    const start = first()
    if (start) {
      if (isAtRule()) push(`${collapse(statement)};`)
      else if (blocks.length > 0) push(`${formatDeclaration(statement)};`)
      else fail('Expected "{" after selector', start.line)
    }
    statement = []
  }

  for (const token of tokenize(css)) {
    const { text, line } = token
    // Comments between statements get their own line.
    if (isComment(token) && !first()) {
      push(text)
      statement = []
      continue
    }

    if (text === '(' || text === '[' || (text === '{' && (nested.length > 0 || isCustomProperty()))) {
      nested.push(token)
    } else if (text === ')' || text === ']' || (text === '}' && nested.length > 0)) {
      if (closers[nested.pop()?.text] !== text) fail(`Unexpected "${text}"`, line)
    } else if (nested.length === 0 && text === '{') {
      if (!first()) fail('Missing selector before "{"', line)
      const header = isAtRule() ? [collapse(statement)] : splitSelectors(statement)
      header.forEach((part, index) => push(part + (index === header.length - 1 ? ' {' : ',')))
      blocks.push(line)
      statement = []
      continue
    } else if (nested.length === 0 && text === '}') {
      if (blocks.length === 0) fail('Unexpected "}"', line)
      endStatement()
      blocks.pop()
      push('}')
      continue
    } else if (nested.length === 0 && text === ';') {
      // Outside a block a stray ";" would become part of the next selector.
      if (blocks.length === 0 && !first()) fail('Unexpected ";"', line)
      endStatement()
      continue
    }
    statement.push(token)
  }

  if (nested.length > 0) fail(`Unclosed "${nested.at(-1).text}"`, nested.at(-1).line)
  if (blocks.length > 0) fail('Unclosed "{"', blocks.at(-1))
  endStatement()
  return lines.join('\n')
}
