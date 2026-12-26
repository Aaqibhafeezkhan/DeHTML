import { render, screen, fireEvent, within } from '@testing-library/react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import DiffTool from './DiffTool'
import ToastContainer from '../ToastContainer'
import { ToastProvider } from '../../context/ToastContext'

import { downloadTextFile } from '../../utils/downloadText'

vi.mock('../../utils/downloadText', () => ({ downloadTextFile: vi.fn(() => true) }))

describe('DiffTool', () => {
  const renderTool = () => render(<ToastProvider><DiffTool /><ToastContainer /></ToastProvider>)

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
    expect(inlineStatus).toHaveAttribute('role', 'status')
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

  it('clears the comparison', () => {
    renderTool()
    fireEvent.change(screen.getByPlaceholderText('Paste original text here...'), { target: { value: 'a' } })
    fireEvent.change(screen.getByPlaceholderText('Paste modified text here...'), { target: { value: 'b' } })
    fireEvent.click(screen.getByRole('button', { name: 'Compare Texts' }))
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    expect(screen.queryByText('Difference Output:')).not.toBeInTheDocument()
    expect(screen.getByPlaceholderText('Paste original text here...')).toHaveValue('')
  })
})
