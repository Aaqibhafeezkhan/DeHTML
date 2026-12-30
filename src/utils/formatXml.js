const XML_SPACE = 'xml:space';

function findMarkupEnd(source, start, terminator) {
  const end = source.indexOf(terminator, start);
  if (end < 0) throw new Error(`Unterminated ${terminator} declaration.`);
  return end + terminator.length;
}

function readTag(source, start) {
  let quote = null;
  for (let index = start + 1; index < source.length; index += 1) {
    const char = source[index];
    if (quote) {
      if (char === quote) quote = null;
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === '>') {
      return index + 1;
    }
  }
  throw new Error('Unterminated tag.');
}

function readDoctype(source, start) {
  let quote = null;
  let subsetDepth = 0;
  for (let index = start + 9; index < source.length; index += 1) {
    const char = source[index];
    if (quote) {
      if (char === quote) quote = null;
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === '[') {
      subsetDepth += 1;
    } else if (char === ']') {
      subsetDepth = Math.max(0, subsetDepth - 1);
    } else if (char === '>' && subsetDepth === 0) {
      return index + 1;
    }
  }
  throw new Error('Unterminated DOCTYPE declaration.');
}

function readToken(source, start) {
  if (source.startsWith('<!--', start)) return findMarkupEnd(source, start + 4, '-->');
  if (source.startsWith('<![CDATA[', start)) return findMarkupEnd(source, start + 9, ']]>');
  if (source.startsWith('<?', start)) return findMarkupEnd(source, start + 2, '?>');
  if (/^<!DOCTYPE\b/i.test(source.slice(start))) return readDoctype(source, start);
  if (source.startsWith('<!', start)) throw new Error('Unsupported XML declaration.');
  return readTag(source, start);
}

const isName = value => /^[\p{L}_:][\p{L}\p{N}_.:\-\u00B7]*$/u.test(value);

function validateReferences(value) {
  if (/(^|[^&])&(?!#(?:\d+|x[\da-f]+);|[\w.:-]+;)/i.test(value)) {
    throw new Error('Invalid or unterminated entity reference.');
  }
}

function parseStartTag(token) {
  const match = token.match(/^<([^\s/>]+)([\s\S]*)>$/);
  if (!match || !isName(match[1])) throw new Error('Invalid start tag.');
  const name = match[1];
  let rest = match[2];
  const selfClosing = /\/\s*$/.test(rest);
  if (selfClosing) rest = rest.replace(/\/\s*$/, '');
  const attributes = new Map();
  let index = 0;

  while (index < rest.length) {
    while (/\s/.test(rest[index] || '')) index += 1;
    if (index >= rest.length) break;
    const start = index;
    while (index < rest.length && !/[\s=]/.test(rest[index])) index += 1;
    const attribute = rest.slice(start, index);
    if (!isName(attribute) || attributes.has(attribute)) throw new Error(`Invalid or duplicate attribute on <${name}>.`);
    while (/\s/.test(rest[index] || '')) index += 1;
    if (rest[index] !== '=') throw new Error(`Attribute ${attribute} must have a quoted value.`);
    index += 1;
    while (/\s/.test(rest[index] || '')) index += 1;
    const quote = rest[index];
    if (quote !== '"' && quote !== "'") throw new Error(`Attribute ${attribute} must have a quoted value.`);
    index += 1;
    const valueStart = index;
    while (index < rest.length && rest[index] !== quote) {
      if (rest[index] === '<') throw new Error(`Attribute ${attribute} contains an unescaped < character.`);
      index += 1;
    }
    if (index >= rest.length) throw new Error(`Unterminated value for attribute ${attribute}.`);
    const value = rest.slice(valueStart, index);
    validateReferences(value);
    attributes.set(attribute, value);
    index += 1;
  }

  return { name, attributes, selfClosing };
}

function parseXml(source) {
  const document = { type: 'document', children: [] };
  const stack = [document];
  let rootCount = 0;
  let seenRoot = false;
  let seenDoctype = false;
  let tokenIndex = 0;

  while (tokenIndex < source.length) {
    const start = source.indexOf('<', tokenIndex);
    if (start < 0) {
      const text = source.slice(tokenIndex);
      validateReferences(text);
      if (stack.length === 1 && text.trim()) throw new Error('Text is not allowed outside the document element.');
      if (text) stack.at(-1).children.push({ type: 'text', value: text });
      break;
    }

    if (start > tokenIndex) {
      const text = source.slice(tokenIndex, start);
      validateReferences(text);
      if (stack.length === 1 && text.trim()) throw new Error('Text is not allowed outside the document element.');
      if (text) stack.at(-1).children.push({ type: 'text', value: text });
    }

    const end = readToken(source, start);
    const token = source.slice(start, end);

    if (token.startsWith('<!--')) {
      if (token.slice(4, -3).includes('--')) throw new Error('XML comments cannot contain --.');
      stack.at(-1).children.push({ type: 'comment', raw: token });
    } else if (token.startsWith('<![CDATA[')) {
      if (stack.length === 1) throw new Error('CDATA sections must be inside the document element.');
      stack.at(-1).children.push({ type: 'cdata', raw: token });
    } else if (token.startsWith('<?')) {
      if (/^<\?xml\b/i.test(token) && (document.children.length || seenRoot)) {
        throw new Error('The XML declaration must appear at the start of the document.');
      }
      stack.at(-1).children.push({ type: 'processing', raw: token });
    } else if (/^<!DOCTYPE\b/i.test(token)) {
      if (seenDoctype || seenRoot || stack.length !== 1) throw new Error('DOCTYPE must appear once before the document element.');
      seenDoctype = true;
      stack.at(-1).children.push({ type: 'doctype', raw: token });
    } else if (token.startsWith('</')) {
      const closing = token.match(/^<\/([^\s>]+)\s*>$/);
      if (!closing || !isName(closing[1])) throw new Error('Invalid closing tag.');
      const current = stack.at(-1);
      if (current.type !== 'element' || current.name !== closing[1]) {
        throw new Error(`Mismatched closing tag: ${token}`);
      }
      current.close = token;
      stack.pop();
    } else {
      const parsed = parseStartTag(token);
      if (stack.length === 1) {
        rootCount += 1;
        seenRoot = true;
        if (rootCount > 1) throw new Error('XML must contain exactly one document element.');
      }
      const element = { type: 'element', name: parsed.name, open: token, close: null, selfClosing: parsed.selfClosing, attributes: parsed.attributes, children: [] };
      stack.at(-1).children.push(element);
      if (!parsed.selfClosing) stack.push(element);
    }

    tokenIndex = end;
  }

  if (stack.length !== 1) throw new Error(`Unclosed element: <${stack.at(-1).name}>.`);
  if (rootCount !== 1) throw new Error('XML must contain exactly one document element.');
  return document;
}

function renderRaw(node) {
  if (node.type !== 'element') return node.raw ?? node.value;
  if (node.selfClosing) return node.open;
  return node.open + node.children.map(renderRaw).join('') + node.close;
}

function renderNode(node, depth, indentUnit, inheritedPreserve = false) {
  const indent = indentUnit.repeat(depth);
  if (node.type !== 'element') return indent + (node.raw ?? node.value);
  if (node.selfClosing) return indent + node.open;

  const space = node.attributes.get(XML_SPACE);
  const preserve = space === 'preserve' || (space !== 'default' && inheritedPreserve);
  if (preserve) return indent + renderRaw(node);

  const structural = node.children.some(child => ['element', 'comment', 'processing'].includes(child.type));
  const meaningfulText = node.children.some(child =>
    (child.type === 'text' && child.value.trim() !== '') || child.type === 'cdata'
  );
  if (!structural || meaningfulText) return indent + renderRaw(node);

  const children = node.children.filter(child => !(child.type === 'text' && !child.value.trim()));
  if (!children.length) return indent + node.open + node.close;
  return [
    indent + node.open,
    ...children.map(child => renderNode(child, depth + 1, indentUnit, preserve)),
    indent + node.close,
  ].join('\n');
}

export function formatXml(source, indentUnit = '  ') {
  const input = String(source);
  const declaration = input.match(/^\uFEFF?\s*(<\?xml\s+[^?]*\?>)/i);
  const prefix = declaration?.[1] ?? '';
  const body = declaration ? input.slice(declaration[0].length) : input.replace(/^\uFEFF/, '');
  const document = parseXml(body);
  const nodes = document.children.filter(node => !(node.type === 'text' && !node.value.trim()));
  const formatted = nodes.map(node => renderNode(node, 0, indentUnit)).join('\n');
  return [prefix, formatted].filter(Boolean).join('\n');
}
