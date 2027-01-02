const quotedStringOrComment = /"(?:\\[\s\S]|[^"\\])*(?:"|\\?$)|'(?:\\[\s\S]|[^'\\])*(?:'|\\?$)|\/\*[\s\S]*?\*\//g
const sourceMapDirective = /^\/\*[@#]\s*sourceMappingURL=\S*\s*\*\/$/
const isRetainedComment = comment => comment.startsWith('/*!') || sourceMapDirective.test(comment)

// Punctuation that cannot merge with a neighbouring token once a comment is removed.
const commentLeftBoundary = new Set(['(', ')', '[', ']', '{', '}', ',', ':', ';', '"', "'"])
const commentRightBoundary = new Set([')', ']', '}', '{', '[', ',', ':', ';', '"', "'"])
function commentJoinsTokens(css, index, length) {
  const before = css[index - 1]
  const after = css[index + length]
  if (before === undefined || after === undefined) return false
  if (/\s/.test(before) || /\s/.test(after)) return false
  return !commentLeftBoundary.has(before) && !commentRightBoundary.has(after)
}

// An escape is a single token, so an escaped delimiter ("\}", "\;") is not CSS structure. The
// escaped space in "\ ", or the one that ends a hex escape ("\26 "), is not formatting either.
const escape = /\\(?:[\da-f]{1,6}(?:\r\n|\s)?|[\s\S])/
const escapeAt = new RegExp(escape, 'iy')
const escapeOrWhitespace = new RegExp(`${escape.source}|\\s+`, 'gi')
// Whether a '{' comes before the next ';' or '}', and which of the three comes first.
const opensBlock = /^(?:\\[\s\S]|[^;{}\\])*\{/
const firstBoundary = css => css.match(/\\[\s\S]|[;{}]/g)?.find(token => token.length === 1)
// The parts of a stylesheet that matter for finding where declarations start.
const stylesheetPart = [
  quotedStringOrComment, escape, /[{};]/, /\s+/, /[^\s{};"'\\/]+|\//,
].map(part => part.source).join('|')
// A custom property name with its ':'. Only whitespace and comments can be in between.
// The space after a hex escape such as '\26 ' belongs to the name.
const customPropertyStart = /(--(?:[-\w\u0080-\uffff]|\\[^\r\n\f]|(?<=\\[\da-f]{1,6})\s)*)((?:\s|\/\*(?:[^*]|\*(?!\/))*\*\/)*):/iy
// The parts of a custom property value. An unquoted url() is a single token.
const valuePart = [
  quotedStringOrComment, /(?<![-\w\\])url\((?!\s*["'])(?:\\[\s\S]|[^)\\])*\)/, escape, /\s+/, /[\s\S]/,
].map(part => part.source).join('|')
const closers = { '{': '}', '(': ')', '[': ']' }

// Reads the value of a custom property from its ':' to the ';' or '}' that ends it.
// The value can hold any tokens, and what they mean is not known here. So whitespace
// only gets shorter, and a comment that separates two tokens leaves something behind.
function readCustomPropertyValue(css, start) {
  const pattern = new RegExp(valuePart, 'gi')
  pattern.lastIndex = start
  const open = []
  let value = ''
  let last = ''
  let space = false
  let comment = false
  let end = css.length

  for (let match; (match = pattern.exec(css)); ) {
    const token = match[0]
    if (open.length === 0 && (token === ';' || token === '}')) {
      end = match.index
      break
    }
    if (/^\s/.test(token)) {
      space = true
      continue
    }
    if (token.startsWith('/*') && !isRetainedComment(token)) {
      comment = true
      continue
    }

    if (space && value) value += ' '
    else if (comment && value && !'{}[](),:;'.includes(last) && !'{}[]),:;'.includes(token)) value += '/**/'
    space = false
    comment = false
    value += token
    last = token
    if (Object.hasOwn(closers, token)) open.push(closers[token])
    else if (token === open.at(-1)) open.pop()
  }
  return { value, end }
}

// Tracks whether the scan is inside a declaration block, so a ':' can be told
// apart: in a selector, whitespace before it can be a descendant combinator
// (".card :hover"), while in a declaration it is only formatting ("color: red").
function createContext() {
  const blocks = [] // prelude of each open block, e.g. '.card' or '@media screen'
  const parens = [] // kind of each open parenthesis: 'selector', 'condition' or 'value'
  let prelude = ''
  let declaration = false
  const inDeclarationBlock = () => {
    const block = blocks.at(-1)
    if (block === undefined) return false
    return !block.startsWith('@') || /^@(font-face|page)\b/.test(block) || /^@property\s/i.test(block)
  }
  const inAtRulePrelude = () => prelude.trim().startsWith('@')
  // Parentheses hold selectors when opened by a functional pseudo-class in a
  // selector (":is(", ":not(", ":has(", ":nth-child(2n of S)"), by the
  // selector() function of @supports, or by @scope. Otherwise they hold an
  // at-rule condition ("@media (min-width: 600px)") or a declaration value.
  const parenKind = () => {
    const outer = parens.at(-1)
    if (/selector\($/i.test(prelude.trimEnd() + '(') && (outer === 'condition' || (!outer && inAtRulePrelude()))) return 'selector'
    if (outer) return outer
    if (inAtRulePrelude()) return /^@scope\b/i.test(prelude.trim()) ? 'selector' : 'condition'
    if (inDeclarationBlock() && declaration) return 'value'
    return 'selector'
  }
  return {
    enter(ch) {
      if (ch === '(') {
        parens.push(parenKind())
        prelude += ch
        return
      }
      if (ch === ')') {
        parens.pop()
        prelude += ch
        return
      }
      if (ch === '{') {
        blocks.push(prelude.trim())
        prelude = ''
        declaration = false
      } else if (ch === '}') {
        blocks.pop()
        prelude = ''
        declaration = false
      } else if (ch === ';') {
        prelude = ''
        declaration = false
      } else if (!inDeclarationBlock() && parens.length === 0 && /[\s>+~,]/.test(ch)) prelude += ' '
      else prelude += ch
    },
    colon(after) {
      if (parens.length > 0) return parens.at(-1) !== 'selector'
      // Nested CSS puts selectors inside a rule. A ':' there belongs to a
      // selector when the next block boundary opens a nested block ('{').
      if (opensBlock.test(after)) return false
      if (!inDeclarationBlock()) return false
      // The first ':' after a declaration starts separates a property from its value.
      const isValue = !declaration
      declaration = true
      return isValue
    },
    // True when a space between two tight tokens keeps them as the same
    // separate tokens. Selectors stay tight: '.a/**/.b' is '.a.b', while
    // '.a .b' would become a descendant combinator.
    separatesTokens(after) {
      if (parens.length > 0) return parens.at(-1) !== 'selector'
      if (inAtRulePrelude()) return true
      if (blocks.length === 0) return false
      if (!inDeclarationBlock()) return false
      if (declaration) return true
      // A nested selector inside a rule looks like a property name until
      // the '{' that opens its block shows up.
      return !opensBlock.test(after)
    },
  }
}

function compactFormatting(css, context, nextBoundary = '') {
  const text = css.replace(escapeOrWhitespace, token => (token.startsWith('\\') ? token : ' '))
  let output = ''
  let escapeEnd = 0
  const trimSpace = () => {
    if (output.length > escapeEnd) output = output.replace(/ $/, '')
  }
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]
    escapeAt.lastIndex = i
    const escaped = escapeAt.exec(text)?.[0]
    if (escaped) {
      output += escaped
      escapeEnd = output.length
      i += escaped.length - 1
      continue
    }
    if (ch === ':') {
      if (context.colon(text.slice(i + 1) + nextBoundary)) {
        trimSpace()
        output += ':'
        while (text[i + 1] === ' ') i += 1
      } else {
        output += ':'
      }
      continue
    }
    if ('{};,'.includes(ch)) {
      trimSpace()
      output += ch
      while (text[i + 1] === ' ') i += 1
      context.enter(ch)
      continue
    }
    output += ch
    context.enter(ch)
  }
  return output
}

export function minifyCss(css) {
  let output = ''
  let outside = ''
  let cursor = 0
  const context = createContext()
  const retainedChunks = []

  function flush(text) {
    // A retained comment is opaque to CSS context. Look across it for the
    // next delimiter so formatting before it still knows a nested selector
    // from a declaration. Stop at the next quoted token as before.
    let nextBoundary = firstBoundary(text) ?? ''
    for (let i = retainedChunks.length - 1; i >= 0; i -= 1) {
      const chunk = retainedChunks[i]
      chunk.nextBoundary = nextBoundary
      nextBoundary = firstBoundary(chunk.text) ?? nextBoundary
    }
    for (const chunk of retainedChunks) {
      output += compactFormatting(chunk.text, context, chunk.nextBoundary) + chunk.token
    }
    retainedChunks.length = 0
    return compactFormatting(text, context)
  }

  const pattern = new RegExp(stylesheetPart, 'gi')
  let startsDeclaration = true
  for (let match; (match = pattern.exec(css)); ) {
    const { 0: token, index } = match
    const isComment = token.startsWith('/*')
    customPropertyStart.lastIndex = index
    const property = startsDeclaration && customPropertyStart.exec(css)
    if (property) {
      const [start, name, gap] = property
      const { value, end } = readCustomPropertyValue(css, index + start.length)
      const beforeName = flush(outside + css.slice(cursor, index))
      const comments = (gap.match(quotedStringOrComment) ?? []).filter(isRetainedComment).join('')
      output += `${beforeName}${name}${comments}:${value}`
      outside = ''
      cursor = end
      pattern.lastIndex = end
      continue
    }
    if (!isComment && !/^\s/.test(token)) startsDeclaration = /^[{};]$/.test(token)
    if (!isComment && !/^["']/.test(token)) continue

    outside += css.slice(cursor, index)
    cursor = index + token.length
    if (isComment) {
      if (isRetainedComment(token)) {
        retainedChunks.push({ text: outside, token })
        outside = ''
      } else if (commentJoinsTokens(css, index, token.length)) {
        // A removed comment separates the tokens around it. Keep one space
        // where dropping it would join them into a different token.
        const beforeComment = flush(outside)
        output += beforeComment
        outside = ''
        if (context.separatesTokens(css.slice(cursor)) && !/\s$/.test(output)) outside = ' '
      }
      continue
    }

    const beforeToken = flush(outside)
    output += beforeToken + token
    outside = ''
  }

  // Trim only outside formatting; an unfinished string can end in spaces.
  const tail = flush(outside + css.slice(cursor))
  return (output + tail.trimEnd()).trimStart()
}
