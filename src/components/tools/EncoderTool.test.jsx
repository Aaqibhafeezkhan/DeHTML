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
  it('exposes exactly one pressed mode before and after each switch', () => {
    renderTool()
    const modes = ['Encode HTML Entities', 'Decode HTML Entities', 'Encode URL Component', 'Decode URL Component']
      .map(name => screen.getByRole('button', { name }))
    const check = active => {
      for (const button of modes) expect(button).toHaveAttribute('aria-pressed', String(button === active))
    }
    check(modes[0])
    for (const active of [...modes.slice(1), modes[0]]) {
      fireEvent.click(active)
      check(active)
    }
  })

  it('encodes entities', async () => {
    renderTool()
    fireEvent.change(screen.getByPlaceholderText('Paste your text to encode here...'), { target: { value: '<div>A & B</div>' } })
    fireEvent.click(screen.getByRole('button', { name: 'Encode' }))
    await waitFor(() => expect(screen.getAllByRole('textbox')[1]).toHaveValue('&lt;div&gt;A &amp; B&lt;/div&gt;'))
  })

  it('keeps quotes in HTML text and escapes both kinds of quotes for an attribute', () => {
    renderTool()
    const input = `<b title="it's"> &amp;`
    fireEvent.change(screen.getByLabelText('Input Text:'), { target: { value: input } })
    const output = screen.getByLabelText('Output Text:')
    const encode = screen.getByRole('button', { name: 'Encode' })
    fireEvent.click(encode)
    expect(output).toHaveValue(`&lt;b title="it's"&gt; &amp;amp;`)

    fireEvent.change(screen.getByLabelText('HTML context'), { target: { value: 'attribute' } })
    expect(output).toHaveValue('')
    fireEvent.click(encode)
    expect(output).toHaveValue('&lt;b title=&quot;it&#39;s&quot;&gt; &amp;amp;')
  })

  it('round-trips non-ASCII code points and leaves literal references intact', () => {
    renderTool()
    const text = '🦊 e\u0301\u00a0&#233;'
    const input = screen.getByLabelText('Input Text:')
    const output = screen.getByLabelText('Output Text:')
    fireEvent.change(input, { target: { value: text } })
    fireEvent.click(screen.getByRole('button', { name: 'Encode' }))
    expect(output.value).toContain('🦊')
    fireEvent.click(screen.getByLabelText('Use numeric references for non-ASCII characters'))
    expect(output).toHaveValue('')
    fireEvent.click(screen.getByRole('button', { name: 'Encode' }))
    expect(output).toHaveValue('&#129418; e&#769;&#160;&amp;#233;')
    const encoded = output.value
    fireEvent.click(screen.getByRole('button', { name: 'Decode HTML Entities' }))
    expect(screen.queryByLabelText('HTML context')).not.toBeInTheDocument()
    fireEvent.change(input, { target: { value: encoded } })
    fireEvent.click(screen.getByRole('button', { name: 'Decode' }))
    expect(output).toHaveValue(text)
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

  describe('URL components', () => {
    const select = (operation) => fireEvent.click(screen.getByRole('button', { name: operation + ' URL Component' }))
    const process = (operation) => fireEvent.click(screen.getByRole('button', { name: operation, exact: true }))

    it.each([
      ['a&b=c?d/e#f:+,%', 'a%26b%3Dc%3Fd%2Fe%23f%3A%2B%2C%25'],
      ['hello world', 'hello%20world'],
      ['café 日本語 😀', 'caf%C3%A9%20%E6%97%A5%E6%9C%AC%E8%AA%9E%20%F0%9F%98%80'],
      ["AZaz09-_.!~*'()", "AZaz09-_.!~*'()"],
      [' \t\n', '%20%09%0A'],
    ])('encodes and round trips %j', (input, encoded) => {
      renderTool()
      select('Encode')
      fireEvent.change(screen.getByLabelText('Input Text:'), { target: { value: input } })
      process('Encode')
      expect(screen.getByLabelText('Output Text:')).toHaveValue(encoded)
      select('Decode')
      expect(screen.getByLabelText('Output Text:')).toHaveValue('')
      fireEvent.change(screen.getByLabelText('Input Text:'), { target: { value: encoded } })
      process('Decode')
      expect(screen.getByLabelText('Output Text:')).toHaveValue(input)
    })

    it('keeps plus signs literal and decodes just one layer', () => {
      renderTool()
      select('Decode')
      fireEvent.change(screen.getByLabelText('Input Text:'), { target: { value: 'a+b%2520%26amp%3B' } })
      process('Decode')
      expect(screen.getByLabelText('Output Text:')).toHaveValue('a+b%20&amp;')
    })

    it.each(['%', '%2', '%GG', '%E0%A4%A', '%FF', '%ED%A0%80'])('reports malformed URL component %j', (input) => {
      renderTool()
      select('Decode')
      fireEvent.change(screen.getByLabelText('Input Text:'), { target: { value: input } })
      process('Decode')
      expect(screen.getByText('Cannot decode URL component: malformed percent encoding or invalid UTF-8.')).toBeInTheDocument()
      expect(screen.getByLabelText('Output Text:')).toHaveValue('')
      expect(screen.getByRole('button', { name: 'Download' })).toBeDisabled()
      expect(screen.queryByText('Text decoded successfully!')).not.toBeInTheDocument()
    })

    it('reports invalid Unicode when encoding', () => {
      renderTool()
      select('Encode')
      fireEvent.change(screen.getByLabelText('Input Text:'), { target: { value: '\uD800' } })
      process('Encode')
      expect(screen.getByText('Cannot encode URL component: input contains invalid Unicode.')).toBeInTheDocument()
      expect(screen.getByLabelText('Output Text:')).toHaveValue('')
    })

    it('copies and downloads URL output, and clears it when returning to HTML', async () => {
      renderTool()
      const filenames = []
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () {
        filenames.push(this.download)
      })
      select('Encode')
      fireEvent.change(screen.getByLabelText('Input Text:'), { target: { value: '<a>&' } })
      process('Encode')
      fireEvent.click(screen.getByRole('button', { name: 'Copy' }))
      await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledWith('%3Ca%3E%26'))
      fireEvent.click(screen.getByRole('button', { name: 'Download' }))
      expect(filenames).toEqual(['encoded.url.txt'])
      fireEvent.click(screen.getByRole('button', { name: 'Encode HTML Entities' }))
      expect(screen.getByLabelText('Output Text:')).toHaveValue('')
      expect(screen.getByRole('button', { name: 'Download' })).toBeDisabled()
      process('Encode')
      expect(screen.getByLabelText('Output Text:')).toHaveValue('&lt;a&gt;&amp;')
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
