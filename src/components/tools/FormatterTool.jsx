import React, { useState } from 'react';
import { useToast } from '../../context/ToastContext';
import { downloadTextFile } from '../../utils/downloadText';
import { formatCss } from '../../utils/formatCss';
import { formatJson } from '../../utils/formatJson';
import { formatXml } from '../../utils/formatXml';
import { wrapStartTag } from '../../utils/wrapStartTag';
import styles from './ToolLayout.module.css';

// Elements that hold text only: tag-looking sequences inside them are content, not
// markup. noscript is missing because it holds markup when scripts are off.
const rawTextTag = /^<(script|style|title|textarea|xmp|iframe|noembed|noframes|plaintext)(?=[\t\n\f\r />])/i;
// A new line next to these would add a space to the page.
const inlineRawTextElements = new Set(['iframe', 'noembed', 'noframes']);
const getRawTextTag = token => token.match(rawTextTag)?.[1].toLowerCase();

const isCdata = token => token.startsWith('<![CDATA[');

function getFormatTokens(html) {
  const pattern = /<!--[\s\S]*?-->|<![^>]*>|<\/?[a-z](?:"[^"]*"|'[^']*'|[^"'<>])*>|[^<]+|</gi;
  const tokens = [];
  const namespaceStack = [{ tag: null, namespace: 'html' }];
  const namespace = () => namespaceStack.at(-1).namespace;
  const updateNamespace = token => {
    if (token.startsWith('</')) {
      const closing = token.match(/^<\/\s*([a-z][\w:-]*)/i);
      if (!closing) return;
      const name = closing[1].toLowerCase();
      for (let index = namespaceStack.length - 1; index > 0; index -= 1) {
        if (namespaceStack[index].tag === name) {
          namespaceStack.length = index;
          break;
        }
      }
      return;
    }
    if (!token.startsWith('<') || token.startsWith('<!') || token.startsWith('<?')) return;
    const opening = token.match(/^<([a-z][\w:-]*)/i);
    if (!opening || /\/\s*>$/.test(token)) return;
    const name = opening[1].toLowerCase();
    if (namespace() === 'html' && voidElements.has(name)) return;
    let childNamespace = namespace();
    if (childNamespace === 'html' && name === 'svg') childNamespace = 'svg';
    else if (childNamespace === 'html' && name === 'math') childNamespace = 'math';
    else if (childNamespace === 'svg' && name === 'foreignobject') childNamespace = 'html';
    namespaceStack.push({ tag: name, namespace: childNamespace });
  };

  let match;
  while ((match = pattern.exec(html))) {
    if (html.startsWith('<![CDATA[', match.index)) {
      // Only ]]> ends a CDATA section. An unterminated one goes on to the end.
      const close = html.indexOf(']]>', match.index);
      const end = close < 0 ? html.length : close + 3;
      tokens.push(html.slice(match.index, end));
      pattern.lastIndex = end;
      continue;
    }

    const token = match[0];
    const tag = namespace() === 'html' ? getRawTextTag(token) : null;
    if (tag) {
      // A trailing slash does not close HTML raw-text elements; only their own
      // end tag does. Nothing ends plaintext.
      const closing = new RegExp('</' + tag + '(?=[\\t\\n\\f\\r />])', 'gi');
      closing.lastIndex = pattern.lastIndex;
      const close = tag !== 'plaintext' && closing.exec(html) ? html.indexOf('>', closing.lastIndex) : -1;
      const end = close < 0 ? html.length : close + 1;
      tokens.push(html.slice(match.index, end));
      pattern.lastIndex = end;
      continue;
    }

    tokens.push(token);
    updateNamespace(token);
  }
  return tokens;
}

const voidElements = new Set(['area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr']);
const blockElements = new Set([
  'address','article','aside','blockquote','body','caption','dd','details','dialog','div','dl','dt',
  'fieldset','figcaption','figure','footer','form','h1','h2','h3','h4','h5','h6','head','header',
  'hr','html','legend','li','listing','main','menu','nav','ol','p','pre','search','section',
  'summary','table','tbody','td','tfoot','th','thead','tr','ul',
]);
// Start tags that end an open element whose end tag was left out.
const termEnders = new Set(['dt', 'dd']);
const rubyEnders = new Set(['rb', 'rt', 'rtc', 'rp']);
const optionalEndTags = new Map([
  ['li', new Set(['li'])],
  ['dt', termEnders],
  ['dd', termEnders],
  ['option', new Set(['option', 'optgroup'])],
  ['optgroup', new Set(['optgroup'])],
  ['rb', rubyEnders],
  ['rt', rubyEnders],
  ['rp', rubyEnders],
  ['rtc', new Set(['rb', 'rtc', 'rp'])],
  ['p', new Set([
    'address','article','aside','blockquote','center','dd','details','dialog','dir','div','dl','dt',
    'fieldset','figcaption','figure','footer','form','h1','h2','h3','h4','h5','h6','header','hgroup',
    'hr','li','listing','main','menu','nav','ol','p','pre','search','section','summary','table','ul',
  ])],
]);
const inlineVoidElements = new Set(['br','embed','img','input','wbr']);
const preformattedElements = new Set(['pre', 'listing']);
const getClosingTag = token => token.match(/^<\/([a-zA-Z][\w:-]*)/)?.[1].toLowerCase();
const getOpeningTag = token => token.match(/^<([a-zA-Z][\w:-]*)\b(?:"[^"]*"|'[^']*'|[^"'<>])*>$/)?.[1].toLowerCase();
const isInlineElement = tag => !blockElements.has(tag);

// Indexes of start tags without content or an end tag. A trailing slash only counts
// inside svg and math: HTML ignores it elsewhere, so <div/> is an open div.
function getVoidTags(tokens) {
  const voidTags = new Set();
  const roots = [];
  tokens.forEach((token, index) => {
    const closing = getClosingTag(token);
    const opening = getOpeningTag(token);
    if (closing && closing === roots.at(-1)) roots.pop();
    if (!opening) return;

    const isForeign = opening === 'svg' || opening === 'math' || ['svg', 'math'].includes(roots.at(-1));
    if (isForeign ? /\/>$/.test(token) : voidElements.has(opening)) voidTags.add(index);
    else if (['svg', 'math', 'foreignobject'].includes(opening)) roots.push(opening);
  });
  return voidTags;
}

// Adds the end tags that HTML allows to leave out after list items and paragraphs, so
// that nesting can be read from the tokens. Returns their indexes in implied: they are
// never printed. End tags of these elements that have no open element are in stray.
function addOptionalEndTags(source) {
  const voidTags = getVoidTags(source);
  const tokens = [];
  const implied = new Set();
  const stray = new Set();
  const stack = [];

  const closeTo = length => {
    if (stack.length <= length) return;
    // Whitespace in front of the next tag is not part of the element's text.
    const last = tokens.at(-1);
    const text = last.startsWith('<') ? last : last.replace(/[\t\n\f\r ]+$/, '');
    if (text !== last) tokens.pop();
    if (text !== last && text) tokens.push(text);
    while (stack.length > length) {
      implied.add(tokens.length);
      tokens.push(`</${stack.pop()}>`);
    }
    if (text !== last) tokens.push(last.slice(text.length));
  };
  // Only elements with an optional end tag can end here, so the search stops at others.
  const firstOptional = () => {
    let first = stack.length;
    while (first > 0 && optionalEndTags.has(stack[first - 1])) first -= 1;
    return first;
  };

  source.forEach((token, index) => {
    const isContent = getRawTextTag(token) || isCdata(token);
    const closing = isContent ? undefined : getClosingTag(token);
    const opening = isContent ? undefined : getOpeningTag(token);

    if (opening) {
      const first = firstOptional();
      const ended = stack.slice(first).findIndex(tag => optionalEndTags.get(tag).has(opening));
      if (ended >= 0) closeTo(first + ended);
      if (!voidTags.has(index)) stack.push(opening);
    } else if (closing) {
      const open = stack.lastIndexOf(closing);
      if (open < 0) {
        if (optionalEndTags.has(closing)) stray.add(tokens.length);
      } else {
        // The end of an element also ends the list items and paragraphs at its end.
        // An explicit ancestor also ends any trailing optional descendants.
        while (stack.length > open + 1 && optionalEndTags.has(stack.at(-1))) {
          closeTo(stack.length - 1);
        }
        if (open === stack.length - 1) stack.pop();
      }
    }
    tokens.push(token);
  });
  closeTo(firstOptional());
  return { tokens, implied, stray };
}

// Preserve text-bearing containers as source spans. Unknown/custom elements and
// inline void elements participate in inline runs instead of forcing a new line.
function getPreservedSpans(tokens, voidTags) {
  const spans = new Map();
  const makeFrame = (tag, start) => ({
    tag, start, runStart: null, hasText: false, inlineCount: 0, hasStructuralChild: false,
  });
  const root = makeFrame(null, -1);
  const stack = [root];
  const endRun = frame => { frame.runStart = null; };
  const addStructuralChild = frame => {
    frame.hasStructuralChild = true;
    endRun(frame);
  };
  const addInlineChild = (frame, start, end) => {
    frame.inlineCount += 1;
    frame.runStart ??= start;
    spans.set(frame.runStart, end);
  };

  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    const frame = stack.at(-1);

    const rawTag = getRawTextTag(token);
    if (rawTag) {
      if (inlineRawTextElements.has(rawTag)) addInlineChild(frame, index, index);
      else addStructuralChild(frame);
      continue;
    }

    const closing = getClosingTag(token);
    const opening = getOpeningTag(token);

    if (closing) {
      if (frame.tag !== closing) {
        endRun(frame);
        continue;
      }

      stack.pop();
      const inlineOnly = frame.inlineCount > 0 && !frame.hasStructuralChild;
      if (frame.hasText || inlineOnly || preformattedElements.has(closing)) {
        spans.set(frame.start, index);
      }

      const parent = stack.at(-1);
      if (isInlineElement(closing)) addInlineChild(parent, frame.start, index);
      else addStructuralChild(parent);
    } else if (opening) {
      if (voidTags.has(index)) {
        if (inlineVoidElements.has(opening)) addInlineChild(frame, index, index);
        else addStructuralChild(frame);
      } else {
        stack.push(makeFrame(opening, index));
      }
    } else if (!/^<!/.test(token) && /[^\t\n\f\r ]/.test(token)) {
      frame.hasText = true;
      endRun(frame);
    }
  }

  if (root.hasText) spans.set(0, tokens.length - 1);
  for (const frame of stack.slice(1)) {
    if (preformattedElements.has(frame.tag)) spans.set(frame.start, tokens.length - 1);
  }
  return spans;
}

const FormatterTool = () => {
  const { addToast } = useToast();
  const [mode, setMode] = useState('HTML');
  const [error, setError] = useState('');
  const [input, setInput] = useState('');
  const [output, setOutput] = useState('');
  const [indentWidth, setIndentWidth] = useState(2);
  const [maxLineWidth, setMaxLineWidth] = useState(null);

  const indent = depth => indentWidth === 'tabs' ? '\t'.repeat(depth) : ' '.repeat(depth * indentWidth);

  const formatHtml = html => {
    const { tokens, implied, stray } = addOptionalEndTags(getFormatTokens(html));
    const voidTags = getVoidTags(tokens);
    const print = (token, depth) => maxLineWidth === null ? token : wrapStartTag(token, {
      indent: indent(depth), attributeIndent: indent(depth + 1), maxWidth: maxLineWidth,
    });
    // Tags inside preformatted elements are part of the contents that stay as they are.
    const printSpan = (start, end, depth) => {
      let text = '';
      let openPreformatted = 0;
      for (let index = start; index < end; index += 1) {
        if (implied.has(index)) continue;
        const token = tokens[index];
        text += openPreformatted ? token : print(token, depth);
        if (preformattedElements.has(getOpeningTag(token)) && !voidTags.has(index)) openPreformatted += 1;
        else if (openPreformatted && preformattedElements.has(getClosingTag(token))) openPreformatted -= 1;
      }
      return text;
    };
    const preserved = getPreservedSpans(tokens, voidTags);
    const lines = [];
    let depth = 0;
    for (let index = 0; index < tokens.length; index += 1) {
      const token = tokens[index];
      const end = preserved.get(index);
      if (end !== undefined) {
        lines.push(indent(depth) + printSpan(index, end + 1, depth));
        index = end;
        continue;
      }
      if (getRawTextTag(token) || isCdata(token)) {
        lines.push(indent(depth) + print(token, depth));
        continue;
      }
      const closing = getClosingTag(token);
      const opening = getOpeningTag(token);
      if (closing) {
        if (!stray.has(index)) depth = Math.max(0, depth - 1);
        if (!implied.has(index)) lines.push(indent(depth) + token);
        continue;
      }
      if (opening) {
        const isVoid = voidTags.has(index);
        const nextText = tokens[index + 1];
        const nextClosing = tokens[index + 2];
        const closesInline = !isVoid && nextText && !nextText.trim().startsWith('<') && nextClosing && getClosingTag(nextClosing) === opening;
        if (closesInline) { lines.push(indent(depth) + printSpan(index, index + 3, depth)); index += 2; }
        else { lines.push(indent(depth) + print(token, depth)); if (!isVoid) depth += 1; }
        continue;
      }
      if (token.trim()) lines.push(indent(depth) + token.trim());
    }
    return lines.join('\n');
  };

  const changeMode = next => { setMode(next); setOutput(''); setError(''); };

  const handleFormat = () => {
    setError('');
    if (!input.trim()) {
      setOutput('');
      const message = `Please enter some ${mode} to format.`;
      setError(mode === 'JSON' || mode === 'XML' ? message : '');
      addToast(message, 'error');
      return;
    }
    try {
      const formatted = mode === 'CSS'
        ? formatCss(input, indent(1))
        : mode === 'JSON'
          ? formatJson(input, indentWidth)
          : mode === 'XML'
            ? formatXml(input, indentWidth === 'tabs' ? '\t' : ' '.repeat(indentWidth))
            : formatHtml(input);
      setOutput(formatted);
      addToast(`${mode} formatted successfully!`, 'success');
    } catch (failure) {
      setOutput('');
      const message = mode === 'JSON'
        ? `Invalid JSON: ${failure.message}`
        : mode === 'CSS'
          ? `Invalid CSS: ${failure.message}`
          : mode === 'XML'
            ? `Invalid XML: ${failure.message}`
            : 'Error formatting HTML.';
      setError(mode === 'JSON' || mode === 'CSS' || mode === 'XML' ? message : '');
      addToast(message, 'error');
    }
  };
  const handleCopy = async () => {
    if (!output.trim()) { addToast('No text to copy!', 'error'); return; }
    try { await navigator.clipboard.writeText(output); addToast('Text copied to clipboard!', 'success'); }
    catch { addToast('Failed to copy text.', 'error'); }
  };
  const handleDownload = () => {
    if (downloadTextFile(output, `formatted.${mode.toLowerCase()}`)) addToast(`Formatted ${mode} downloaded.`, 'success');
    else addToast('There is no formatted output to download.', 'warning');
  };
  const handleReset = () => { setInput(''); setOutput(''); setError(''); addToast('Text areas cleared!', 'success'); };

  return (
    <div className={styles.container}>
      <fieldset className={styles.indentOptions}>
        <legend className={styles.label}>Language</legend>
        {['HTML', 'CSS', 'JSON', 'XML'].map(language => <label key={language}><input type="radio" name="formatter-mode" checked={mode === language} onChange={() => changeMode(language)} />{language}</label>)}
      </fieldset>
      <div className={styles.editorGrid}>
        <div className={styles.inputGroup}>
          <label className={styles.label} htmlFor="formatter-input">Input {mode}:</label>
          <textarea id="formatter-input" value={input} onChange={e => { setInput(e.target.value); setError(''); setOutput(''); }} aria-invalid={!!error} aria-describedby={error ? 'formatter-error' : undefined} placeholder={`Paste your unformatted ${mode} here...`} className={styles.textarea} />
        </div>
        <div className={styles.inputGroup}>
          <label className={styles.label} htmlFor="formatter-output">Formatted {mode}:</label>
          <textarea id="formatter-output" value={output} readOnly placeholder="Formatted output will appear here..." className={styles.textarea} />
        </div>
      </div>
      {error && <p id="formatter-error" role="alert">{error}</p>}
      <fieldset className={styles.indentOptions}>
        <legend className={styles.label}>Indentation</legend>
        {[2, 4, 'tabs'].map(width => <label key={width}><input type="radio" name="formatter-indent" checked={indentWidth === width} onChange={() => setIndentWidth(width)} />{width === 'tabs' ? 'Tabs' : width + ' spaces'}</label>)}
      </fieldset>
      {mode === 'HTML' && <fieldset className={styles.indentOptions}>
        <legend className={styles.label}>Wrap attributes at width</legend>
        {[null, 80, 100, 120].map(width => <label key={width ?? 'off'}><input type="radio" name="formatter-line-width" checked={maxLineWidth === width} onChange={() => setMaxLineWidth(width)} />{width ?? 'Off'}</label>)}
      </fieldset>}
      <div className={styles.actions}>
        <button onClick={handleFormat} className={styles.btnPrimary}>Format {mode}</button>
        <button onClick={handleCopy} className={styles.btnSecondary}>Copy</button>
        <button onClick={handleReset} className={styles.btnOutline}>Reset</button>
        <button onClick={handleDownload} className={styles.btnSecondary} disabled={!output}>Download</button>
      </div>
    </div>
  );
};

export default FormatterTool;
