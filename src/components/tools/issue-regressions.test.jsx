import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ToastProvider } from '../../context/ToastContext';
import ToastContainer from '../ToastContainer';
import TabBar from '../TabBar';
import StatsPanel from '../StatsPanel';
import DiffTool from './DiffTool';
import PreviewerTool from './PreviewerTool';
import { computeTextDiff, formatStatsSummary, minifyHtmlSafely } from '../../utils/textTools';
import { downloadTextFile } from '../../utils/downloadText';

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
    expect(formatStatsSummary('Hello world\nfrom DeHTML')).toBe('Characters: 23\nWords: 4\nLines: 2');
  });

  it('does not invoke a download for empty output and revokes temporary URLs', () => {
    expect(downloadTextFile('','empty.txt',{documentRef:{},urlApi:{}})).toBe(false);
    const calls = [];
    const documentRef = { createElement(){return {click(){calls.push('click');}};} };
    const urlApi = { createObjectURL(){calls.push('create');return 'blob:test';}, revokeObjectURL(url){calls.push(url);} };
    expect(downloadTextFile('data','output.txt',{documentRef,urlApi,BlobClass:class{constructor(parts,options){this.parts=parts;this.options=options;}}})).toBe(true);
    expect(calls).toEqual(['create','click','blob:test']);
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

  it('shows an accessible empty preview, preserves large input, and explains iframe behavior', () => {
    renderWithToast(<PreviewerTool />);
    expect(screen.getByText(/No preview input yet/)).toBeInTheDocument();
    expect(screen.getByText(/not an HTML sanitizer/)).toBeInTheDocument();
    const editor = screen.getByRole('textbox');
    const large = '<p>' + 'x'.repeat(500_001) + '</p>';
    fireEvent.change(editor,{target:{value:large}});
    expect(editor).toHaveValue(large);
    expect(screen.getByRole('alert')).toHaveTextContent(/full input is preserved/);
    expect(screen.getByTitle('Preview')).toHaveAttribute('sandbox','');
    expect(screen.getByTitle('Preview').getAttribute('sandbox')).not.toContain('allow-same-origin');
    const embedded = '<script>document.body.dataset.ready = "yes"</script><iframe src="https://example.test/embed"></iframe>';
    fireEvent.change(editor,{target:{value:embedded}});
    expect(screen.getByTitle('Preview')).toHaveAttribute('srcdoc',embedded);
  });

  it('shows a useful empty diff and does not reject empty input', () => {
    renderWithToast(<DiffTool />);
    fireEvent.click(screen.getByRole('button',{name:'Compare Texts'}));
    const inlineStatus = screen.getByText('No differences found.', { selector: 'p' });
    expect(inlineStatus).toHaveAttribute('role', 'status');
  });
});

describe('statistics copy', () => {
  beforeEach(() => {
    Object.assign(navigator,{clipboard:{writeText:vi.fn().mockResolvedValue(undefined)}});
  });
  it('copies the displayed character, word and line counts', async () => {
    renderWithToast(<StatsPanel text={'Hello world\nfrom DeHTML'} />);
    fireEvent.click(screen.getByRole('button',{name:'Copy statistics'}));
    await waitFor(()=>expect(navigator.clipboard.writeText).toHaveBeenCalledWith('Characters: 23\nWords: 4\nLines: 2'));
  });
});
