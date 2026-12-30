import { render, screen, fireEvent, within } from '@testing-library/react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import DiffTool from './DiffTool'
import ToastContainer from '../ToastContainer'
import { ToastProvider } from '../../context/ToastContext'

import { downloadTextFile } from '../../utils/downloadText'

vi.mock('../../utils/downloadText', () => ({ downloadTextFile: vi.fn(() => true) }))

describe('DiffTool', () => {
  const renderTool = () => render(<ToastProvider><DiffTool /><ToastContainer /></ToastProvider>)
  it('announces counts only for a current comparison', () => {
    renderTool()
    const status = screen.getByRole('status', { name: 'Comparison summary' })
    const compare = () => fireEvent.click(screen.getByRole('button', { name: 'Compare Texts' }))
    const change = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
    expect(status).toHaveAttribute('aria-live', 'polite')
    expect(status.textContent).toBe('')
    compare()
    expect(status).toHaveTextContent('No changes. Added: 0, removed: 0, unchanged: 0.')
    change('Original Text:', 'before')
    expect(status.textContent).toBe('')
    change('Modified Text:', 'after')
    compare()
    expect(status).toHaveTextContent('Added: 1, removed: 1, unchanged: 0.')
    change('Original Text:', 'after')
    compare()
    expect(status).toHaveTextContent('No changes. Added: 0, removed: 0, unchanged: 1.')
    fireEvent.click(screen.getByLabelText(/ignore whitespace/i))
    expect(status.textContent).toBe('')
  })

  it('toggles word marks on the existing result without changing either export', () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    renderTool()
    fireEvent.change(screen.getByLabelText('Original Text:'), { target: { value: '<b>old</b>' } })
    fireEvent.change(screen.getByLabelText('Modified Text:'), { target: { value: '<b>new</b>' } })
    fireEvent.click(screen.getByRole('button', { name: 'Compare Texts' }))
    const toggle = screen.getByLabelText('Highlight word changes')
    expect(toggle).not.toBeChecked()
    fireEvent.click(toggle)
    expect(screen.getByText('old').tagName).toBe('MARK')
    expect(screen.getByText('new').tagName).toBe('MARK')
    fireEvent.click(screen.getByRole('button', { name: 'Copy Diff' }))
    fireEvent.click(screen.getByRole('button', { name: 'Download Diff' }))
    const plain = '- <b>old</b>\n+ <b>new</b>'
    expect(writeText).toHaveBeenCalledWith(plain)
    expect(downloadTextFile.mock.lastCall).toContain(plain)
    fireEvent.click(toggle)
    expect(screen.getByText('- <b>old</b>')).toBeInTheDocument()
  })


  it('clears the diff on toggling blank lines and preserves non-blank text on export', () => {
    renderTool()
    fireEvent.change(screen.getByPlaceholderText('Paste original text here...'), { target: { value: '  a\n \nb' } })
    fireEvent.change(screen.getByPlaceholderText('Paste modified text here...'), { target: { value: '  a\nb' } })
    const compare = screen.getByRole('button', { name: 'Compare Texts' })
    const download = screen.getByRole('button', { name: 'Download Diff' })
    fireEvent.click(compare)
    expect(download).toBeEnabled()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Ignore blank lines' }))
    expect(download).toBeDisabled()
    fireEvent.click(compare)
    fireEvent.click(download)
    expect(downloadTextFile.mock.lastCall).toContain('    a\n  b')
  })

  it.each([
    ['both inputs', '  one\r\n', 'two\n\n'],
    ['an empty modified input', 'one', ''],
    ['an empty original input', '', 'two'],
  ])('swaps %s, clears the old result and keeps the settings', (_case, first, second) => {
    renderTool()
    const original = screen.getByLabelText('Original Text:')
    const modified = screen.getByLabelText('Modified Text:')
    const settings = [screen.getByLabelText('Ignore whitespace differences'), screen.getByLabelText('Ignore blank lines')]
    fireEvent.change(original, { target: { value: first } })
    fireEvent.change(modified, { target: { value: second } })
    const before = [original.value, modified.value]
    settings.forEach(setting => fireEvent.click(setting))
    fireEvent.click(screen.getByRole('button', { name: 'Compare Texts' }))
    expect(screen.getByRole('button', { name: 'Copy Diff' })).toBeEnabled()

    fireEvent.click(screen.getByRole('button', { name: 'Swap Texts' }))
    expect([modified.value, original.value]).toEqual(before)
    settings.forEach(setting => expect(setting).toBeChecked())
    expect(screen.queryByText('Difference Output:')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy Diff' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Download Diff' })).toBeDisabled()
  })

  it('shows an explicit no-differences result when both fields are empty', () => {
    renderTool()
    fireEvent.click(screen.getByRole('button', { name: 'Compare Texts' }))
    const inlineStatus = screen.getByText('No differences found.', { selector: 'p' })
    expect(inlineStatus).toBeVisible()
    expect(screen.getByRole('status', { name: 'Comparison summary' })).toHaveTextContent('No changes.')
  })

  it('shows equal, removed and added lines', () => {
    renderTool()
    fireEvent.change(screen.getByPlaceholderText('Paste original text here...'), { target: { value: 'same\nold' } })
    fireEvent.change(screen.getByPlaceholderText('Paste modified text here...'), { target: { value: 'same\nnew\nextra' } })
    fireEvent.click(screen.getByRole('button', { name: 'Compare Texts' }))
    expect(screen.getByText('Difference Output:')).toBeInTheDocument()
    expect(screen.getByText('same')).toBeInTheDocument()
    expect(screen.getByText('- old')).toBeInTheDocument()
    expect(screen.getByText('+ new')).toBeInTheDocument()
    expect(screen.getByText('+ extra')).toBeInTheDocument()
  })

  it.each([
    ['identical inputs', 'a\nb', 'a\nb', 'Added: 0 | Removed: 0 | Unchanged: 2'],
    ['only additions', 'a', 'a\nb\nc', 'Added: 2 | Removed: 0 | Unchanged: 1'],
    ['only removals', 'a\nb', 'a', 'Added: 0 | Removed: 1 | Unchanged: 1'],
    ['mixed changes', 'same\nold', 'same\nnew\nextra', 'Added: 2 | Removed: 1 | Unchanged: 1'],
    ['only a final newline', 'a', 'a\n', 'Added: 0 | Removed: 0 | Unchanged: 1'],
    ['empty inputs', '', '', 'Added: 0 | Removed: 0 | Unchanged: 0'],
  ])('counts lines for %s', (_name, original, modified, expected) => {
    renderTool()
    fireEvent.change(screen.getByLabelText('Original Text:'), { target: { value: original } })
    fireEvent.change(screen.getByLabelText('Modified Text:'), { target: { value: modified } })
    fireEvent.click(screen.getByRole('button', { name: 'Compare Texts' }))
    expect(screen.getByText(/^Added:/)).toHaveTextContent(expected)
  })

  it('clears the counts when inputs or options change, and keeps them out of the copied text', () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    renderTool()
    const compare = () => fireEvent.click(screen.getByRole('button', { name: 'Compare Texts' }))
    const counts = () => screen.queryByText(/^Added:/)
    fireEvent.change(screen.getByLabelText('Original Text:'), { target: { value: 'a' } })
    fireEvent.change(screen.getByLabelText('Modified Text:'), { target: { value: ' a' } })
    compare()
    expect(counts()).toHaveTextContent('Added: 1 | Removed: 1 | Unchanged: 0')
    fireEvent.click(screen.getByRole('button', { name: 'Copy Diff' }))
    expect(writeText).toHaveBeenCalledWith('- a\n+  a')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Ignore whitespace differences' }))
    expect(counts()).toBeNull()
    compare()
    expect(counts()).toHaveTextContent('Added: 0 | Removed: 0 | Unchanged: 1')
    fireEvent.change(screen.getByLabelText('Modified Text:'), { target: { value: 'b' } })
    expect(counts()).toBeNull()
  })

  it('shows original and modified line numbers without adding them to the exported text', () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    renderTool()
    fireEvent.change(screen.getByLabelText('Original Text:'), { target: { value: 'same\nold\nend' } })
    fireEvent.change(screen.getByLabelText('Modified Text:'), { target: { value: 'same\nnew\nextra\nend\n' } })
    fireEvent.click(screen.getByRole('button', { name: 'Compare Texts' }))

    const row = text => {
      const line = screen.getByText(text, { normalizer: value => value }).parentElement
      const gutters = [...line.querySelectorAll('[aria-hidden="true"]')]
      expect(gutters).toHaveLength(2)
      return gutters.map(gutter => gutter.textContent)
    }
    expect(row('  same')).toEqual(['1', '1'])
    expect(row('- old')).toEqual(['2', ''])
    expect(row('+ new')).toEqual(['', '2'])
    expect(row('+ extra')).toEqual(['', '3'])
    expect(row('  end')).toEqual(['3', '4'])
    expect(row('[Final newline added]')).toEqual(['', ''])

    const exported = '  same\n- old\n+ new\n+ extra\n  end\n[Final newline added]'
    fireEvent.click(screen.getByRole('button', { name: 'Copy Diff' }))
    expect(writeText).toHaveBeenCalledWith(exported)
    fireEvent.click(screen.getByRole('button', { name: 'Download Diff' }))
    expect(downloadTextFile).toHaveBeenLastCalledWith(exported, 'comparison.diff.txt')
  })

  describe('long unchanged runs', () => {
    const numbered = (count, prefix = 'line') => Array.from({ length: count }, (_, index) => `${prefix} ${index + 1}`)
    const compare = (original, modified) => {
      renderTool()
      fireEvent.change(screen.getByLabelText('Original Text:'), { target: { value: original.join('\n') } })
      fireEvent.change(screen.getByLabelText('Modified Text:'), { target: { value: modified.join('\n') } })
      fireEvent.click(screen.getByRole('button', { name: 'Compare Texts' }))
    }
    const toggles = () => screen.queryAllByRole('button', { name: /unchanged lines/ })
    const visible = () => screen.getAllByText(/^line \d+$/).map(line => Number(line.textContent.trim().slice(5)))

    it('shows runs of up to ten lines in full', () => {
      compare([...numbered(10), 'old'], [...numbered(10), 'new'])
      expect(toggles()).toHaveLength(0)
      expect(visible()).toHaveLength(10)
    })

    it('collapses a longer run and keeps three lines at each end', () => {
      compare([...numbered(11), 'old'], [...numbered(11), 'new'])
      expect(toggles().map(toggle => toggle.textContent)).toEqual(['Show 5 unchanged lines'])
      expect(visible()).toEqual([1, 2, 3, 9, 10, 11])
      expect(screen.getByText(/^Added:/)).toHaveTextContent('Unchanged: 11')
    })

    it('expands and hides one run in place, with its line numbers', () => {
      const modified = ['new', ...numbered(40)]
      modified.splice(21, 0, 'inserted')
      compare(numbered(40), modified)
      const [first, second] = toggles()
      expect(toggles()).toHaveLength(2)
      expect(first).toHaveAttribute('aria-expanded', 'false')
      fireEvent.click(first)
      expect(first).toHaveAttribute('aria-expanded', 'true')
      expect(first).toHaveTextContent('Hide 14 unchanged lines')
      expect(second).toHaveAttribute('aria-expanded', 'false')
      expect(visible()).toEqual([...numbered(23).keys(), 37, 38, 39].map(index => index + 1))
      const numbers = text => [...screen.getByText(text).parentElement.querySelectorAll('[aria-hidden="true"]')].map(gutter => gutter.textContent)
      expect(numbers('line 10')).toEqual(['10', '11'])
      expect(numbers('line 38')).toEqual(['38', '40'])
      fireEvent.click(first)
      expect(screen.queryByText('line 10')).not.toBeInTheDocument()
    })

    it('copies and downloads every line of a collapsed diff', () => {
      const writeText = vi.fn().mockResolvedValue(undefined)
      vi.stubGlobal('navigator', { clipboard: { writeText } })
      compare([...numbered(30), 'old'], [...numbered(30), 'new'])
      expect(screen.queryByText('line 15')).not.toBeInTheDocument()
      const complete = [...numbered(30).map(line => '  ' + line), '- old', '+ new'].join('\n')
      fireEvent.click(screen.getByRole('button', { name: 'Copy Diff' }))
      expect(writeText).toHaveBeenCalledWith(complete)
      fireEvent.click(screen.getByRole('button', { name: 'Download Diff' }))
      expect(downloadTextFile).toHaveBeenLastCalledWith(complete, 'comparison.diff.txt')
    })

    it('starts collapsed again after a new comparison', () => {
      compare(numbered(30), numbered(30))
      fireEvent.click(toggles()[0])
      fireEvent.change(screen.getByLabelText('Modified Text:'), { target: { value: numbered(29).join('\n') } })
      fireEvent.click(screen.getByRole('button', { name: 'Compare Texts' }))
      expect(toggles()[0]).toHaveAttribute('aria-expanded', 'false')
    })
  })

  it('compares and downloads text split by Unicode line and paragraph separators', () => {
    renderTool()
    fireEvent.change(screen.getByLabelText('Original Text:'), { target: { value: 'same\u2028old\u2029end' } })
    fireEvent.change(screen.getByLabelText('Modified Text:'), { target: { value: 'same\nnew\u2029end' } })
    fireEvent.click(screen.getByRole('button', { name: 'Compare Texts' }))
    expect(screen.getByText('same')).toBeInTheDocument()
    expect(screen.getByText('- old')).toBeInTheDocument()
    expect(screen.getByText('+ new')).toBeInTheDocument()
    expect(screen.getByText('end')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Download Diff' }))
    expect(downloadTextFile).toHaveBeenCalledWith('  same\n- old\n+ new\n  end', 'comparison.diff.txt')
  })

  it('ignores Unicode whitespace on request and copies the original text', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    renderTool()
    const original = 'A\u00a0\u2003B'
    fireEvent.change(screen.getByLabelText('Original Text:'), { target: { value: original } })
    fireEvent.change(screen.getByLabelText('Modified Text:'), { target: { value: 'A B' } })
    const compare = screen.getByRole('button', { name: 'Compare Texts' })
    fireEvent.click(compare)
    fireEvent.click(screen.getByRole('button', { name: 'Download Diff' }))
    expect(downloadTextFile).toHaveBeenLastCalledWith(`- ${original}\n+ A B`, 'comparison.diff.txt')

    fireEvent.click(screen.getByRole('checkbox', { name: 'Ignore whitespace differences' }))
    fireEvent.click(compare)
    const output = screen.getByRole('region', { name: 'Difference Output:' })
    const line = within(output).getByText('A B', { exact: true })
    expect(line.textContent).toBe(`  ${original}`)
    fireEvent.click(screen.getByRole('button', { name: 'Copy Diff' }))
    await screen.findByText('Comparison copied to clipboard!')
    expect(writeText).toHaveBeenCalledExactlyOnceWith(`  ${original}`)
  })

  it('shows a separate marker for a final newline change', () => {
    renderTool()
    fireEvent.change(screen.getByLabelText('Original Text:'), { target: { value: 'hello' } })
    fireEvent.change(screen.getByLabelText('Modified Text:'), { target: { value: 'hello\n' } })
    fireEvent.click(screen.getByRole('button', { name: 'Compare Texts' }))
    expect(screen.getByText('[Final newline added]')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Download Diff' }))
    expect(downloadTextFile).toHaveBeenCalledWith('  hello\n[Final newline added]', 'comparison.diff.txt')
  })

  it('invalidates the displayed result when an input or the whitespace option changes', () => {
    const changes = [
      () => fireEvent.change(screen.getByLabelText('Original Text:'), { target: { value: 'changed' } }),
      () => fireEvent.change(screen.getByLabelText('Modified Text:'), { target: { value: 'changed' } }),
      () => fireEvent.click(screen.getByRole('checkbox', { name: 'Ignore whitespace differences' })),
    ]
    changes.forEach(change => {
      const { unmount } = renderTool()
      fireEvent.change(screen.getByLabelText('Original Text:'), { target: { value: 'a' } })
      fireEvent.change(screen.getByLabelText('Modified Text:'), { target: { value: 'b' } })
      fireEvent.click(screen.getByRole('button', { name: 'Compare Texts' }))
      expect(screen.getByText('Difference Output:')).toBeInTheDocument()
      change()
      expect(screen.queryByText('Difference Output:')).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Download Diff' })).toBeDisabled()
      unmount()
    })
  })

  afterEach(() => vi.unstubAllGlobals())

  it('copies exactly the downloaded output and reports success', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    renderTool()
    fireEvent.change(screen.getByLabelText('Original Text:'), { target: { value: 'same\nold' } })
    fireEvent.change(screen.getByLabelText('Modified Text:'), { target: { value: 'same\nnew\n' } })
    fireEvent.click(screen.getByRole('button', { name: 'Compare Texts' }))
    fireEvent.click(screen.getByRole('button', { name: 'Copy Diff' }))
    expect(await screen.findByText('Comparison copied to clipboard!')).toBeInTheDocument()
    const formatted = '  same\n- old\n+ new\n[Final newline added]'
    expect(writeText).toHaveBeenCalledExactlyOnceWith(formatted)
    fireEvent.click(screen.getByRole('button', { name: 'Download Diff' }))
    expect(downloadTextFile).toHaveBeenLastCalledWith(formatted, 'comparison.diff.txt')
  })

  it('disables copying before comparison, for empty results, and after edits', () => {
    renderTool()
    const copy = screen.getByRole('button', { name: 'Copy Diff' })
    const compare = screen.getByRole('button', { name: 'Compare Texts' })
    expect(copy).toBeDisabled()
    fireEvent.click(compare)
    expect(copy).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Original Text:'), { target: { value: 'old' } })
    fireEvent.click(compare)
    expect(copy).toBeEnabled()
    fireEvent.change(screen.getByLabelText('Modified Text:'), { target: { value: 'new' } })
    expect(copy).toBeDisabled()
  })

  it('reports clipboard rejection without claiming success', async () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) } })
    renderTool()
    fireEvent.change(screen.getByLabelText('Modified Text:'), { target: { value: 'new' } })
    fireEvent.click(screen.getByRole('button', { name: 'Compare Texts' }))
    fireEvent.click(screen.getByRole('button', { name: 'Copy Diff' }))
    expect(await screen.findByText('Failed to copy to clipboard.')).toBeInTheDocument()
    expect(screen.queryByText('Comparison copied to clipboard!')).not.toBeInTheDocument()
  })

  it('copies and downloads a standard unified diff without changing the existing exports', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    renderTool()
    fireEvent.change(screen.getByLabelText('Original Text:'), { target: { value: 'same\nold' } })
    fireEvent.change(screen.getByLabelText('Modified Text:'), { target: { value: 'same\nnew\n' } })
    const copyUnified = screen.getByRole('button', { name: 'Copy Unified Diff' })
    const downloadUnified = screen.getByRole('button', { name: 'Download Unified Diff' })
    expect(copyUnified).toBeDisabled()
    expect(downloadUnified).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Compare Texts' }))
    expect(copyUnified).toBeEnabled()
    expect(downloadUnified).toBeEnabled()
    const expected = '--- a/original.txt\n+++ b/original.txt\n@@ -1,2 +1,2 @@\n same\n-old\n\\ No newline at end of file\n+new\n'
    fireEvent.click(copyUnified)
    expect(await screen.findByText('Unified diff copied to clipboard!')).toBeInTheDocument()
    expect(writeText).toHaveBeenCalledExactlyOnceWith(expected)
    fireEvent.click(downloadUnified)
    expect(downloadTextFile).toHaveBeenLastCalledWith(expected, 'comparison.patch')
    expect(await screen.findByText('Unified diff downloaded.')).toBeInTheDocument()

    const readable = '  same\n- old\n+ new\n[Final newline added]'
    fireEvent.click(screen.getByRole('button', { name: 'Copy Diff' }))
    expect(writeText).toHaveBeenLastCalledWith(readable)
    fireEvent.click(screen.getByRole('button', { name: 'Download Diff' }))
    expect(downloadTextFile).toHaveBeenLastCalledWith(readable, 'comparison.diff.txt')
  })

  it('disables unified diff export when there are no differences and uses the exact inputs regardless of compare options', () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    renderTool()
    const original = screen.getByLabelText('Original Text:')
    const modified = screen.getByLabelText('Modified Text:')
    fireEvent.change(original, { target: { value: 'a\nb\n' } })
    fireEvent.change(modified, { target: { value: 'a\nb\n' } })
    fireEvent.click(screen.getByRole('button', { name: 'Compare Texts' }))
    expect(screen.getByRole('button', { name: 'Copy Unified Diff' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Download Unified Diff' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Download Diff' })).toBeEnabled()

    fireEvent.change(original, { target: { value: 'a  b\n' } })
    fireEvent.change(modified, { target: { value: 'a b\n' } })
    fireEvent.click(screen.getByRole('checkbox', { name: 'Ignore whitespace differences' }))
    fireEvent.click(screen.getByRole('button', { name: 'Compare Texts' }))
    expect(screen.getByText(/^Added:/)).toHaveTextContent('Added: 0 | Removed: 0 | Unchanged: 1')
    fireEvent.click(screen.getByRole('button', { name: 'Download Unified Diff' }))
    const exactPatch = '--- a/original.txt\n+++ b/original.txt\n@@ -1 +1 @@\n-a  b\n+a b\n'
    expect(downloadTextFile).toHaveBeenLastCalledWith(exactPatch, 'comparison.patch')

    fireEvent.click(screen.getByRole('checkbox', { name: 'Ignore whitespace differences' }))
    expect(screen.getByRole('button', { name: 'Copy Unified Diff' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Download Unified Diff' })).toBeDisabled()
    fireEvent.change(original, { target: { value: 'a\n' } })
    fireEvent.change(modified, { target: { value: 'a\nb\n' } })
    fireEvent.click(screen.getByRole('button', { name: 'Compare Texts' }))
    fireEvent.click(screen.getByRole('button', { name: 'Copy Unified Diff' }))
    expect(writeText).toHaveBeenCalledExactlyOnceWith('--- a/original.txt\n+++ b/original.txt\n@@ -1 +1,2 @@\n a\n+b\n')
  })

  it('clears the comparison', () => {
    renderTool()
    fireEvent.change(screen.getByPlaceholderText('Paste original text here...'), { target: { value: 'a' } })
    fireEvent.change(screen.getByPlaceholderText('Paste modified text here...'), { target: { value: 'b' } })
    fireEvent.click(screen.getByRole('button', { name: 'Compare Texts' }))
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    expect(screen.queryByText('Difference Output:')).not.toBeInTheDocument()
    expect(screen.getByPlaceholderText('Paste original text here...')).toHaveValue('')
  })

  it('announces added/removed/unchanged counts in a polite status region after a comparison', () => {
    renderTool()
    fireEvent.change(screen.getByLabelText('Original Text:'), { target: { value: 'same\nold' } })
    fireEvent.change(screen.getByLabelText('Modified Text:'), { target: { value: 'same\nnew\nextra' } })
    fireEvent.click(screen.getByRole('button', { name: 'Compare Texts' }))
    const summary = screen.getByText(/Comparison complete: 2 added, 1 removed, 1 unchanged/)
    const live = summary.closest('[role="status"]')
    expect(live).toHaveAttribute('aria-live', 'polite')
  })

  it('announces a zero-change comparison as unchanged', () => {
    renderTool()
    fireEvent.change(screen.getByLabelText('Original Text:'), { target: { value: 'a\nb' } })
    fireEvent.change(screen.getByLabelText('Modified Text:'), { target: { value: 'a\nb' } })
    fireEvent.click(screen.getByRole('button', { name: 'Compare Texts' }))
    expect(screen.getByText(/No differences found: 2 unchanged/)).toBeInTheDocument()
  })

  it('announces an empty comparison clearly', () => {
    renderTool()
    fireEvent.click(screen.getByRole('button', { name: 'Compare Texts' }))
    expect(screen.getByText(/No differences found: 0 unchanged/)).toBeInTheDocument()
  })

  it('resets the announced summary when the result is invalidated', () => {
    renderTool()
    fireEvent.change(screen.getByLabelText('Original Text:'), { target: { value: 'a' } })
    fireEvent.change(screen.getByLabelText('Modified Text:'), { target: { value: 'b' } })
    fireEvent.click(screen.getByRole('button', { name: 'Compare Texts' }))
    expect(screen.getByText(/Comparison complete:/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Modified Text:'), { target: { value: 'c' } })
    expect(screen.queryByText(/Comparison complete:/)).toBeNull()
    expect(screen.queryByText(/No differences found:/)).toBeNull()
  })
})
