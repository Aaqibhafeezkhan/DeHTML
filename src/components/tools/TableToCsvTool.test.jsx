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
    expect(screen.getByLabelText('CSV preview:')).toHaveValue('Name,Note\r\nZoë 🌍,"She said ""hi"",\nand left"\r\n,Empty name\r\nCount,2');
  });

  it('lets users select a table when the input contains more than one', () => {
    renderTool();
    setHtml('<table><tr><td>First</td></tr></table><table><tr><td>Second</td></tr></table>');
    fireEvent.change(screen.getByLabelText('Table to export'), { target: { value: '1' } });
    convert();
    expect(screen.getByLabelText('CSV preview:')).toHaveValue('Second');
  });

  it('does not include nested-table text in a parent cell', () => {
    renderTool();
    setHtml('<table><tr><td>Outer<table><tr><td>Inner</td></tr></table></td><td>Next</td></tr></table>');
    convert();
    expect(screen.getByLabelText('CSV preview:')).toHaveValue('Outer,Next');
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
    expect(downloadTextFile).toHaveBeenCalledWith('City,Paris', 'table.csv');
  });
});
