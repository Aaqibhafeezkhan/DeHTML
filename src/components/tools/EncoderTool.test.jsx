import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import EncoderTool from './EncoderTool'
import ToastContainer from '../ToastContainer'
import { ToastProvider } from '../../context/ToastContext'

const renderTool = () => render(<ToastProvider><EncoderTool /><ToastContainer /></ToastProvider>)

beforeEach(() => {
  Object.assign(navigator, { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } })
})

afterEach(() => vi.restoreAllMocks())

describe('EncoderTool', () => {
  it('encodes entities', async () => {
    renderTool()
    fireEvent.change(screen.getByPlaceholderText('Paste your text to encode here...'), { target: { value: '<div>A & B</div>' } })
    fireEvent.click(screen.getByRole('button', { name: 'Encode' }))
    await waitFor(() => expect(screen.getAllByRole('textbox')[1]).toHaveValue('&lt;div&gt;A &amp; B&lt;/div&gt;'))
  })

  it('decodes entities', async () => {
    renderTool()
    fireEvent.click(screen.getByRole('button', { name: 'Decode HTML Entities' }))
    fireEvent.change(screen.getByPlaceholderText('Paste your text to decode here...'), { target: { value: '&lt;strong&gt;Hello&lt;/strong&gt;' } })
    fireEvent.click(screen.getByRole('button', { name: 'Decode' }))
    await waitFor(() => expect(screen.getAllByRole('textbox')[1]).toHaveValue('<strong>Hello</strong>'))
  })

  it.each([
    ['<strong>Hello &amp; welcome</strong>', 'Hello & welcome'],
    ['&amp;lt;strong&amp;gt;', '&lt;strong&gt;'],
  ])('decodes parsed text from %s without decoding twice', (input, expected) => {
    renderTool()
    fireEvent.click(screen.getByRole('button', { name: 'Decode HTML Entities' }))
    fireEvent.change(screen.getByLabelText('Input Text:'), { target: { value: input } })
    fireEvent.click(screen.getByRole('button', { name: 'Decode', exact: true }))
    expect(screen.getByLabelText('Output Text:')).toHaveValue(expected)
  })

  it.each([
    ['Encode', 'Decode', '&lt;p&gt;Hello&lt;/p&gt;'],
    ['Decode', 'Encode', '&lt;p&gt;Hello&lt;/p&gt;'],
  ])('invalidates %s output when switching to %s', (from, to, input) => {
    renderTool()
    const select = (operation) => fireEvent.click(screen.getByRole('button', { name: operation + ' HTML Entities' }))
    const process = (operation) => fireEvent.click(screen.getByRole('button', { name: operation, exact: true }))
    const inputArea = screen.getByLabelText('Input Text:')
    const outputArea = screen.getByLabelText('Output Text:')
    const download = screen.getByRole('button', { name: 'Download' })
    const filenames = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () {
      filenames.push(this.download)
    })

    select(from)
    fireEvent.change(inputArea, { target: { value: input } })
    process(from)
    const oldOutput = outputArea.value
    expect(oldOutput).not.toBe('')
    select(from)
    expect(outputArea).toHaveValue(oldOutput)

    select(to)
    expect(inputArea).toHaveValue(input)
    expect(outputArea).toHaveValue('')
    expect(download).toBeDisabled()
    fireEvent.click(download)
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }))
    expect(filenames).toEqual([])
    expect(navigator.clipboard.writeText).not.toHaveBeenCalled()

    process(to)
    expect(outputArea).toHaveValue(to === 'Decode' ? '<p>Hello</p>' : '&amp;lt;p&amp;gt;Hello&amp;lt;/p&amp;gt;')
    fireEvent.click(download)
    expect(filenames).toEqual([to === 'Decode' ? 'decoded.txt' : 'encoded.html.txt'])
  })

  it('clears the output when the input is edited after processing', () => {
    renderTool()
    const inputArea = screen.getByLabelText('Input Text:')
    const outputArea = screen.getByLabelText('Output Text:')
    fireEvent.change(inputArea, { target: { value: '<p>Hello</p>' } })
    fireEvent.click(screen.getByRole('button', { name: 'Encode', exact: true }))
    expect(outputArea).toHaveValue('&lt;p&gt;Hello&lt;/p&gt;')

    fireEvent.change(inputArea, { target: { value: '<p>Hello!</p>' } })
    expect(inputArea).toHaveValue('<p>Hello!</p>')
    expect(outputArea).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Download' })).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: 'Encode', exact: true }))
    expect(outputArea).toHaveValue('&lt;p&gt;Hello!&lt;/p&gt;')
  })

  it('clears the output when whitespace is pasted after processing', () => {
    renderTool()
    const inputArea = screen.getByLabelText('Input Text:')
    const outputArea = screen.getByLabelText('Output Text:')
    fireEvent.change(inputArea, { target: { value: ' \t ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Encode', exact: true }))
    expect(outputArea).toHaveValue(' \t ')

    inputArea.setSelectionRange(1, 1)
    expect(fireEvent.paste(inputArea, { clipboardData: { getData: () => '\r\n' } })).toBe(false)
    expect(outputArea).toHaveValue('')
  })

  it('still encodes a non-breaking space as an entity', () => {
    renderTool()
    fireEvent.change(screen.getByLabelText('Input Text:'), { target: { value: '\u00a0' } })
    fireEvent.click(screen.getByRole('button', { name: 'Encode', exact: true }))
    expect(screen.getByLabelText('Output Text:')).toHaveValue('&nbsp;')
  })

  describe.each(['Encode', 'Decode'])('%s whitespace', (operation) => {
    it.each(['   ', '\t\t', '\n\n'])('preserves %j and allows copying', async (input) => {
      renderTool()
      fireEvent.click(screen.getByRole('button', { name: operation + ' HTML Entities' }))
      fireEvent.change(screen.getByLabelText('Input Text:'), { target: { value: input } })
      fireEvent.click(screen.getByRole('button', { name: operation, exact: true }))
      expect(screen.getByLabelText('Output Text:')).toHaveValue(input)
      expect(screen.getByRole('button', { name: 'Download' })).toBeEnabled()
      fireEvent.click(screen.getByRole('button', { name: 'Copy' }))
      await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledWith(input))
    })

    it.each([
      [' \t ', 1, 1, '\r\n', ' \r\n\t ', 2],
      [' \t\n ', 1, 3, '\r\n\t', ' \r\n\t ', 3],
    ])('preserves CRLF when pasting into existing whitespace (%j)', async (initial, start, end, pasted, expected, caret) => {
      renderTool()
      fireEvent.click(screen.getByRole('button', { name: operation + ' HTML Entities' }))
      const inputArea = screen.getByLabelText('Input Text:')
      fireEvent.change(inputArea, { target: { value: initial } })
      inputArea.setSelectionRange(start, end)
      expect(fireEvent.paste(inputArea, { clipboardData: { getData: () => pasted } })).toBe(false)
      expect(inputArea).toHaveValue(expected.replace(/\r\n/g, '\n'))
      expect(inputArea.selectionStart).toBe(caret)
      expect(inputArea.selectionEnd).toBe(caret)
      fireEvent.click(screen.getByRole('button', { name: operation, exact: true }))
      fireEvent.click(screen.getByRole('button', { name: 'Copy' }))
      await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledWith(expected))
    })

    it('preserves pasted CRLF when copying output', async () => {
      renderTool()
      fireEvent.click(screen.getByRole('button', { name: operation + ' HTML Entities' }))
      const inputArea = screen.getByLabelText('Input Text:')
      const input = ' \r\n\t\r\n'
      expect(fireEvent.paste(inputArea, { clipboardData: { getData: () => input } })).toBe(false)
      fireEvent.click(screen.getByRole('button', { name: operation, exact: true }))
      expect(screen.getByLabelText('Output Text:')).toHaveValue(' \n\t\n')
      fireEvent.click(screen.getByRole('button', { name: 'Copy' }))
      await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledWith(input))
    })
  })

  it('handles empty input, copy and reset', async () => {
    renderTool()
    fireEvent.click(screen.getByRole('button', { name: 'Encode' }))
    expect(screen.getByText('Please enter some text to process.')).toBeInTheDocument()
    fireEvent.change(screen.getByPlaceholderText('Paste your text to encode here...'), { target: { value: 'hello' } })
    fireEvent.click(screen.getByRole('button', { name: 'Encode' }))
    await waitFor(() => expect(screen.getAllByRole('textbox')[1]).toHaveValue('hello'))
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }))
    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledWith('hello'))
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }))
    expect(screen.getAllByRole('textbox')[0]).toHaveValue('')
    expect(screen.getAllByRole('textbox')[1]).toHaveValue('')
  })
})
