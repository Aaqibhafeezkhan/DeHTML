import React, { useState } from 'react';
import { useToast } from '../../context/ToastContext';
import { downloadTextFile } from '../../utils/downloadText';
import styles from './ToolLayout.module.css';

function getRawTextTag(token) {
  return token.match(/^<(script|style)(?=[\t\n\f\r />])/i)?.[1].toLowerCase();
}

function getFormatTokens(html) {
  const pattern = /<!--[\s\S]*?-->|<![^>]*>|<(?:script|style)(?=[\t\n\f\r />])(?:"[^"]*"|'[^']*'|[^"'<>])*>|<\/?[a-z][^>]*>|[^<]+|</gi;
  const tokens = [];
  let match;
  while ((match = pattern.exec(html))) {
    const token = match[0];
    const tag = getRawTextTag(token);
    if (!tag) {
      tokens.push(token);
      continue;
    }

    // In HTML, a trailing slash does not close script or style.
    // Do not tokenize or trim JavaScript and CSS as if they were HTML.
    const closing = new RegExp(`</${tag}[\\t\\n\\f\\r ]*>`, 'gi');
    closing.lastIndex = pattern.lastIndex;
    const end = closing.exec(html) ? closing.lastIndex : html.length;
    tokens.push(html.slice(match.index, end));
    pattern.lastIndex = end;
  }
  return tokens;
}

const FormatterTool = () => {
  const { addToast } = useToast();
  const [input, setInput] = useState('');
  const [output, setOutput] = useState('');
  const [indentWidth, setIndentWidth] = useState(2);

  const formatHtml = html => {
    const voidElements = new Set(['area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr']);
    const TOKEN_RE = /<!--[\s\S]*?-->|<![^>]*>|<\/?[a-zA-Z][^>]*>|[^<]+|</g;
    const tokens = html.match(TOKEN_RE) || [];
    const lines = [];
    let depth = 0;
    for (let index = 0; index < tokens.length; index += 1) {
      const token = tokens[index];
      if (getRawTextTag(token)) {
        lines.push(' '.repeat(depth * indentWidth) + token);
        continue;
      }
      const closing = token.match(/^<\/([a-zA-Z][\w:-]*)/);
      const opening = token.match(/^<([a-zA-Z][\w:-]*)\b[^>]*>$/);
      const tagName = (closing?.[1] || opening?.[1] || '').toLowerCase();
      if (closing) { depth = Math.max(0, depth - 1); lines.push(' '.repeat(depth * indentWidth) + token); continue; }
      if (opening) {
        const selfClosing = /\/\s*>$/.test(token);
        const isVoid = voidElements.has(tagName) || selfClosing;
        // Script and style contents are raw text: a '<' or a tag-like string
        // in them is not markup, so everything up to the matching closing
        // tag (or the end of the input) is kept as one text chunk.
        if ((tagName === 'script' || tagName === 'style') && !selfClosing) {
          let raw = '';
          let closeToken = null;
          let j = index + 1;
          const closeRe = new RegExp('</' + tagName + '(?=[\\t\\n\\f\\r />])', 'i');
          for (; j < tokens.length; j += 1) {
            const closeAt = tokens[j].search(closeRe);
            if (closeAt >= 0) {
              raw += tokens[j].slice(0, closeAt);
              const afterClose = tokens[j].slice(closeAt);
              const gt = afterClose.indexOf('>');
              closeToken = afterClose.slice(0, gt + 1);
              const rest = afterClose.slice(gt + 1);
              // Anything after the end tag in this token (a comment token can
              // swallow following markup) goes back through tokenization.
              if (rest) tokens.splice(j + 1, 0, ...(rest.match(TOKEN_RE) || []));
              break;
            }
            raw += tokens[j];
          }
          const at = ' '.repeat(depth * indentWidth);
          // Raw contents are preserved byte-for-byte (blank lines and indentation
          // inside template literals/CSS are content, not formatting): the whole
          // block goes out as one chunk, exactly as it arrived.
          lines.push(at + token + raw + (closeToken ?? ''));
          index = closeToken ? j : tokens.length;
          continue;
        }
        const nextText = tokens[index + 1];
        const nextClosing = tokens[index + 2];
        const closesInline = !isVoid && nextText && !nextText.trim().startsWith('<') && nextClosing && nextClosing.toLowerCase().startsWith('</' + tagName);
        if (closesInline) { lines.push(' '.repeat(depth * indentWidth) + token + nextText + nextClosing); index += 2; }
        else { lines.push(' '.repeat(depth * indentWidth) + token); if (!isVoid) depth += 1; }
        continue;
      }
      if (token.trim()) lines.push(' '.repeat(depth * indentWidth) + token.trim());
    }
    return lines.join('\n');
  };

  const handleFormat = () => {
    if (!input.trim()) { addToast('Please enter some HTML to format.', 'error'); return; }
    try { setOutput(formatHtml(input)); addToast('HTML formatted successfully!', 'success'); }
    catch { addToast('Error formatting HTML.', 'error'); }
  };
  const handleCopy = async () => {
    if (!output.trim()) { addToast('No text to copy!', 'error'); return; }
    try { await navigator.clipboard.writeText(output); addToast('Text copied to clipboard!', 'success'); }
    catch { addToast('Failed to copy text.', 'error'); }
  };
  const handleDownload = () => {
    if (downloadTextFile(output, 'formatted.html')) addToast('Formatted HTML downloaded.', 'success');
    else addToast('There is no formatted output to download.', 'warning');
  };
  const handleReset = () => { setInput(''); setOutput(''); addToast('Text areas cleared!', 'success'); };

  return (
    <div className={styles.container}>
      <div className={styles.editorGrid}>
        <div className={styles.inputGroup}>
          <label className={styles.label} htmlFor="formatter-input">Input HTML:</label>
          <textarea id="formatter-input" value={input} onChange={e => setInput(e.target.value)} placeholder="Paste your unformatted HTML here..." className={styles.textarea} />
        </div>
        <div className={styles.inputGroup}>
          <label className={styles.label} htmlFor="formatter-output">Formatted HTML:</label>
          <textarea id="formatter-output" value={output} readOnly placeholder="Formatted output will appear here..." className={styles.textarea} />
        </div>
      </div>
      <fieldset className={styles.indentOptions}>
        <legend className={styles.label}>Indentation</legend>
        {[2,4].map(width => <label key={width}><input type="radio" name="formatter-indent" checked={indentWidth===width} onChange={()=>setIndentWidth(width)} />{width} spaces</label>)}
      </fieldset>
      <div className={styles.actions}>
        <button onClick={handleFormat} className={styles.btnPrimary}>Format HTML</button>
        <button onClick={handleCopy} className={styles.btnSecondary}>Copy</button>
        <button onClick={handleReset} className={styles.btnOutline}>Reset</button>
        <button onClick={handleDownload} className={styles.btnSecondary} disabled={!output}>Download</button>
      </div>
    </div>
  );
};

export default FormatterTool;
