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
const ANNOUNCEMENT_DELAY_MS = 500;
const MAX_PREVIEW_WIDTH = 8192;
const isValidWidth = value => Number.isInteger(Number(value)) && Number(value) > 0 && Number(value) <= MAX_PREVIEW_WIDTH;
const DEFAULT_PREVIEW_HEIGHT = 300;
const MIN_PREVIEW_HEIGHT = 150;
const MAX_PREVIEW_HEIGHT = 1200;

export default function PreviewerTool() {
  const [code, setCode] = useState('');
  const [renderedCode, setRenderedCode] = useState('');
  const [autoPreview, setAutoPreview] = useState(true);
  const [scriptsEnabled, setScriptsEnabled] = useState(false);
  const [widthPreset, setWidthPreset] = useState('1440');
  const [customWidth, setCustomWidth] = useState(1440);
  const [widthInput, setWidthInput] = useState('1440');
  const widthInvalid = !isValidWidth(widthInput);
  const viewportWidth = widthPreset === 'custom' ? customWidth : widthPreset;
  const [viewportHeight, setViewportHeight] = useState(DEFAULT_PREVIEW_HEIGHT);
  const [heightInput, setHeightInput] = useState(String(DEFAULT_PREVIEW_HEIGHT));
  const [previewToken, setPreviewToken] = useState(createPreviewToken);
  const [diagnostics, setDiagnostics] = useState([]);
  const [diagnosticStatus, setDiagnosticStatus] = useState('');
  const [announcement, setAnnouncement] = useState('');
  const previewFrameRef = useRef(null);
  const importRef = useRef(0);
  const nextDiagnosticId = useRef(0);
  const unannounced = useRef({ count: 0, timer: undefined });
  const { addToast } = useToast();

  useEffect(() => () => { importRef.current += 1; }, []);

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
      // A page can report many diagnostics at once, so they are announced together, as a count.
      const pending = unannounced.current;
      pending.count += 1;
      setAnnouncement('');
      clearTimeout(pending.timer);
      pending.timer = setTimeout(() => {
        setAnnouncement(pending.count === 1
          ? 'New preview diagnostic: ' + diagnostic.title + '.'
          : pending.count + ' new preview diagnostics.');
        pending.count = 0;
      }, ANNOUNCEMENT_DELAY_MS);
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [code, renderedCode, previewToken]);

  useEffect(() => {
    const pending = unannounced.current;
    return () => clearTimeout(pending.timer);
  }, []);

  const resetDiagnostics = (status = '') => {
    clearTimeout(unannounced.current.timer);
    unannounced.current.count = 0;
    setAnnouncement('');
    setDiagnostics([]);
    setDiagnosticStatus(status);
  };

  const previewDocument = buildPreviewDocument(renderedCode || EMPTY_PREVIEW, scriptsEnabled, previewToken);

  const handleCodeChange = event => {
    importRef.current += 1;
    setCode(event.target.value);
    resetDiagnostics();
  };

  const handleImport = async event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const request = ++importRef.current;
    if (!/\.(?:html|htm)$/i.test(file.name)) {
      addToast('Choose an .html or .htm file.', 'error');
      return;
    }
    if (file.size > MAX_PREVIEW_SIZE) {
      addToast('HTML file is too large to preview (maximum 500,000 bytes).', 'error');
      return;
    }

    try {
      const html = await file.text();
      if (request !== importRef.current) return;
      if (html.length > MAX_PREVIEW_SIZE) {
        addToast('HTML file is too large to preview (maximum 500,000 characters).', 'error');
        return;
      }
      setCode(html);
      resetDiagnostics();
      addToast('HTML file imported.', 'success');
    } catch {
      if (request === importRef.current) addToast('Failed to read the HTML file.', 'error');
    }
  };

  const renderNow = () => {
    setRenderedCode(code);
    setPreviewToken(createPreviewToken());
    resetDiagnostics();
  };

  const handleScriptsChange = event => {
    setScriptsEnabled(event.target.checked);
    setPreviewToken(createPreviewToken());
    resetDiagnostics();
  };

  const handleWidthChange = event => {
    const value = event.target.value;
    setWidthInput(value);
    if (isValidWidth(value)) setCustomWidth(Number(value));
  };

  const handleHeightChange = event => {
    const { value } = event.target;
    setHeightInput(value);
    const height = Number(value);
    if (height >= MIN_PREVIEW_HEIGHT && height <= MAX_PREVIEW_HEIGHT) setViewportHeight(height);
  };

  const commitHeight = () => {
    const height = heightInput === ''
      ? viewportHeight
      : Math.min(MAX_PREVIEW_HEIGHT, Math.max(MIN_PREVIEW_HEIGHT, Math.round(Number(heightInput))));
    setViewportHeight(height);
    setHeightInput(String(height));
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
          <label className={styles.label} htmlFor="previewer-file">Import HTML file</label>
          <input id="previewer-file" type="file" accept=".html,.htm,text/html" onChange={handleImport} aria-describedby="previewer-file-help" />
          <p id="previewer-file-help">Choose a local .html or .htm file up to 500,000 bytes. File contents stay in this browser.</p>
          <textarea id="previewer-code" className={styles.textarea} value={code} onChange={handleCodeChange} placeholder="Paste HTML here..." />
          {code.length > MAX_PREVIEW_SIZE && <p role="alert">This preview is large ({code.length.toLocaleString()} characters). The full input is preserved; rendering may be slower.</p>}
          {!code && <p role="status">No preview input yet. Paste markup to start.</p>}
        </div>
        <div className={`${styles.inputGroup} ${previewStyles.previewPanel}`}>
          <span className={styles.label}>Live Preview</span>
          <label htmlFor="previewer-viewport">Preview width</label>
          <select id="previewer-viewport" value={widthPreset} onChange={event => setWidthPreset(event.target.value)}>
            <option value="375">Mobile (375px)</option>
            <option value="768">Tablet (768px)</option>
            <option value="1440">Desktop (1440px)</option>
            <option value="custom">Custom</option>
          </select>
          {widthPreset === 'custom' && (
            <>
              <label htmlFor="previewer-width">Custom width (px)</label>
              <input
                id="previewer-width"
                className={previewStyles.heightInput}
                type="number"
                min={1}
                max={MAX_PREVIEW_WIDTH}
                value={widthInput}
                onChange={handleWidthChange}
                aria-invalid={widthInvalid}
                aria-describedby={widthInvalid ? 'previewer-width-error' : 'previewer-viewport-help'}
              />
              {widthInvalid && (
                <p id="previewer-width-error" role="alert">
                  Enter a whole number from 1 to {MAX_PREVIEW_WIDTH}. Preview remains at {customWidth}px.
                </p>
              )}
            </>
          )}
          <p id="previewer-viewport-help">Scroll horizontally to view the full preview when it is wider than this panel.</p>
          <label htmlFor="previewer-height">Preview height (px)</label>
          <input
            id="previewer-height"
            className={previewStyles.heightInput}
            type="number"
            min={MIN_PREVIEW_HEIGHT}
            max={MAX_PREVIEW_HEIGHT}
            step={10}
            value={heightInput}
            onChange={handleHeightChange}
            onBlur={commitHeight}
            onKeyDown={event => { if (event.key === 'Enter') commitHeight(); }}
          />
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
              style={{ width: `${viewportWidth}px`, height: `${viewportHeight}px` }}
              srcDoc={previewDocument}
              title="Preview"
              sandbox="allow-scripts"
              referrerPolicy="no-referrer"
            />
          </div>
          <p className={previewStyles.srOnly} role="status" aria-live="polite">{announcement}</p>
          {diagnostics.length > 0 && (
            <section className={previewStyles.diagnostics} aria-labelledby="previewer-diagnostics-heading">
              <div className={previewStyles.diagnosticsHeader}>
                <h3 id="previewer-diagnostics-heading">Preview diagnostics ({diagnostics.length})</h3>
                <div className={previewStyles.diagnosticsActions}>
                  <button type="button" className={styles.btnSecondary} onClick={copyDiagnostics}>Copy diagnostics</button>
                  <button type="button" className={styles.btnOutline} onClick={() => resetDiagnostics('Diagnostics cleared.')}>Clear diagnostics</button>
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
        <button onClick={() => { importRef.current += 1; setCode(''); resetDiagnostics(); }} className={styles.btnOutline}>Clear Editor</button>
        <button onClick={() => { importRef.current += 1; setCode(DEMO); resetDiagnostics(); }} className={styles.btnSecondary}>Load Demo</button>
        <button onClick={handleDownload} disabled={!code} className={styles.btnPrimary}>Download HTML</button>
      </div>
    </div>
  );
}
