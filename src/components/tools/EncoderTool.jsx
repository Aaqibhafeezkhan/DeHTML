import React, { useState } from 'react';
import { useToast } from '../../context/ToastContext';
import { downloadTextFile } from '../../utils/downloadText';
import styles from './ToolLayout.module.css';

const isLineWhitespace = (text) => /^[ \t\r\n]+$/.test(text);

const EncoderTool = () => {
  const { addToast } = useToast();
  const [input, setInput] = useState('');
  const [output, setOutput] = useState('');
  const [mode, setMode] = useState('encode');

  const changeMode = (nextMode) => {
    if (nextMode === mode) return;
    setMode(nextMode);
    setOutput('');
  };

  const handlePaste = (event) => {
    const pasted = event.clipboardData.getData('text/plain');
    const field = event.currentTarget;
    // Preserve raw line endings for a whole-field whitespace paste before textarea normalization.
    if (pasted.includes('\r') && isLineWhitespace(pasted) && field.selectionStart === 0 && field.selectionEnd === field.value.length) {
      event.preventDefault();
      setInput(pasted);
    }
  };

  const handleProcess = () => {
    if (!input) { addToast('Please enter some text to process.', 'error'); return; }
    try {
      if (isLineWhitespace(input)) {
        setOutput(input);
      } else {
        const div = document.createElement('div');
        if (mode === 'encode') { div.textContent = input; setOutput(div.innerHTML); }
        else { div.innerHTML = input; setOutput(div.textContent || div.innerText || ''); }
      }
      addToast(mode === 'encode' ? 'Text encoded successfully!' : 'Text decoded successfully!', 'success');
    } catch { addToast('Error processing text.', 'error'); }
  };
  const handleCopy = async () => {
    if (!output) { addToast('No text to copy!', 'error'); return; }
    try { await navigator.clipboard.writeText(output); addToast('Text copied to clipboard!', 'success'); }
    catch { addToast('Failed to copy text.', 'error'); }
  };
  const handleReset = () => { setInput(''); setOutput(''); addToast('Text areas cleared!', 'success'); };
  const handleDownload = () => {
    if (downloadTextFile(output, mode === 'encode' ? 'encoded.html.txt' : 'decoded.txt')) addToast('Output downloaded.', 'success');
    else addToast('There is no output to download.', 'warning');
  };

  return (
    <div className={styles.container}>
      <div className={styles.actions} style={{ marginBottom: '0.5rem' }}>
        <button onClick={() => changeMode('encode')} className={mode === 'encode' ? styles.btnPrimary : styles.btnSecondary}>Encode HTML Entities</button>
        <button onClick={() => changeMode('decode')} className={mode === 'decode' ? styles.btnPrimary : styles.btnSecondary}>Decode HTML Entities</button>
      </div>
      <div className={styles.editorGrid}>
        <div className={styles.inputGroup}>
          <label className={styles.label} htmlFor="encoder-input">Input Text:</label>
          <textarea id="encoder-input" value={input} onChange={e => setInput(e.target.value)} onPaste={handlePaste} placeholder={`Paste your text to ${mode} here...`} className={styles.textarea} />
        </div>
        <div className={styles.inputGroup}>
          <label className={styles.label} htmlFor="encoder-output">Output Text:</label>
          <textarea id="encoder-output" value={output} readOnly className={styles.textarea} />
        </div>
      </div>
      <div className={styles.actions}>
        <button onClick={handleProcess} className={styles.btnPrimary}>{mode === 'encode' ? 'Encode' : 'Decode'}</button>
        <button onClick={handleCopy} className={styles.btnSecondary}>Copy</button>
        <button onClick={handleReset} className={styles.btnOutline}>Reset</button>
        <button onClick={handleDownload} className={styles.btnSecondary} disabled={!output}>Download</button>
      </div>
    </div>
  );
};

export default EncoderTool;
