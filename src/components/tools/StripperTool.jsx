import React, { useState } from 'react';
import { useToast } from '../../context/ToastContext';
import { downloadTextFile } from '../../utils/downloadText';
import styles from './ToolLayout.module.css';

const StripperTool = ({ input, setInput, output, setOutput }) => {
  const { addToast } = useToast();
  const [isStripping, setIsStripping] = useState(false);
  const stripHtml = html => {
    const temp = document.createElement('div');
    temp.innerHTML = html;
    const blockElements = new Set(['ADDRESS','ARTICLE','ASIDE','BLOCKQUOTE','DIV','DL','DT','DD','FIGURE','FOOTER','H1','H2','H3','H4','H5','H6','HEADER','LI','MAIN','OL','P','PRE','SECTION','TABLE','TR','UL']);
    const extract = node => {
      if (node.nodeType === Node.TEXT_NODE) return node.nodeValue || '';
      if (node.nodeType !== Node.ELEMENT_NODE && node.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) return '';
      if (node.nodeName === 'BR') return '\n';
      const content = Array.from(node.childNodes, extract).join('');
      return blockElements.has(node.nodeName) ? `\n${content}\n` : content;
    };
    return extract(temp).replace(/[ \t]*\n[ \t]*/g, '\n').replace(/\n{2,}/g, '\n').trim();
  };
  const handleStrip = () => {
    if (!input.trim()) { addToast('Please enter some HTML text to strip.', 'error'); return; }
    setIsStripping(true);
    setTimeout(() => {
      const stripped = stripHtml(input);
      setOutput(stripped);
      setIsStripping(false);
      addToast('HTML tags stripped successfully!', 'success');
    }, 300);
  };
  const handleCopy = async () => {
    if (!output.trim()) { addToast('No text to copy!', 'error'); return; }
    try { await navigator.clipboard.writeText(output); addToast('Text copied to clipboard!', 'success'); }
    catch { addToast('Failed to copy text. Please try again.', 'error'); }
  };
  const handleDownload = () => {
    if (downloadTextFile(output, 'stripped.txt')) addToast('Plain text downloaded.', 'success');
    else addToast('There is no output to download.', 'warning');
  };
  const handleReset = () => { setInput(''); setOutput(''); addToast('Text areas cleared!', 'success'); };
  return (
    <div className={styles.container}>
      <div className={styles.editorGrid}>
        <div className={styles.inputGroup}>
          <label className={styles.label} htmlFor="stripper-input">Input HTML:</label>
          <textarea id="stripper-input" value={input} onChange={e => setInput(e.target.value)} placeholder="Paste your HTML here..." className={styles.textarea} />
        </div>
        <div className={styles.inputGroup}>
          <label className={styles.label} htmlFor="stripper-output">Plain Text Output:</label>
          <textarea id="stripper-output" value={output} readOnly placeholder="Stripped text will appear here..." className={styles.textarea} />
        </div>
      </div>
      <div className={styles.actions}>
        <button onClick={handleStrip} disabled={isStripping} className={styles.btnPrimary}>{isStripping ? 'Stripping...' : 'Strip HTML Tags'}</button>
        <button onClick={handleCopy} className={styles.btnSecondary}>Copy</button>
        <button onClick={handleReset} className={styles.btnOutline}>Reset</button>
        <button onClick={handleDownload} disabled={!output} className={styles.btnSecondary}>Download</button>
      </div>
    </div>
  );
};

export default StripperTool;
