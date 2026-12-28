const tabWidth = 4;
const startTag = /^<[a-z](?:"[^"]*"|'[^']*'|[^"'<>])*>/i;
const tagName = /^<[^\t\n\f\r />]+/;
const attribute = /[\t\n\f\r ]*([^\t\n\f\r "'<>/=]+(?:[\t\n\f\r ]*=[\t\n\f\r ]*(?:"[^"]*"|'[^']*'|[^\t\n\f\r "'<>]+))?)/y;
const tagEnd = /([\t\n\f\r ]*)(\/?>)$/y;

// Splits a start tag into its name, attributes and end. Returns null for a tag without
// attributes and for one that is too unusual to take apart safely.
function splitStartTag(tag) {
  const [name] = tag.match(tagName);
  const attributes = [];
  let position = name.length;
  let match;
  attribute.lastIndex = position;
  while ((match = attribute.exec(tag))) {
    attributes.push(match[1]);
    position = attribute.lastIndex;
  }
  tagEnd.lastIndex = position;
  const end = tagEnd.exec(tag);
  if (!attributes.length || !end) return null;
  return { name, attributes, end: end[2], hasSpace: end[1] !== '' };
}

const fits = (text, maxWidth) => text.split('\n').every(
  line => line.replaceAll('\t', ' '.repeat(tabWidth)).length <= maxWidth
);

// Lays out the attributes of the start tag that source begins with: on one line if the
// tag and its indentation fit into maxWidth, otherwise on a line each. Only whitespace
// between attributes changes. Anything after the start tag is returned as it is.
export function wrapStartTag(source, { indent, attributeIndent, maxWidth }) {
  const tag = source.match(startTag)?.[0];
  const parts = tag && splitStartTag(tag);
  if (!parts) return source;

  const { name, attributes, end, hasSpace } = parts;
  // In <a href=b/> the slash belongs to the value. The > stays next to it or apart from
  // it, as in the source, because the formatter reads /> as the end of an SVG element.
  const endsWithSlash = attributes.at(-1).endsWith('/');
  const space = hasSpace && (endsWithSlash || end === '/>') ? ' ' : '';
  const oneLine = [name, ...attributes].join(' ') + space + end;
  const lineBreak = endsWithSlash && !hasSpace ? '' : '\n' + indent;
  const wrapped = fits(indent + oneLine, maxWidth)
    ? oneLine
    : name + attributes.map(text => '\n' + attributeIndent + text).join('') + lineBreak + end;
  return wrapped + source.slice(tag.length);
}
