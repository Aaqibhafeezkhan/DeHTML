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

const maxExpandedCells = 1_000_000;

const getCells = row => Array.from(row.children)
  .filter(cell => cell.tagName === 'TD' || cell.tagName === 'TH');

// The DOM properties hold usable numbers: an invalid span is 1 and colspan stops at 1000.
const hasMergedCells = rows => rows.some(row => getCells(row)
  .some(cell => cell.rowSpan !== 1 || cell.colSpan !== 1));

const getCellText = cell => {
  const copy = cell.cloneNode(true);
  copy.querySelectorAll('table').forEach(table => table.remove());
  return (copy.textContent || '').replace(/\r\n?/g, '\n').trim();
};

// Places cells like a browser does and repeats the text of a merged cell in every
// position it covers. Returns null if the result has too many cells to export.
const expandMergedCells = rows => {
  const sectionEnds = new Map(rows.map((row, index) => [row.parentElement, index + 1]));
  const freeFrom = []; // first row in which each column is free again
  const placed = [];
  let width = 0;
  rows.forEach((row, top) => {
    let left = 0;
    for (const cell of getCells(row)) {
      while (freeFrom[left] > top) left += 1;
      // A rowspan of 0 means the rest of the section, which no rowspan can leave.
      const bottom = Math.min(top + (cell.rowSpan || Infinity), sectionEnds.get(row.parentElement));
      const right = left + cell.colSpan;
      placed.push({ text: getCellText(cell), top, bottom, left, right });
      // Columns at the end that no cell starts in, as with colspan="100" in a small table, are left out.
      width = Math.max(width, left + 1);
      for (; left < right; left += 1) freeFrom[left] = Math.max(freeFrom[left] ?? 0, bottom);
    }
  });
  if (rows.length * width > maxExpandedCells) return null;

  const grid = rows.map(() => Array(width).fill(''));
  for (const { text, top, bottom, left, right } of placed) {
    for (let row = top; row < bottom; row += 1) grid[row].fill(text, left, right);
  }
  return grid;
};

const escapeCell = (value, delimiter) => {
  // Quoting alone does not stop spreadsheets from evaluating formulas.
  const signedNumber = /^[+-](?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value);
  const text = /^[=+@-]/.test(value) && !signedNumber ? "'" + value : value;
  return text.includes(delimiter) || /["\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
};

const serialize = (grid, delimiter) => grid
  .map(row => row.map(text => escapeCell(text, delimiter)).join(delimiter))
  .join('\r\n');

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
    const grid = hasMergedCells(rows) ? expandMergedCells(rows) : rows.map(row => getCells(row).map(getCellText));
    if (!grid) {
      const message = 'This table is too large to export after expanding its merged cells.';
      setError(message);
      addToast(message, 'error');
      return;
    }
    setCsv(serialize(grid, delimiter));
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
