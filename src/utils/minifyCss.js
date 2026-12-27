// Escapes ("\}", "\;") are opaque too, so an escaped delimiter is not read as CSS structure.
const quotedStringOrComment = /"(?:\\[\s\S]|[^"\\])*(?:"|\\?$)|'(?:\\[\s\S]|[^'\\])*(?:'|\\?$)|\/\*[\s\S]*?\*\/|\\[\s\S]/g
const sourceMapDirective = /^\/\*[@#]\s*sourceMappingURL=\S*\s*\*\/$/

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
      if (/^[^;{}]*\{/.test(after)) return false
      if (!inDeclarationBlock()) return false
      // The first ':' after a declaration starts separates a property from its value.
      const isValue = !declaration
      declaration = true
      return isValue
    },
  }
}

function compactFormatting(css, context, nextBoundary = '') {
  const text = css.replace(/\s+/g, ' ')
  let output = ''
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]
    if (ch === ':') {
      if (context.colon(text.slice(i + 1) + nextBoundary)) {
        output = output.replace(/ $/, '')
        output += ':'
        while (text[i + 1] === ' ') i += 1
      } else {
        output += ':'
      }
      continue
    }
    if ('{};,'.includes(ch)) {
      output = output.replace(/ $/, '')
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
    let nextBoundary = text.match(/[;{}]/)?.[0] ?? ''
    for (let i = retainedChunks.length - 1; i >= 0; i -= 1) {
      const chunk = retainedChunks[i]
      chunk.nextBoundary = nextBoundary
      nextBoundary = chunk.text.match(/[;{}]/)?.[0] ?? nextBoundary
    }
    for (const chunk of retainedChunks) {
      output += compactFormatting(chunk.text, context, chunk.nextBoundary) + chunk.token
    }
    retainedChunks.length = 0
    return compactFormatting(text, context)
  }

  for (const { 0: token, index } of css.matchAll(quotedStringOrComment)) {
    outside += css.slice(cursor, index)
    cursor = index + token.length
    if (token.startsWith('/*')) {
      if (token.startsWith('/*!') || sourceMapDirective.test(token)) {
        retainedChunks.push({ text: outside, token })
        outside = ''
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
