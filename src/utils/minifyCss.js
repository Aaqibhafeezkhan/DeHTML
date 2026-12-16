const quotedStringOrComment = /"(?:\\[\s\S]|[^"\\])*(?:"|\\?$)|'(?:\\[\s\S]|[^'\\])*(?:'|\\?$)|\/\*[\s\S]*?\*\//g

// Tracks whether the scan is inside a declaration block, so a ':' can be told
// apart: in a selector, whitespace before it can be a descendant combinator
// (".card :hover"), while in a declaration it is only formatting ("color: red").
function createContext() {
  const blocks = [] // prelude of each open block, e.g. '.card' or '@media screen'
  let parens = 0
  let prelude = ''
  let declaration = false
  const inDeclarationBlock = () => blocks.length > 0 && (!blocks.at(-1).startsWith('@') || /^@(font-face|page)\b/.test(blocks.at(-1)))
  return {
    enter(ch) {
      if (ch === '(') parens += 1
      else if (ch === ')') parens = Math.max(0, parens - 1)
      else if (parens > 0) return
      else if (ch === '{') {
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
      } else if (!inDeclarationBlock() && /[\s>+~,]/.test(ch)) prelude += ' '
      else prelude += ch
    },
    colon(after) {
      if (parens > 0) return true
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

function compactFormatting(css, context) {
  const text = css.replace(/\s+/g, ' ')
  let output = ''
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]
    if (ch === ':') {
      if (context.colon(text.slice(i + 1))) {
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

  for (const { 0: token, index } of css.matchAll(quotedStringOrComment)) {
    outside += css.slice(cursor, index)
    cursor = index + token.length
    if (token.startsWith('/*')) continue

    output += compactFormatting(outside, context) + token
    outside = ''
  }

  // Trim only outside formatting; an unfinished string can end in spaces.
  return (output + compactFormatting(outside + css.slice(cursor), context).trimEnd()).trimStart()
}
