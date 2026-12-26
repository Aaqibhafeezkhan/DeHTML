import { useEffect, useRef, useState } from 'react';
import { useToast } from '../../context/ToastContext';
import { downloadTextFile } from '../../utils/downloadText';
import styles from './ToolLayout.module.css';
import previewStyles from './PreviewerTool.module.css';
import { buildPreviewDocument, createPreviewToken, normalizePreviewMessage } from './previewerSecurity';

const MAX_PREVIEW_SIZE = 500000;
const PREVIEW_DELAY_MS = 300;
const EMPTY_PREVIEW = '<!doctype html><html lang="en"><body><p>Enter HTML to see a preview.</p></body></html>';
const DEMO = '<h1>Hello Previewer!</h1>\n<style>\n  h1 { color: #ec4899; }\n</style>';
const MAX_DIAGNOSTICS = 50;

export default function PreviewerTool() {
  const [code, setCode] = useState('');
  const [renderedCode, setRenderedCode] = useState('');
  const [autoPreview, setAutoPreview] = useState(true);
  const [scriptsEnabled, setScriptsEnabled] = useState(false);
  const [viewportWidth, setViewportWidth] = useState('1440');
  const [previewToken, setPreviewToken] = useState(createPreviewToken);
  const [diagnostics, setDiagnostics] = useState([]);
  const [diagnosticStatus, setDiagnosticStatus] = useState('');
  const previewFrameRef = useRef(null);
  const nextDiagnosticId = useRef(0);
  const { addToast } = useToast();

  useEffect(() => {
    if (!autoPreview) return undefined;
    const timer = setTimeout(() => {
      setRenderedCode(code);
      setPreviewToken(createPreviewToken());
    }, PREVIEW_DELAY_MS);
    return () => clearTimeout(timer);
  }, [autoPreview, code]);

  useEffect(() => {
    const handleMessage = event => {
      if (event.source !== previewFrameRef.current?.contentWindow || code !== renderedCode) return;
      const diagnostic = normalizePreviewMessage(event.data, previewToken);
      if (!diagnostic) return;
      setDiagnostics(current => [
        ...current,
        { ...diagnostic, id: ++nextDiagnosticId.current },
      ].slice(-MAX_DIAGNOSTICS));
      setDiagnosticStatus('');
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [code, renderedCode, previewToken]);

  const previewDocument = buildPreviewDocument(renderedCode || EMPTY_PREVIEW, scriptsEnabled, previewToken);

  const handleCodeChange = event => {
    setCode(event.target.value);
    setDiagnostics([]);
    setDiagnosticStatus('');
  };

  const renderNow = () => {
    setRenderedCode(code);
    setPreviewToken(createPreviewToken());
    setDiagnostics([]);
    setDiagnosticStatus('');
  };

  const handleScriptsChange = event => {
    setScriptsEnabled(event.target.checked);
    setPreviewToken(createPreviewToken());
    setDiagnostics([]);
    setDiagnosticStatus('');
  };

  const handleDownload = () => {
    if (downloadTextFile(code, 'preview.html')) addToast('HTML downloaded.', 'success');
    else addToast('Enter HTML before downloading.', 'warning');
  };

  const copyDiagnostics = async () => {
    const text = diagnostics.map(item => {
      const suffix = item.location ? ' (' + item.location + ')' : '';
      const directive = item.directive ? ' [' + item.directive + ']' : '';
      return item.title + ': ' + item.detail + directive + suffix;
    }).join('\n');
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(text);
      setDiagnosticStatus('Diagnostics copied.');
    } catch {
      setDiagnosticStatus('Clipboard access is unavailable. Select the diagnostics to copy them manually.');
    }
  };

  return (
    <div className={styles.container}>
      <p role="note">Preview runs inside a sandboxed frame for preview isolation from this app. External resources are blocked by the frame policy. Preview isolation is not HTML sanitization: this tool does not clean or remove scripts or other markup. Inline scripts are blocked by default; enabling them lets inline scripts run only inside the isolated frame. External requests remain blocked.</p>
      <div className={`${styles.editorGrid} ${previewStyles.editorGrid}`}>
        <div className={styles.inputGroup}>
          <label className={styles.label} htmlFor="previewer-code">HTML / CSS / JS Code</label>
          <textarea id="previewer-code" className={styles.textarea} value={code} onChange={handleCodeChange} placeholder="Paste HTML here..." />
          {code.length > MAX_PREVIEW_SIZE && <p role="alert">This preview is large ({code.length.toLocaleString()} characters). The full input is preserved; rendering may be slower.</p>}
          {!code && <p role="status">No preview input yet. Paste markup to start.</p>}
        </div>
        <div className={`${styles.inputGroup} ${previewStyles.previewPanel}`}>
          <span className={styles.label}>Live Preview</span>
          <label htmlFor="previewer-viewport">Preview width</label>
          <select id="previewer-viewport" value={viewportWidth} onChange={event => setViewportWidth(event.target.value)}>
            <option value="375">Mobile (375px)</option>
            <option value="768">Tablet (768px)</option>
            <option value="1440">Desktop (1440px)</option>
          </select>
          <p id="previewer-viewport-help">Scroll horizontally to view the full preview when it is wider than this panel.</p>
          <label htmlFor="previewer-auto-update">
            <input
              id="previewer-auto-update"
              type="checkbox"
              checked={autoPreview}
              onChange={event => setAutoPreview(event.target.checked)}
              aria-describedby="previewer-auto-update-help"
            />
            Update preview automatically
          </label>
          <p id="previewer-auto-update-help" role="status">
            {autoPreview
              ? 'The preview updates shortly after you stop editing.'
              : code === renderedCode
                ? 'Automatic updates are paused. The preview matches the editor.'
                : 'Automatic updates are paused. The editor has changes that are not in the preview yet.'}
          </p>
          {!autoPreview && (
            <button type="button" onClick={renderNow} className={styles.btnSecondary}>Render Preview</button>
          )}
          <label htmlFor="previewer-scripts-enabled">
            <input
              id="previewer-scripts-enabled"
              type="checkbox"
              checked={scriptsEnabled}
              onChange={handleScriptsChange}
              aria-describedby="previewer-scripts-help"
            />
            Enable script execution
          </label>
          <p id="previewer-scripts-help">
            {scriptsEnabled
              ? 'Inline scripts are enabled inside the isolated preview frame. External requests remain blocked.'
              : 'User scripts are blocked by the frame policy until you enable script execution.'}
          </p>
          <div className={previewStyles.viewport} role="region" aria-label="Scrollable preview" aria-describedby="previewer-viewport-help" tabIndex={0}>
            <iframe
              key={scriptsEnabled ? 'scripts-enabled' : 'scripts-disabled'}
              ref={previewFrameRef}
              className={previewStyles.frame}
              style={{ width: `${viewportWidth}px` }}
              srcDoc={previewDocument}
              title="Preview"
              sandbox="allow-scripts"
              referrerPolicy="no-referrer"
            />
          </div>
          {diagnostics.length > 0 && (
            <section className={previewStyles.diagnostics} aria-labelledby="previewer-diagnostics-heading">
              <div className={previewStyles.diagnosticsHeader}>
                <h3 id="previewer-diagnostics-heading">Preview diagnostics ({diagnostics.length})</h3>
                <div className={previewStyles.diagnosticsActions}>
                  <button type="button" className={styles.btnSecondary} onClick={copyDiagnostics}>Copy diagnostics</button>
                  <button type="button" className={styles.btnOutline} onClick={() => { setDiagnostics([]); setDiagnosticStatus('Diagnostics cleared.'); }}>Clear diagnostics</button>
                </div>
              </div>
              <ul className={previewStyles.diagnosticsList}>
                {diagnostics.map(item => (
                  <li key={item.id}>
                    <strong>{item.title}</strong>
                    <span>{item.detail}</span>
                    {item.directive && <small>{item.directive}</small>}
                    {item.location && <small>{item.location}</small>}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {diagnosticStatus && <p className={previewStyles.diagnosticStatus} role="status" aria-live="polite">{diagnosticStatus}</p>}
        </div>
      </div>
      <div className={styles.actions}>
        <button onClick={() => { setCode(''); setDiagnostics([]); setDiagnosticStatus(''); }} className={styles.btnOutline}>Clear Editor</button>
        <button onClick={() => { setCode(DEMO); setDiagnostics([]); setDiagnosticStatus(''); }} className={styles.btnSecondary}>Load Demo</button>
        <button onClick={handleDownload} disabled={!code} className={styles.btnPrimary}>Download HTML</button>
      </div>
    </div>
  );
}
