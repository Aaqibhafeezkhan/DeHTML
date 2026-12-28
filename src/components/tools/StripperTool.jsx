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
    // Keep ID lookup local to this input, including forward references.
    const elementsById = new Map();
    if (temp.querySelector('[aria-labelledby]')) {
      temp.querySelectorAll('[id]').forEach(element => {
        if (element.id && !elementsById.has(element.id)) elementsById.set(element.id, element);
      });
    }
    const emittedLabels = new WeakSet();
    const append = (text, preserve) => {
      if (!text) return;
      const last = runs.at(-1);
      if (last?.preserve === preserve) last.text += text;
      else runs.push({ text, preserve });
    };
    const labelText = node => {
      if (node.nodeType === Node.TEXT_NODE) return node.nodeValue;
      if (node.nodeType !== Node.ELEMENT_NODE || node.localName === 'script' || node.localName === 'style') return '';
      if (node.nodeName === 'BR') return ' ';
      if (node.nodeName === 'IMG') return node.getAttribute('alt') || node.getAttribute('aria-label') || '';
      const content = Array.from(node.childNodes, labelText).join('');
      return content.trim() ? content : node.getAttribute('aria-label') || content;
    };
    // Counts the items of a list and returns the text in front of each one.
    const createMarker = (list, depth) => {
      const indent = '  '.repeat(depth);
      if (list.nodeName === 'UL') return () => indent + '- ';
      const step = list.hasAttribute('reversed') ? -1 : 1;
      const items = [...list.children].filter(child => child.nodeName === 'LI').length;
      const start = Number.parseInt(list.getAttribute('start'), 10);
      let next = Number.isNaN(start) ? (step < 0 ? items : 1) : start;
      return item => {
        const value = Number.parseInt(item.getAttribute('value'), 10);
        const number = Number.isNaN(value) ? next : value;
        next = number + step;
        return indent + number + '. ';
      };
    };
    const extract = (node, inWhitespaceSensitive = false, listDepth = 0, marker = null) => {
      if (node.nodeType === Node.TEXT_NODE) {
        append(node.nodeValue, inWhitespaceSensitive);
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE && node.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) return;
      if (node.localName === 'script' || node.localName === 'style' || emittedLabels.has(node)) return;
      if (node.nodeName === 'BR') {
        append('\n', inWhitespaceSensitive);
        return;
      }
      if (node.nodeName === 'IMG') {
        const alt = node.getAttribute('alt');
        if (alt?.trim()) {
          append(alt, inWhitespaceSensitive);
          if (elementsById.get(node.id) === node) emittedLabels.add(node);
          return;
        }
      }
      const block = !inWhitespaceSensitive && blockElements.has(node.nodeName);
      const preserve = inWhitespaceSensitive || whitespaceSensitive.has(node.nodeName);
      const cell = !inWhitespaceSensitive && (node.nodeName === 'TD' || node.nodeName === 'TH');
      if (block) append('\n', false);
      if (block && marker && node.nodeName === 'LI') append(marker(node), 'marker');
      const isList = node.nodeName === 'UL' || node.nodeName === 'OL';
      const childMarker = isList ? createMarker(node, listDepth) : null;
      const href = includeLinks && node.nodeName === 'A' ? node.getAttribute('href')?.trim() : '';
      const start = runs.length;
      const offset = runs.at(-1)?.text.length ?? 0;
      const extractedText = () => runs.slice(Math.max(0, start - 1)).map(run => run.text).join('').slice(offset).trim();
      const childDepth = isList ? listDepth + 1 : listDepth;
      node.childNodes.forEach(child => extract(child, preserve, childDepth, childMarker));
      const labelledBy = node.getAttribute?.('aria-labelledby')?.trim();
      const accessibleName = node.getAttribute?.('aria-label')?.trim();
      const isLabel = elementsById.get(node.id) === node;
      if (labelledBy || accessibleName || href || isLabel) {
        let text = extractedText();
        let hasLabel = false;
        if (labelledBy && !text) {
          const labels = [];
          for (const id of new Set(labelledBy.split(/\s+/))) {
            const element = elementsById.get(id);
            if (!element || element === node || element.contains(node)) continue;
            if (emittedLabels.has(element)) {
              hasLabel = true;
              continue;
            }
            const label = labelText(element).replace(/\s+/g, ' ').trim();
            if (!label) continue;
            labels.push(label);
            emittedLabels.add(element);
          }
          text = labels.join(' ');
          if (text) append(text, preserve);
        }
        if (accessibleName && !text && !hasLabel) {
          text = accessibleName.replace(/\s+/g, ' ');
          append(text, inWhitespaceSensitive);
        }
        if (href) {
          if (!text) append(href, preserve);
          else if (text !== href) append(' (' + href + ')', preserve);
        }
        if (isLabel && text) emittedLabels.add(node);
      }
      if (cell) append('\t', false);
      if (block) append('\n', false);
    };
    extract(temp);
    // Normalize only ordinary text; global trimming would erase actual content at the edges.
    return runs.map(({ text, preserve }, index) => {
      const next = runs[index + 1];
      if (preserve === 'marker') return next && (next.text.trim() || !next.text.includes('\n')) ? text : text.trimEnd();
      if (preserve) return text;
      let normalized = text.replace(/[ \t]*\n[ \t]*/g, '\n').replace(/\n{2,}/g, '\n');
      // An item starts right after its marker, but an empty item still ends its line.
      if (index === 0 || (runs[index - 1].preserve === 'marker' && normalized.trim())) normalized = normalized.trimStart();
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
