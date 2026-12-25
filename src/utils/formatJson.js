// Validate with the native strict JSON grammar, then change whitespace only.
// Serializing the parsed value would round large numbers, reorder numeric keys,
// and discard duplicate keys. Keeping source tokens avoids those changes.
export function formatJson(source, indentWidth = 2) {
  JSON.parse(source);
  const tokens = source.match(/"(?:\\\\[\\s\\S]|[^"\\\\])*"|[{}[\\],:]|[^\\s{}[\\],:]+/g);
  const unit = indentWidth === 'tabs' ? '\\t' : ' '.repeat(indentWidth);
  const parts = [];
  let depth = 0;
  const newline = () => parts.push('\\n', unit.repeat(depth));

  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token === '{' || token === '[') {
      parts.push(token);
      if (tokens[index + 1] === (token === '{' ? '}' : ']')) {
        parts.push(tokens[++index]);
      } else {
        depth += 1;
        newline();
      }
    } else if (token === '}' || token === ']') {
      depth -= 1;
      newline();
      parts.push(token);
    } else if (token === ',') {
      parts.push(token);
      newline();
    } else if (token === ':') {
      parts.push(': ');
    } else {
      parts.push(token);
    }
  }
  return parts.join('');
}
