import React, { useState } from 'react';
import { useToast } from '../../context/ToastContext';
import { buildUnifiedDiff, computeTextDiff, countDiffLines, groupDiffLines, highlightDiffWords } from '../../utils/textTools';
import { downloadTextFile } from '../../utils/downloadText';
import styles from './ToolLayout.module.css';

function formatDiffLine(line) {
  if (line.type === 'eof') return `[${line.text}]`;
  const prefix = line.type === 'added' ? '+ ' : line.type === 'removed' ? '- ' : '  ';
  return prefix + line.text;
}

function getGutterWidth(lines) {
  const largest = lines.reduce((max, line) => Math.max(max, line.originalLine ?? 0, line.modifiedLine ?? 0), 0);
  return `${Math.max(4, String(largest).length)}ch`;
}

function comparisonSummary(lines) {
  if (lines === null) return '';
  const { added, removed, equal } = countDiffLines(lines);
  const outcome = added || removed ? 'Comparison complete.' : 'No changes.';
  return outcome + ' Added: ' + added + ', removed: ' + removed + ', unchanged: ' + equal + '.';
}

function DiffCounts({ lines }) {
  const { added, removed, equal } = countDiffLines(lines);
  return <p style={{ marginBottom: '1rem' }}>Added: {added} | Removed: {removed} | Unchanged: {equal}</p>;
}

function DiffRow({ line }) {
  return (
    <div className={`${styles.diffLine} ${line.type === 'added' ? styles.diffAdded : line.type === 'removed' ? styles.diffRemoved : styles.diffEqual}`}>
      <span className={styles.diffGutter} aria-hidden="true">{line.originalLine}</span>
      <span className={styles.diffGutter} aria-hidden="true">{line.modifiedLine}</span>
      <span className={styles.diffText}>
        {line.parts ? <>
          {line.type === 'added' ? '+ ' : '- '}
          {line.parts.map((part, index) => part.type === 'equal'
            ? part.text
            : <mark className={styles.diffWord} key={index}>{part.text}</mark>)}
        </> : formatDiffLine(line)}
      </span>
    </div>
  );
}

function CollapsedLines({ lines }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <>
      <button type="button" className={styles.diffToggle} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        {expanded ? 'Hide' : 'Show'} {lines.length} unchanged lines
      </button>
      {expanded && lines.map((line, idx) => <DiffRow key={idx} line={line} />)}
    </>
  );
}

const DiffTool = () => {
  const { addToast } = useToast();
  const [text1, setText1] = useState('');
  const [text2, setText2] = useState('');
  const [ignoreWhitespace, setIgnoreWhitespace] = useState(false);
  const [ignoreBlankLines, setIgnoreBlankLines] = useState(false);
  const [highlightWords, setHighlightWords] = useState(false);
  const [comparison, setComparison] = useState(0);
  const [diffResult, setDiffResult] = useState(null);
  const [unifiedDiff, setUnifiedDiff] = useState(null);
  const [summary, setSummary] = useState('');

  const invalidateResult = () => {
    setDiffResult(null);
    setUnifiedDiff(null);
    setSummary('');
  };

  const computeDiff = () => {
    const result = computeTextDiff(text1, text2, ignoreWhitespace, ignoreBlankLines);
    setComparison(previous => previous + 1);
    setDiffResult(result);
    // The patch always describes the exact inputs so it applies to the original file.
    setUnifiedDiff(buildUnifiedDiff(text1, text2));
    const { added, removed, equal } = countDiffLines(result);
    setSummary(added === 0 && removed === 0
      ? `No differences found: ${equal} unchanged.`
      : `Comparison complete: ${added} added, ${removed} removed, ${equal} unchanged.`);
    addToast(result.length ? 'Diff calculated.' : 'No differences found.', 'success');
  };

  const getFormattedDiff = () => (diffResult || []).map(formatDiffLine).join('\n');

  const handleCopy = async () => {
    const content = getFormattedDiff();
    if (!content) return;
    try {
      await navigator.clipboard.writeText(content);
      addToast('Comparison copied to clipboard!', 'success');
    } catch {
      addToast('Failed to copy to clipboard.', 'error');
    }
  };

  const handleDownload = () => {
    const content = getFormattedDiff();
    if (downloadTextFile(content, 'comparison.diff.txt')) addToast('Comparison downloaded.', 'success');
    else addToast('There is no comparison output to download.', 'warning');
  };

  const handleCopyUnified = async () => {
    if (!unifiedDiff) return;
    try {
      await navigator.clipboard.writeText(unifiedDiff);
      addToast('Unified diff copied to clipboard!', 'success');
    } catch {
      addToast('Failed to copy to clipboard.', 'error');
    }
  };

  const handleDownloadUnified = () => {
    if (downloadTextFile(unifiedDiff || '', 'comparison.patch')) addToast('Unified diff downloaded.', 'success');
    else addToast('There is no unified diff to download.', 'warning');
  };

  return (
    <div className={styles.container}>
      <div className={styles.editorGrid}>
        <div className={styles.inputGroup}>
          <label className={styles.label} htmlFor="diff-original">Original Text:</label>
          <textarea id="diff-original" value={text1} onChange={e => { setText1(e.target.value); invalidateResult(); }} placeholder="Paste original text here..." className={styles.textarea} />
        </div>
        <div className={styles.inputGroup}>
          <label className={styles.label} htmlFor="diff-modified">Modified Text:</label>
          <textarea id="diff-modified" value={text2} onChange={e => { setText2(e.target.value); invalidateResult(); }} placeholder="Paste modified text here..." className={styles.textarea} />
        </div>
      </div>
      <label className={styles.label}>
        <input type="checkbox" checked={ignoreWhitespace} onChange={e => { setIgnoreWhitespace(e.target.checked); invalidateResult(); }} />
        Ignore whitespace differences
      </label>
      <label className={styles.label}>
        <input type="checkbox" checked={ignoreBlankLines} onChange={e => { setIgnoreBlankLines(e.target.checked); invalidateResult(); }} />
        Ignore blank lines
      </label>
      <label className={styles.label}>
        <input type="checkbox" checked={highlightWords} onChange={e => setHighlightWords(e.target.checked)} />
        Highlight word changes
      </label>
      <div className={styles.actions}>
        <button onClick={computeDiff} className={styles.btnPrimary}>Compare Texts</button>
        <button onClick={() => { setText1(text2); setText2(text1); invalidateResult(); }} className={styles.btnSecondary}>Swap Texts</button>
        <button onClick={() => { setText1(''); setText2(''); invalidateResult(); }} className={styles.btnOutline}>Clear</button>
        <button onClick={handleCopy} disabled={!diffResult || !diffResult.length} className={styles.btnSecondary}>Copy Diff</button>
        <button onClick={handleDownload} disabled={!diffResult || !diffResult.length} className={styles.btnSecondary}>Download Diff</button>
        <button onClick={handleCopyUnified} disabled={!unifiedDiff} className={styles.btnSecondary}>Copy Unified Diff</button>
        <button onClick={handleDownloadUnified} disabled={!unifiedDiff} className={styles.btnSecondary}>Download Unified Diff</button>
      </div>
      <div role="status" aria-label="Comparison summary" aria-live="polite" aria-atomic="true" className={styles.srOnly}>
        <span key={comparison}>{comparisonSummary(diffResult)}</span>
      </div>
      {diffResult !== null && (
        <div className={styles.resultArea} role="region" aria-labelledby="diff-output-heading">
          <h3 id="diff-output-heading" className={styles.label} style={{ marginBottom: '1rem' }}>Difference Output:</h3>
          <DiffCounts lines={diffResult} />
          {diffResult.length === 0 ? <p>No differences found.</p> : (
            <div style={{ '--diff-gutter-width': getGutterWidth(diffResult) }}>
              <div className={`${styles.diffLine} ${styles.diffEqual}`} aria-hidden="true">
                <span className={styles.diffGutter} title="Original line number">Orig</span>
                <span className={styles.diffGutter} title="Modified line number">Mod</span>
              </div>
              {groupDiffLines(highlightWords ? highlightDiffWords(diffResult) : diffResult).map(({ start, lines, collapsed }) => collapsed
                ? <CollapsedLines key={start} lines={lines} />
                : lines.map((line, idx) => <DiffRow key={start + idx} line={line} />))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default DiffTool;
