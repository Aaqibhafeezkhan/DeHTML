import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ToastProvider } from '../../context/ToastContext';
import ToastContainer from '../ToastContainer';
import TabBar from '../TabBar';
import StatsPanel from '../StatsPanel';
import DiffTool from './DiffTool';
import PreviewerTool from './PreviewerTool';
import { computeTextDiff as computeNumberedDiff, formatStatsSummary, minifyHtmlSafely } from '../../utils/textTools';
import { downloadTextFile } from '../../utils/downloadText';

const computeTextDiff = (...args) => computeNumberedDiff(...args).map(({ type, text }) => ({ type, text }));
const renderWithToast = child => render(<ToastProvider>{child}<ToastContainer /></ToastProvider>);

describe('issue regression helpers', () => {
  it('covers empty, identical, changed and trailing-newline diff cases', () => {
    expect(computeTextDiff('', '')).toEqual([]);
    expect(computeTextDiff('same', 'same')).toEqual([{ type: 'equal', text: 'same' }]);
    expect(computeTextDiff('', 'added')).toEqual([{ type: 'added', text: 'added' }]);
    expect(computeTextDiff('removed', '')).toEqual([{ type: 'removed', text: 'removed' }]);
    expect(computeTextDiff('before', 'after')).toEqual([{ type: 'removed', text: 'before' }, { type: 'added', text: 'after' }]);
    expect(computeTextDiff('a\nb', 'a\nnew\nb')).toEqual([{ type: 'equal', text: 'a' }, { type: 'added', text: 'new' }, { type: 'equal', text: 'b' }]);
    expect(computeTextDiff('a\n', 'a')).toEqual([{ type: 'equal', text: 'a' }, { type: 'eof', text: 'Final newline removed' }]);
  });

  it('ignores indentation-only differences without altering source strings', () => {
    expect(computeTextDiff('<p>\n  hi\n</p>', '<p>\nhi\n</p>', true).every(line => line.type === 'equal')).toBe(true);
    expect(computeTextDiff('<p>\n  hi\n</p>', '<p>\nhi\n</p>', false).some(line => line.type !== 'equal')).toBe(true);
  });

  it('minifies safe HTML whitespace without changing inline text spaces', () => {
    const input = '<main>\n  <p>Hello <strong>there</strong> friend</p>\n</main>';
    const output = minifyHtmlSafely(input);
    expect(output).toBe('<main><p>Hello <strong>there</strong> friend</p></main>');
    expect(minifyHtmlSafely('  ')).toBe('  ');
    expect(minifyHtmlSafely('   ')).toBe('   ');
    expect(minifyHtmlSafely('<!-- remove --><p> A  B </p>')).toBe('<p> A  B </p>');
  });

  it('creates a copyable statistics summary', () => {
    expect(formatStatsSummary('Hello world\nfrom DeHTML')).toBe('Characters: 23\nWords: 4\nLines: 2\nUTF-8 bytes: 23');
  });

  it('skips empty or non-string downloads without allocating a URL', () => {
    const urlApi = { createObjectURL: vi.fn() };
    for (const content of ['', null, 23]) {
      expect(downloadTextFile(content, 'empty.txt', { urlApi })).toBe(false);
    }
    expect(urlApi.createObjectURL).not.toHaveBeenCalled();
  });

  it('keeps the URL available during the click and revokes it once on a later task', () => {
    vi.useFakeTimers();
    try {
      const link = { click: vi.fn() };
      const documentRef = { createElement: () => link };
      const urlApi = { createObjectURL: () => 'blob:test', revokeObjectURL: vi.fn() };
      expect(downloadTextFile('data', 'output.txt', { documentRef, urlApi, BlobClass: Blob })).toBe(true);
      expect(link.click).toHaveBeenCalledOnce();
      expect(link.download).toBe('output.txt');
      expect(link.href).toBe('blob:test');
      expect(urlApi.revokeObjectURL).not.toHaveBeenCalled();
      vi.runAllTimers();
      expect(urlApi.revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:test');
    } finally {
      vi.useRealTimers();
    }
  });

  it.each(['Blob', 'createObjectURL', 'createElement', 'click'])('reports failure and cleans up if %s throws', step => {
    vi.useFakeTimers();
    try {
      function fail() { throw new Error(step); }
      const BlobClass = step === 'Blob' ? fail : Blob;
      const link = { click: step === 'click' ? fail : vi.fn() };
      const documentRef = { createElement: step === 'createElement' ? fail : () => link };
      const urlApi = {
        createObjectURL: step === 'createObjectURL' ? fail : () => 'blob:blocked',
        revokeObjectURL: vi.fn(),
      };

      expect(downloadTextFile('data', 'output.txt', { documentRef, urlApi, BlobClass })).toBe(false);
      expect(urlApi.revokeObjectURL).not.toHaveBeenCalled();
      vi.runAllTimers();
      if (step === 'Blob' || step === 'createObjectURL') {
        expect(urlApi.revokeObjectURL).not.toHaveBeenCalled();
      } else {
        expect(urlApi.revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:blocked');
      }
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('accessible tool interactions', () => {
  it('moves between tabs with arrow keys and exposes selected state', () => {
    const onChange = vi.fn();
    render(<TabBar tabs={[{id:'one',label:'One'},{id:'two',label:'Two'},{id:'three',label:'Three'}]} active="one" onChange={onChange} />);
    const one = screen.getByRole('tab',{name:'One'});
    fireEvent.keyDown(one,{key:'ArrowRight'});
    expect(onChange).toHaveBeenCalledWith('two');
    expect(screen.getByRole('tab',{name:'One'})).toHaveAttribute('aria-selected','true');
    expect(screen.getByRole('tab',{name:'One'})).toHaveAttribute('tabindex','0');
    expect(screen.getByRole('tab',{name:'Two'})).toHaveAttribute('tabindex','-1');
  });

  it('shows an accessible empty preview, preserves large input, and explains iframe behavior', async () => {
    renderWithToast(<PreviewerTool />);
    expect(screen.getByText(/No preview input yet/)).toBeInTheDocument();
    expect(screen.getByText(/Preview isolation is not HTML sanitization/)).toBeInTheDocument();
    const editor = screen.getByRole('textbox');
    const large = '<p>' + 'x'.repeat(500_001) + '</p>';
    fireEvent.change(editor,{target:{value:large}});
    expect(editor).toHaveValue(large);
    expect(screen.getByRole('alert')).toHaveTextContent(/full input is preserved/);
    expect(screen.getByTitle('Preview')).toHaveAttribute('sandbox','allow-scripts');
    expect(screen.getByTitle('Preview').getAttribute('sandbox')).not.toContain('allow-same-origin');
    const embedded = '<script>document.body.dataset.ready = "yes"</script><iframe src="https://example.test/embed"></iframe>';
    fireEvent.change(editor,{target:{value:embedded}});
    await waitFor(() => expect(screen.getByTitle('Preview').getAttribute('srcdoc')).toContain(embedded));
  });

  it('shows a useful empty diff and does not reject empty input', () => {
    renderWithToast(<DiffTool />);
    fireEvent.click(screen.getByRole('button',{name:'Compare Texts'}));
    const inlineStatus = screen.getByText('No differences found.', { selector: 'p' });
    expect(inlineStatus).toBeVisible()
    expect(screen.getByRole('status', { name: 'Comparison summary' })).toHaveTextContent('No changes.');
  });
});

describe('statistics copy', () => {
  beforeEach(() => {
    Object.assign(navigator,{clipboard:{writeText:vi.fn().mockResolvedValue(undefined)}});
  });
  it('copies the displayed character, word and line counts', async () => {
    renderWithToast(<StatsPanel text={'Hello world\nfrom DeHTML'} />);
    fireEvent.click(screen.getByRole('button',{name:'Copy statistics'}));
    await waitFor(()=>expect(navigator.clipboard.writeText).toHaveBeenCalledWith('Characters: 23\nWords: 4\nLines: 2\nUTF-8 bytes: 23'));
  });
});
