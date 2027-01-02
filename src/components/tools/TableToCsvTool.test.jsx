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

  it.each([
    ['colspan in a body row', '<tr><td colspan="2">Merged</td><td>Other</td></tr>', 'Merged,Merged,Other'],
    ['rowspan in body rows', '<tr><td rowspan="2">A</td><td>1</td></tr><tr><td>2</td></tr>', 'A,1\nA,2'],
    [
      'grouped headers with both spans',
      '<thead><tr><th rowspan="2">Name</th><th colspan="2">Score</th></tr><tr><th>Math</th><th>Art</th></tr></thead>'
        + '<tbody><tr><td>Ann</td><td>1</td><td>2</td></tr></tbody><tfoot><tr><td colspan="2">Total</td><td>3</td></tr></tfoot>',
      'Name,Score,Score\nName,Math,Art\nAnn,1,2\nTotal,Total,3',
    ],
    ['one cell that spans both ways', '<tr><td colspan="2" rowspan="2">A</td><td>B</td></tr><tr><td>C</td></tr><tr><td>D</td><td>E</td><td>F</td></tr>', 'A,A,B\nA,A,C\nD,E,F'],
    ['a row that is fully covered from above', '<tr><td rowspan="2">A</td><td rowspan="2">B</td></tr><tr></tr><tr><td>C</td><td>D</td></tr>', 'A,B\nA,B\nC,D'],
    ['cells placed around a rowspan in the middle', '<tr><td>A</td><td rowspan="2">B</td><td>C</td></tr><tr><td>D</td><td>E</td></tr>', 'A,B,C\nD,B,E'],
    ['a short row in a table with merged cells', '<tr><td colspan="2">A</td><td>B</td></tr><tr><td>C</td></tr>', 'A,A,B\nC,,'],
  ])('expands %s', (_, rows, expected) => {
    renderTool();
    setHtml('<table>' + rows + '</table>');
    convert();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByLabelText('CSV preview:')).toHaveValue(expected);
  });

  it.each([
    ['a rowspan at the end of its section', '<thead><tr><th rowspan="5">H</th><th>I</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr></tbody>', 'H,I\n1,2'],
    ['rowspan="0" at the end of its section', '<tbody><tr><td rowspan="0">A</td><td>1</td></tr><tr><td>2</td></tr></tbody><tbody><tr><td>B</td><td>3</td></tr></tbody>', 'A,1\nA,2\nB,3'],
    ['a colspan at the last column with a cell', '<tr><td colspan="1000">Title</td></tr><tr><td>1</td><td>2</td></tr>', 'Title,Title\n1,2'],
  ])('stops %s', (_, rows, expected) => {
    renderTool();
    setHtml('<table>' + rows + '</table>');
    convert();
    expect(screen.getByLabelText('CSV preview:')).toHaveValue(expected);
  });

  it.each(['colspan="0"', 'colspan="-2"', 'colspan="wide"', 'rowspan=""', 'rowspan="-1"', 'rowspan="1"'])('treats %s as a single cell', span => {
    renderTool();
    setHtml('<table><tr><td ' + span + '>A</td><td>B</td></tr><tr><td>C</td><td>D</td></tr></table>');
    convert();
    expect(screen.getByLabelText('CSV preview:')).toHaveValue('A,B\nC,D');
  });

  it('keeps the text of both cells when spans overlap', () => {
    renderTool();
    setHtml('<table><tr><td>A</td><td rowspan="2">B</td></tr><tr><td colspan="2">C</td></tr></table>');
    convert();
    expect(screen.getByLabelText('CSV preview:')).toHaveValue('A,B\nC,C');
  });

  it('does not pad short rows in a table without merged cells', () => {
    renderTool();
    setHtml('<table><tr><td>A</td><td>B</td></tr><tr><td>C</td></tr></table>');
    convert();
    expect(screen.getByLabelText('CSV preview:')).toHaveValue('A,B\nC');
  });

  it('escapes every copy of a merged cell for the selected delimiter', () => {
    renderTool();
    setHtml('<table><tr><th colspan="2">=1+1</th><th rowspan="2">x;y</th></tr><tr><td>-1</td><td>2</td></tr></table>');
    fireEvent.change(screen.getByLabelText('Delimiter'), { target: { value: ';' } });
    convert();
    fireEvent.click(screen.getByRole('button', { name: 'Download CSV' }));
    expect(downloadTextFile).toHaveBeenCalledWith(`'=1+1;'=1+1;"x;y"\r\n-1;2;"x;y"`, 'table.csv', { mimeType: 'text/csv' });
  });

  it('reports a table that would become too large', () => {
    renderTool();
    setHtml('<table><tr>' + '<td colspan="1000">A</td>'.repeat(101) + '</tr>' + '<tr></tr>'.repeat(10) + '</table>');
    convert();
    expect(screen.getByRole('alert')).toHaveTextContent('This table is too large to export after expanding its merged cells.');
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
