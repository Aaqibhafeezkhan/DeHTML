import React, { useEffect, useRef, useState } from 'react';
import { useToast } from '../../context/ToastContext';
import { downloadTextFile } from '../../utils/downloadText';
import styles from './ToolLayout.module.css';

const StripperTool = ({ input, setInput, output, setOutput }) => {
  const { addToast } = useToast();
  const [includeLinks, setIncludeLinks] = useState(false);
  const [isStripping, setIsStripping] = useState(false);
  const stripTimeoutRef = useRef(null);
  const importRef = useRef(0);
  useEffect(() => () => { importRef.current++; clearTimeout(stripTimeoutRef.current); }, []);

  const stripHtml = html => {
    const temp = document.createElement('div');
    temp.innerHTML = html;
    const blockElements = new Set(['ADDRESS','ARTICLE','ASIDE','BLOCKQUOTE','DETAILS','DIALOG','DIV','DL','DT','DD','FIELDSET','FIGURE','FOOTER','FORM','H1','H2','H3','H4','H5','H6','HEADER','LI','MAIN','NAV','OL','P','PRE','SECTION','TABLE','TR','UL']);
    const whitespaceSensitive = new Set(['PRE', 'CODE', 'TEXTAREA']);
    const runs = [];
    const append = (text, preserve) => {
      if (!text) return;
      const last = runs.at(-1);
      if (last?.preserve === preserve) last.text += text;
      else runs.push({ text, preserve });
    };
    const extract = (node, inWhitespaceSensitive = false) => {
      if (node.nodeType === Node.TEXT_NODE) {
        append(node.nodeValue, inWhitespaceSensitive);
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE && node.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) return;
      if (node.localName === 'script' || node.localName === 'style') return;
      if (node.nodeName === 'BR') {
        append('\n', inWhitespaceSensitive);
        return;
      }
      if (node.nodeName === 'IMG') {
        const alt = node.getAttribute('alt');
        if (alt?.trim()) append(alt, inWhitespaceSensitive);
        return;
      }
      const block = !inWhitespaceSensitive && blockElements.has(node.nodeName);
      const preserve = inWhitespaceSensitive || whitespaceSensitive.has(node.nodeName);
      const cell = !inWhitespaceSensitive && (node.nodeName === 'TD' || node.nodeName === 'TH');
      if (block) append('\n', false);
      const href = includeLinks && node.nodeName === 'A' ? node.getAttribute('href')?.trim() : '';
      const start = runs.length;
      const offset = runs.at(-1)?.text.length ?? 0;
      const extractedText = () => runs.slice(Math.max(0, start - 1)).map(run => run.text).join('').slice(offset).trim();
      node.childNodes.forEach(child => extract(child, preserve));
      const accessibleName = node.getAttribute?.('aria-label')?.trim();
      if (accessibleName && !extractedText()) append(accessibleName.replace(/\s+/g, ' '), inWhitespaceSensitive);
      if (href) {
        const label = extractedText();
        if (!label) append(href, preserve);
        else if (label !== href) append(' (' + href + ')', preserve);
      }
      if (cell) append('\t', false);
      if (block) append('\n', false);
    };
    extract(temp);
    // Normalize only ordinary text; global trimming would erase actual content at the edges.
    return runs.map(({ text, preserve }, index) => {
      if (preserve) return text;
      let normalized = text.replace(/[ \t]*\n[ \t]*/g, '\n').replace(/\n{2,}/g, '\n');
      if (index === 0) normalized = normalized.trimStart();
      if (index === runs.length - 1) normalized = normalized.trimEnd();
      return normalized;
    }).join('');
  };
  const handleStrip = () => {
    if (stripTimeoutRef.current !== null) return;
    if (!input.trim()) { addToast('Please enter some HTML text to strip.', 'error'); return; }
    setIsStripping(true);
    stripTimeoutRef.current = setTimeout(() => {
      stripTimeoutRef.current = null;
      const stripped = stripHtml(input);
      setOutput(stripped);
      setIsStripping(false);
      addToast('HTML tags stripped successfully!', 'success');
    }, 300);
  };
  const handleCopy = async () => {
    if (output === '') { addToast('No text to copy!', 'error'); return; }
    try { await navigator.clipboard.writeText(output); addToast('Text copied to clipboard!', 'success'); }
    catch { addToast('Failed to copy text. Please try again.', 'error'); }
  };
  const handleDownload = () => {
    if (downloadTextFile(output, 'stripped.txt')) addToast('Plain text downloaded.', 'success');
    else addToast('There is no output to download.', 'warning');
  };
  const handleImport = async event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const request = ++importRef.current;
    try {
      const html = await file.text();
      if (request === importRef.current) setInput(html);
    } catch {
      if (request === importRef.current) addToast('Failed to read the HTML file.', 'error');
    }
  };
  const handleReset = () => {
    setIncludeLinks(false);
    importRef.current++;
    clearTimeout(stripTimeoutRef.current);
    stripTimeoutRef.current = null;
    setIsStripping(false);
    setInput('');
    setOutput('');
    addToast('Text areas cleared!', 'success');
  };
  return (
    <div className={styles.container}>
      <div className={styles.editorGrid}>
        <div className={styles.inputGroup}>
          <label className={styles.label} htmlFor="stripper-input">Input HTML:</label>
          <label htmlFor="stripper-file">Import HTML file</label>
          <input id="stripper-file" type="file" accept=".html,.htm,text/html" onChange={handleImport} />
          <textarea id="stripper-input" value={input} onChange={e => setInput(e.target.value)} placeholder="Paste your HTML here..." className={styles.textarea} />
        </div>
        <div className={styles.inputGroup}>
          <label className={styles.label} htmlFor="stripper-output">Plain Text Output:</label>
          <textarea id="stripper-output" value={output} readOnly placeholder="Stripped text will appear here..." className={styles.textarea} />
        </div>
      </div>
      <label>
        <input type="checkbox" checked={includeLinks} disabled={isStripping}
          onChange={e => setIncludeLinks(e.target.checked)} /> Include link destinations
      </label>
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
