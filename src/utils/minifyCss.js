const quotedStringOrComment = /"(?:\\[\s\S]|[^"\\])*(?:"|\\?$)|'(?:\\[\s\S]|[^'\\])*(?:'|\\?$)|\/\*[\s\S]*?\*\//g

function compactFormatting(css) {
  return css.replace(/\s+/g, ' ').replace(/\s*([{}:;,])\s*/g, '$1')
}

export function minifyCss(css) {
  let output = ''
  let outside = ''
  let cursor = 0

  for (const { 0: token, index } of css.matchAll(quotedStringOrComment)) {
    outside += css.slice(cursor, index)
    cursor = index + token.length
    if (token.startsWith('/*')) continue

    output += compactFormatting(outside) + token
    outside = ''
  }

  // Trim only outside formatting; an unfinished string can end in spaces.
  return (output + compactFormatting(outside + css.slice(cursor)).trimEnd()).trimStart()
}
