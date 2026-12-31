import React, { useState } from 'react';
import { useToast } from '../../context/ToastContext';
import { downloadTextFile } from '../../utils/downloadText';
import styles from './ToolLayout.module.css';

const isLineWhitespace = (text) => /^[ \t\r\n]+$/.test(text);

const normalizeLineEndings = (text) => text.replace(/\r\n?/g, '\n');

const encodeHtml = (text, context, numeric) => {
  const div = document.createElement('div');
  div.textContent = text;
  let encoded = div.innerHTML;
  if (context === 'attribute') {
    encoded = encoded.replaceAll('"', '&quot;').replaceAll("'", '&#39;');
  }
  if (numeric) {
    // The browser serializes non-breaking spaces as &nbsp;. Leave C1 controls
    // literal because HTML remaps their numeric references on decode.
    encoded = encoded.replaceAll('&nbsp;', '&#160;')
      .replace(/[\u00a0-\ud7ff\ue000-\u{10ffff}]/gu, char => '&#' + char.codePointAt(0) + ';');
  }
  return encoded;
};

// Textarea selection offsets count CRLF as one character.
const rawOffset = (text, offset) => {
  let raw = 0;
  for (let i = 0; i < offset && raw < text.length; i += 1) {
    if (text[raw] === '\r' && text[raw + 1] === '\n') raw += 1;
    raw += 1;
  }
  return raw;
};

const EncoderTool = () => {
  const { addToast } = useToast();
  const [input, setInput] = useState('');
  const [output, setOutput] = useState('');
  const [mode, setMode] = useState('encode');
  const [context, setContext] = useState('text');
  const [numeric, setNumeric] = useState(false);
  const isUrlComponent = mode.startsWith('url-');
  const isEncoding = mode === 'encode' || mode === 'url-encode';
  const operation = isEncoding ? 'encode' : 'decode';

  const changeMode = (nextMode) => {
    if (nextMode === mode) return;
    setMode(nextMode);
    setOutput('');
  };

  const changeInput = (event) => {
    setInput(event.target.value);
    setOutput('');
  };

  const handlePaste = (event) => {
    const pasted = event.clipboardData.getData('text/plain');
    if (!pasted || !(pasted.includes('\r') || input.includes('\r'))) return;

    const field = event.currentTarget;
    const start = field.selectionStart;
    const end = field.selectionEnd;
    const next = input.slice(0, rawOffset(input, start)) + pasted + input.slice(rawOffset(input, end));
    if (!isLineWhitespace(next)) return;

    event.preventDefault();
    // Set the controlled DOM value through its setter so a later change event
    // does not overwrite the raw line endings with the textarea's normalized text.
    field.value = normalizeLineEndings(next);
    const caret = normalizeLineEndings(input.slice(0, rawOffset(input, start)) + pasted).length;
    field.setSelectionRange(caret, caret);
    setInput(next);
    setOutput('');
  };

  const handleProcess = () => {
    if (!input) { addToast('Please enter some text to process.', 'error'); return; }
    try {
      if (isUrlComponent) {
        setOutput(isEncoding ? encodeURIComponent(input) : decodeURIComponent(input));
      } else if (isLineWhitespace(input)) {
        setOutput(input);
      } else if (mode === 'encode') {
        setOutput(encodeHtml(input, context, numeric));
      } else {
        const div = document.createElement('div');
        div.innerHTML = input;
        setOutput(div.textContent || div.innerText || '');
      }
      addToast(isEncoding ? 'Text encoded successfully!' : 'Text decoded successfully!', 'success');
    } catch {
      setOutput('');
      addToast(isUrlComponent
        ? (isEncoding ? 'Cannot encode URL component: input contains invalid Unicode.' : 'Cannot decode URL component: malformed percent encoding or invalid UTF-8.')
        : 'Error processing text.', 'error');
    }
  };
  const handleCopy = async () => {
    if (!output) { addToast('No text to copy!', 'error'); return; }
    try { await navigator.clipboard.writeText(output); addToast('Text copied to clipboard!', 'success'); }
    catch { addToast('Failed to copy text.', 'error'); }
  };
  const handleReset = () => { setInput(''); setOutput(''); addToast('Text areas cleared!', 'success'); };
  const handleDownload = () => {
    const filename = isUrlComponent ? (isEncoding ? 'encoded.url.txt' : 'decoded.txt') : (isEncoding ? 'encoded.html.txt' : 'decoded.txt');
    if (downloadTextFile(output, filename)) addToast('Output downloaded.', 'success');
    else addToast('There is no output to download.', 'warning');
  };

  return (
    <div className={styles.container}>
      <div className={styles.actions} style={{ marginBottom: '0.5rem' }}>
        <button onClick={() => changeMode('encode')} aria-pressed={mode === 'encode'} className={mode === 'encode' ? styles.btnPrimary : styles.btnSecondary}>Encode HTML Entities</button>
        <button onClick={() => changeMode('decode')} aria-pressed={mode === 'decode'} className={mode === 'decode' ? styles.btnPrimary : styles.btnSecondary}>Decode HTML Entities</button>
        <button onClick={() => changeMode('url-encode')} aria-pressed={mode === 'url-encode'} className={mode === 'url-encode' ? styles.btnPrimary : styles.btnSecondary}>Encode URL Component</button>
        <button onClick={() => changeMode('url-decode')} aria-pressed={mode === 'url-decode'} className={mode === 'url-decode' ? styles.btnPrimary : styles.btnSecondary}>Decode URL Component</button>
      </div>
      {mode === 'encode' && (
        <div className={styles.inputGroup}>
          <div className={styles.indentOptions} style={{ flexWrap: 'wrap' }}>
            <label>
              HTML context
              <select value={context} onChange={e => { setContext(e.target.value); setOutput(''); }}>
                <option value="text">Text</option>
                <option value="attribute">Quoted attribute</option>
              </select>
            </label>
            <label>
              <input type="checkbox" checked={numeric} onChange={e => { setNumeric(e.target.checked); setOutput(''); }} />
              Use numeric references for non-ASCII characters
            </label>
          </div>
          <small>HTML encoding does not sanitize scripts or URLs.</small>
        </div>
      )}
      <div className={styles.editorGrid}>
        <div className={styles.inputGroup}>
          <label className={styles.label} htmlFor="encoder-input">Input Text:</label>
          <textarea id="encoder-input" value={normalizeLineEndings(input)} onChange={changeInput} onPaste={handlePaste} placeholder={`Paste your text to ${operation} here...`} className={styles.textarea} />
        </div>
        <div className={styles.inputGroup}>
          <label className={styles.label} htmlFor="encoder-output">Output Text:</label>
          <textarea id="encoder-output" value={output} readOnly className={styles.textarea} />
        </div>
      </div>
      <div className={styles.actions}>
        <button onClick={handleProcess} className={styles.btnPrimary}>{isEncoding ? 'Encode' : 'Decode'}</button>
        <button onClick={handleCopy} className={styles.btnSecondary}>Copy</button>
        <button onClick={handleReset} className={styles.btnOutline}>Reset</button>
        <button onClick={handleDownload} className={styles.btnSecondary} disabled={!output}>Download</button>
      </div>
    </div>
  );
};

export default EncoderTool;
