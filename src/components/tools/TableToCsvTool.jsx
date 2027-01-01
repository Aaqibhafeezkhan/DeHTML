import { useMemo, useState } from 'react';
import { useToast } from '../../context/ToastContext';
import { downloadTextFile } from '../../utils/downloadText';
import styles from './ToolLayout.module.css';

const getTables = html => {
  const document = new DOMParser().parseFromString(html, 'text/html');
  return Array.from(document.querySelectorAll('table'));
};

const getDirectRows = table => Array.from(table.children).flatMap(section => {
  if (section.tagName === 'TR') return [section];
  if (['THEAD', 'TBODY', 'TFOOT'].includes(section.tagName)) {
    return Array.from(section.children).filter(child => child.tagName === 'TR');
  }
  return [];
});

const hasMergedCells = rows => rows.some(row => Array.from(row.children)
  .filter(cell => cell.tagName === 'TD' || cell.tagName === 'TH')
  .some(cell => ['rowspan', 'colspan'].some(attribute => {
    if (!cell.hasAttribute(attribute)) return false;
    return Number.parseInt(cell.getAttribute(attribute), 10) !== 1;
  })));

const getCellText = cell => {
  const copy = cell.cloneNode(true);
  copy.querySelectorAll('table').forEach(table => table.remove());
  return (copy.textContent || '').replace(/\r\n?/g, '\n').trim();
};

const escapeCell = (value, delimiter) => {
  // Quoting alone does not stop spreadsheets from evaluating formulas.
  const signedNumber = /^[+-](?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value);
  const text = /^[=+@-]/.test(value) && !signedNumber ? "'" + value : value;
  return text.includes(delimiter) || /["\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
};

const serialize = (rows, delimiter) => rows.map(row => Array.from(row.children)
  .filter(cell => cell.tagName === 'TD' || cell.tagName === 'TH')
  .map(cell => escapeCell(getCellText(cell), delimiter))
  .join(delimiter)).join('\r\n');

export default function TableToCsvTool() {
  const [input, setInput] = useState('');
  const [selectedTable, setSelectedTable] = useState(0);
  const [delimiter, setDelimiter] = useState(',');
  const format = delimiter === '\t' ? 'TSV' : 'CSV';
  const [csv, setCsv] = useState('');
  const [error, setError] = useState('');
  const { addToast } = useToast();
  const tables = useMemo(() => getTables(input), [input]);
  const hasNestedTables = Boolean(tables[selectedTable]?.querySelector('table'));
  const rowCounts = useMemo(() => tables.map(table => getDirectRows(table).length), [tables]);

  const handleInputChange = event => {
    setInput(event.target.value);
    setSelectedTable(0);
    setCsv('');
    setError('');
  };

  const handleTableChange = event => {
    setSelectedTable(Number(event.target.value));
    setCsv('');
    setError('');
  };

  const handleConvert = () => {
    setError('');
    setCsv('');
    if (!input.trim()) {
      const message = 'Enter HTML containing a table to convert.';
      setError(message);
      addToast(message, 'error');
      return;
    }
    if (!tables.length) {
      const message = 'No HTML tables found.';
      setError(message);
      addToast(message, 'error');
      return;
    }
    const table = tables[selectedTable];
    if (!table) {
      const message = 'Choose a table to convert.';
      setError(message);
      addToast(message, 'error');
      return;
    }
    const rows = getDirectRows(table);
    if (!rows.length) {
      const message = 'The selected table has no rows to export.';
      setError(message);
      addToast(message, 'error');
      return;
    }
    if (hasMergedCells(rows)) {
      const message = 'This table uses rowspan or colspan. Merged-cell layouts are not supported.';
      setError(message);
      addToast(message, 'error');
      return;
    }
    setCsv(serialize(rows, delimiter));
    addToast(`Table converted to ${format}.`, 'success');
  };

  const handleDownload = () => {
    const mimeType = format === 'TSV' ? 'text/tab-separated-values' : 'text/csv';
    if (downloadTextFile(csv, 'table.' + format.toLowerCase(), { mimeType })) {
      addToast(`${format} downloaded.`, 'success');
    } else {
      addToast(`Unable to download ${format}.`, 'warning');
    }
  };

  return (
    <div className={styles.container}>
      <div className={styles.inputGroup}>
        <label className={styles.label} htmlFor="table-csv-input">Input HTML:</label>
        <textarea
          id="table-csv-input"
          className={styles.textarea}
          value={input}
          onChange={handleInputChange}
          placeholder="Paste HTML containing a table..."
        />
      </div>
      <div className={styles.inputGroup}>
        <label className={styles.label} htmlFor="table-delimiter">Delimiter</label>
        <select id="table-delimiter" value={delimiter} onChange={event => {
          setDelimiter(event.target.value);
          setCsv('');
        }}>
          <option value=",">Comma (CSV)</option>
          <option value=";">Semicolon (CSV)</option>
          <option value={'\t'}>Tab (TSV)</option>
        </select>
      </div>
      {tables.length > 1 && (
        <div className={styles.inputGroup}>
          <label className={styles.label} htmlFor="table-csv-select">Table to export</label>
          <select id="table-csv-select" value={selectedTable} onChange={handleTableChange}>
            {tables.map((table, index) => (
              <option key={index} value={index}>Table {index + 1} ({rowCounts[index]} {rowCounts[index] === 1 ? 'row' : 'rows'})</option>
            ))}
          </select>
          {hasNestedTables && (
            <p id="table-csv-nested-warning" role="status">
              This export skips nested tables. Select a nested table to export it separately.
            </p>
          )}
        </div>
      )}
      {input.trim() && !tables.length && <p role="status">No HTML tables found yet.</p>}
      {error && <p role="alert">{error}</p>}
      <div className={styles.actions}>
        <button
          type="button"
          onClick={handleConvert}
          className={styles.btnPrimary}
          aria-describedby={hasNestedTables ? 'table-csv-nested-warning' : undefined}
        >
          Convert to {format}
        </button>
        <button type="button" onClick={handleDownload} className={styles.btnSecondary} disabled={!csv}>Download {format}</button>
      </div>
      <div className={styles.inputGroup}>
        <label className={styles.label} htmlFor="table-csv-output">{format} preview:</label>
        <textarea
          id="table-csv-output"
          className={styles.textarea}
          value={csv}
          readOnly
          placeholder={`${format} output will appear here...`}
        />
      </div>
    </div>
  );
}
