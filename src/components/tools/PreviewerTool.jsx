import { useEffect, useState } from 'react';
import { useToast } from '../../context/ToastContext';
import { downloadTextFile } from '../../utils/downloadText';
import styles from './ToolLayout.module.css';
import previewStyles from './PreviewerTool.module.css';

const MAX_PREVIEW_SIZE = 500000;
const PREVIEW_DELAY_MS = 300;
const EMPTY_PREVIEW = '<!doctype html><html lang="en"><body><p>Enter HTML to see a preview.</p></body></html>';
const DEMO = '<h1>Hello Previewer!</h1>\n<style>\n  h1 { color: #ec4899; }\n</style>';

export default function PreviewerTool() {
  const [code, setCode] = useState('');
  const [renderedCode, setRenderedCode] = useState('');
  const [autoPreview, setAutoPreview] = useState(true);
  const [scriptsEnabled, setScriptsEnabled] = useState(false);
  const [viewportWidth, setViewportWidth] = useState('1440');
  const { addToast } = useToast();

  useEffect(() => {
    if (!autoPreview) return undefined;
    const timer = setTimeout(() => setRenderedCode(code), PREVIEW_DELAY_MS);
    return () => clearTimeout(timer);
  }, [autoPreview, code]);

  const handleDownload = () => {
    if (downloadTextFile(code, 'preview.html')) addToast('HTML downloaded.', 'success');
    else addToast('Enter HTML before downloading.', 'warning');
  };
  return (
    <div className={styles.container}>
      <p role="note">Preview runs inside a sandboxed frame for preview isolation from this app. Preview isolation is not HTML sanitization: the sandbox does not clean or remove scripts or other markup, and this tool is not an HTML sanitizer. Scripts are disabled by default; enabling them lets scripts run only inside that isolated frame.</p>
      <div className={`${styles.editorGrid} ${previewStyles.editorGrid}`}>
        <div className={styles.inputGroup}>
          <label className={styles.label} htmlFor="previewer-code">HTML / CSS / JS Code</label>
          <textarea id="previewer-code" className={styles.textarea} value={code} onChange={event => setCode(event.target.value)} placeholder="Paste HTML here..." />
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
            <button type="button" onClick={() => setRenderedCode(code)} className={styles.btnSecondary}>Render Preview</button>
          )}
          <label htmlFor="previewer-scripts-enabled">
            <input
              id="previewer-scripts-enabled"
              type="checkbox"
              checked={scriptsEnabled}
              onChange={event => setScriptsEnabled(event.target.checked)}
              aria-describedby="previewer-scripts-help"
            />
            Enable script execution
          </label>
          <p id="previewer-scripts-help">
            {scriptsEnabled
              ? 'Scripts are enabled and run only inside the isolated preview frame.'
              : 'JavaScript in the preview will not run until you enable script execution.'}
          </p>
          <div className={previewStyles.viewport} role="region" aria-label="Scrollable preview" aria-describedby="previewer-viewport-help" tabIndex={0}>
            <iframe
              key={scriptsEnabled ? 'scripts-enabled' : 'scripts-disabled'}
              className={previewStyles.frame}
              style={{ width: `${viewportWidth}px` }}
              srcDoc={renderedCode || EMPTY_PREVIEW}
              title="Preview"
              sandbox={scriptsEnabled ? 'allow-scripts' : ''}
              referrerPolicy="no-referrer"
            />
          </div>
        </div>
      </div>
      <div className={styles.actions}>
        <button onClick={() => setCode('')} className={styles.btnOutline}>Clear Editor</button>
        <button onClick={() => setCode(DEMO)} className={styles.btnSecondary}>Load Demo</button>
        <button onClick={handleDownload} disabled={!code} className={styles.btnPrimary}>Download HTML</button>
      </div>
    </div>
  );
}
