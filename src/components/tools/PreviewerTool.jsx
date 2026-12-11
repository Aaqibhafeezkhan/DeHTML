import { useState } from 'react';
import { useToast } from '../../context/ToastContext';
import { downloadTextFile } from '../../utils/downloadText';
import styles from './ToolLayout.module.css';

const MAX_PREVIEW_SIZE = 500000;
const EMPTY_PREVIEW = '<!doctype html><html lang="en"><body><p>Enter HTML to see a preview.</p></body></html>';
const DEMO = '<h1>Hello Previewer!</h1>\n<style>\n  h1 { color: #ec4899; }\n</style>';

export default function PreviewerTool() {
  const [code, setCode] = useState('');
  const { addToast } = useToast();
  const handleDownload = () => {
    if (downloadTextFile(code, 'preview.html')) addToast('HTML downloaded.', 'success');
    else addToast('Enter HTML before downloading.', 'warning');
  };
  return (
    <div className={styles.container}>
      <p role="note">Preview runs inside a sandboxed frame. Scripts may execute inside that frame; this tool is not an HTML sanitizer.</p>
      <div className={styles.editorGrid}>
        <div className={styles.inputGroup}>
          <label className={styles.label} htmlFor="previewer-code">HTML / CSS / JS Code</label>
          <textarea id="previewer-code" className={styles.textarea} value={code} onChange={event => setCode(event.target.value)} placeholder="Paste HTML here..." />
          {code.length > MAX_PREVIEW_SIZE && <p role="alert">This preview is large ({code.length.toLocaleString()} characters). The full input is preserved; rendering may be slower.</p>}
          {!code && <p role="status">No preview input yet. Paste markup to start.</p>}
        </div>
        <div className={styles.inputGroup}>
          <label className={styles.label}>Live Preview</label>
          <iframe
            style={{ flex: 1, width: '100%', height: '300px', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', background: 'white' }}
            srcDoc={code || EMPTY_PREVIEW}
            title="Preview"
            sandbox="allow-scripts"
            referrerPolicy="no-referrer"
          />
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
