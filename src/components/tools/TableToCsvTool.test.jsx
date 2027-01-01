import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import TableToCsvTool from './TableToCsvTool';
import { ToastProvider } from '../../context/ToastContext';
import { downloadTextFile } from '../../utils/downloadText';

vi.mock('../../utils/downloadText', () => ({ downloadTextFile: vi.fn(() => true) }));

const renderTool = () => render(<ToastProvider><TableToCsvTool /></ToastProvider>);
const convert = () => fireEvent.click(screen.getByRole('button', { name: 'Convert to CSV' }));
const setHtml = html => fireEvent.change(screen.getByLabelText('Input HTML:'), { target: { value: html } });

beforeEach(() => vi.clearAllMocks());

describe('TableToCsvTool', () => {
  it('exports header, body and footer rows in document order with quoted multiline and Unicode values', () => {
    renderTool();
    setHtml('<table><thead><tr><th>Name</th><th>Note</th></tr></thead><tbody><tr><td>Zoë 🌍</td><td>She said "hi",\nand left</td></tr><tr><td></td><td>Empty name</td></tr></tbody><tfoot><tr><td>Count</td><td>2</td></tr></tfoot></table>');
    convert();
    expect(screen.getByLabelText('CSV preview:')).toHaveValue('Name,Note\nZoë 🌍,"She said ""hi"",\nand left"\n,Empty name\nCount,2');
  });

  it('lets users select a table when the input contains more than one', () => {
    renderTool();
    setHtml('<table><tr><td>First</td></tr></table><table><tr><td>Second</td></tr></table>');
    fireEvent.change(screen.getByLabelText('Table to export'), { target: { value: '1' } });
    convert();
    expect(screen.getByLabelText('CSV preview:')).toHaveValue('Second');
  });

  it('warns before conversion and preserves text around a nested table', () => {
    renderTool();
    setHtml('<table><tr><td>Before<table><tr><td>Inner</td></tr></table>After</td><td>Next</td></tr></table>');
    expect(screen.getByRole('status')).toHaveTextContent(/skips nested tables/i);
    expect(screen.getByRole('button', { name: 'Convert to CSV' })).toHaveAccessibleDescription(/skips nested tables/i);
    expect(screen.getByRole('option', { name: 'Table 1 (1 row)' })).toBeInTheDocument();
    convert();
    expect(screen.getByLabelText('CSV preview:')).toHaveValue('BeforeAfter,Next');
  });

  it('keeps a nested-only cell empty and warns only for tables with descendants', () => {
    renderTool();
    const leaf = '<table><tr><td>Leaf</td></tr></table>';
    const middle = '<table><tr><td>Middle' + leaf + '</td></tr></table>';
    setHtml('<table><tr><td>' + middle + '</td><td>Next</td></tr></table>');
    expect(screen.getByRole('status')).toHaveTextContent(/skips nested tables/i);
    convert();
    expect(screen.getByLabelText('CSV preview:')).toHaveValue(',Next');

    const selector = screen.getByLabelText('Table to export');
    fireEvent.change(selector, { target: { value: '1' } });
    expect(screen.getByRole('status')).toHaveTextContent(/skips nested tables/i);
    convert();
    expect(screen.getByLabelText('CSV preview:')).toHaveValue('Middle');

    fireEvent.change(selector, { target: { value: '2' } });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Convert to CSV' })).not.toHaveAttribute('aria-describedby');
    convert();
    expect(screen.getByLabelText('CSV preview:')).toHaveValue('Leaf');
  });

  it('reports an empty table clearly', () => {
    renderTool();
    setHtml('<table></table>');
    convert();
    expect(screen.getByRole('alert')).toHaveTextContent('The selected table has no rows to export.');
    expect(screen.getByLabelText('CSV preview:')).toHaveValue('');
  });

  it.each(['rowspan="2"', 'colspan="2"'])('rejects merged-cell layouts with %s', span => {
    renderTool();
    setHtml('<table><tr><td '+span+'>Merged</td><td>Other</td></tr></table>');
    convert();
    expect(screen.getByRole('alert')).toHaveTextContent(/Merged-cell layouts are not supported/);
    expect(screen.getByLabelText('CSV preview:')).toHaveValue('');
  });

  it('reports when no table is present', () => {
    renderTool();
    setHtml('<p>No table</p>');
    convert();
    expect(screen.getByRole('alert')).toHaveTextContent('No HTML tables found.');
  });

  it('downloads the generated CSV through the shared download helper', () => {
    renderTool();
    setHtml('<table><tr><th>City</th><td>Paris</td></tr></table>');
    convert();
    fireEvent.click(screen.getByRole('button', { name: 'Download CSV' }));
    expect(downloadTextFile).toHaveBeenCalledWith('City,Paris', 'table.csv', { mimeType: 'text/csv' });
  });

  it.each([
    [',', 'CSV', 'table.csv', 'text/csv'],
    [';', 'CSV', 'table.csv', 'text/csv'],
    ['\t', 'TSV', 'table.tsv', 'text/tab-separated-values'],
  ])('quotes the active delimiter %j and downloads the selected format', (delimiter, format, filename, mimeType) => {
    renderTool();
    setHtml(`<table><tr><th>城市</th><th>Note</th></tr><tr><td>A${delimiter}B</td><td>Zoë "x"\nnext</td></tr><tr><td>=1+1</td><td>-42</td></tr></table>`);
    fireEvent.change(screen.getByLabelText('Delimiter'), { target: { value: delimiter } });
    fireEvent.click(screen.getByRole('button', { name: 'Convert to ' + format }));
    const expected = `城市${delimiter}Note\r\n"A${delimiter}B"${delimiter}"Zoë ""x""\nnext"\r\n'=1+1${delimiter}-42`;
    // Textareas normalize row endings to LF. The file retains CRLF.
    expect(screen.getByLabelText(format + ' preview:')).toHaveValue(expected.replaceAll('\r\n', '\n'));
    fireEvent.click(screen.getByRole('button', { name: 'Download ' + format }));
    expect(downloadTextFile).toHaveBeenCalledWith(expected, filename, { mimeType });
  });

  it('clears stale CSV before downloading a new format', () => {
    renderTool();
    setHtml('<table><tr><td>A,B</td><td>Next</td></tr></table>');
    convert();
    fireEvent.change(screen.getByLabelText('Delimiter'), { target: { value: '\t' } });
    expect(screen.getByLabelText('TSV preview:')).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Download TSV' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Convert to TSV' }));
    expect(screen.getByLabelText('TSV preview:')).toHaveValue('A,B\tNext');
  });
});
