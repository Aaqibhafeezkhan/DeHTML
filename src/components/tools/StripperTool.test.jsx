import { render, screen, fireEvent, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import StripperTool from './StripperTool'
import ToastContainer from '../ToastContainer'
import { ToastProvider } from '../../context/ToastContext'
import React, { useState } from 'react'

const TestWrapper = ({ initialInput = '<p>Hello <b>World</b></p>', mounted = true }) => {
  const [input, setInput] = useState(initialInput)
  const [output, setOutput] = useState('')
  return <ToastProvider>{mounted && <StripperTool input={input} setInput={setInput} output={output} setOutput={setOutput} />}<ToastContainer /><div data-testid="output-value">{output}</div></ToastProvider>
}

describe('StripperTool', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    Object.assign(navigator, { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } })
  })

  afterEach(() => vi.useRealTimers())

  it.each([
    ['<a href="https://example.org">A <b>site</b></a>', 'A site (https://example.org)'],
    ['See <a href="/a">A</a> and <a href="/a">B</a>', 'See A (/a) and B (/a)'],
    ['<a href="mailto:a@example.org">Email</a>', 'Email (mailto:a@example.org)'],
    ['<a href="/empty"></a>', '/empty'],
    ['<a href="/same">/same</a>', '/same'],
    ['<a>Text</a><a href=" "> only</a>', 'Text only'],
  ])('includes destinations only when requested: %s', (html, expected) => {
    render(<TestWrapper initialInput={html} />)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Include link destinations' }))
    fireEvent.click(screen.getByRole('button', { name: 'Strip HTML Tags' }))
    act(() => vi.advanceTimersByTime(300))
    expect(screen.getByTestId('output-value').textContent).toBe(expected)
  })

  it.each([
    ['an icon-only button', '<button aria-label="Close"><svg><path d="M0 0" /></svg></button>', 'Close'],
    ['an icon-only link', 'Go <a href="/" aria-label=" Home  page "><i class="icon"></i></a> now', 'Go Home page now'],
    ['script and style contents', '<button aria-label="Play"><style>a{}</style><script>b()</script></button>', 'Play'],
    ['visible text', '<button aria-label="Close the dialog"><b>Close</b></button>', 'Close'],
    ['image alt text', '<a href="/" aria-label="Go home"><img src="logo.png" alt="Logo"></a>', 'Logo'],
    ['nested labels', '<div aria-label="Tools"><button aria-label="Copy"><svg aria-label=""></svg></button></div>', 'Copy'],
    ['an empty label', 'a<button aria-label="  "><svg></svg></button>b', 'ab'],
  ])('uses aria-label only as a fallback: %s', (_case, html, expected) => {
    render(<TestWrapper initialInput={html} />)
    fireEvent.click(screen.getByRole('button', { name: 'Strip HTML Tags' }))
    act(() => vi.advanceTimersByTime(300))
    expect(screen.getByTestId('output-value').textContent).toBe(expected)
  })

  it.each([
    ['IDs in reference order', '<button aria-labelledby="b missing a b"></button><span id="a">First</span><span id="b">Second</span>', 'Second First'],
    ['missing IDs', '<button aria-labelledby="missing" aria-label="Fallback"></button>', 'Fallback'],
    ['empty references', '<button aria-labelledby="  " aria-label="Fallback"></button>', 'Fallback'],
    ['an earlier label', '<span id="save">Save</span><button aria-labelledby="save" aria-label="Save"></button>', 'Save'],
    ['a shared label', '<button aria-labelledby="a"></button><button aria-labelledby="a"></button><span id="a">Shared</span>', 'Shared'],
    ['visible button text', '<button aria-labelledby="a">Read</button><span id="a"> me</span>', 'Read me'],
    ['script and style targets', '<button aria-labelledby="s css" aria-label="Text"></button><script id="s">run()</script><style id="css">p{}</style>', 'Text'],
    ['nested markup', '<button aria-labelledby="a"></button><span id="a">Read<script>noop()</script><style>p{}</style><br><img alt="more"></span>', 'Read more'],
    ['an image without alt', '<p><img aria-labelledby="a"></p><p>More</p><span id="a">Photo</span>', 'Photo\nMore'],
    ['unrelated hidden text', '<span hidden>Hidden</span><span aria-hidden="true"> content</span>', 'Hidden content'],
  ])('handles aria-labelledby with %s', (_, html, expected) => {
    render(<TestWrapper initialInput={html} />)
    fireEvent.click(screen.getByRole('button', { name: 'Strip HTML Tags' }))
    act(() => vi.advanceTimersByTime(300))
    expect(screen.getByTestId('output-value').textContent).toBe(expected)
  })

  it('resolves labelled text for batches of controls without repeating shared IDs', () => {
    const count = 120
    const labels = Array.from({ length: count }, (_, i) => `<span id="label-${i}">Label ${i}</span>`).join('')
    const controls = Array.from({ length: count }, (_, i) => `<p><button aria-labelledby="label-${i} label-${i}"></button><button aria-labelledby="label-${i}"></button></p>`).join('')
    render(<TestWrapper initialInput={`${controls}${labels}`} />)
    fireEvent.click(screen.getByRole('button', { name: 'Strip HTML Tags' }))
    act(() => vi.advanceTimersByTime(300))
    expect(screen.getByTestId('output-value').textContent).toBe(Array.from({ length: count }, (_, i) => `Label ${i}`).join('\n'))
  })

  it('shows the destination of an icon-only link after its label', () => {
    render(<TestWrapper initialInput={'<a href="/" aria-label="Home"><svg></svg></a>'} />)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Include link destinations' }))
    fireEvent.click(screen.getByRole('button', { name: 'Strip HTML Tags' }))
    act(() => vi.advanceTimersByTime(300))
    expect(screen.getByTestId('output-value').textContent).toBe('Home (/)')
  })

  it('strips html asynchronously', async () => {
    render(<TestWrapper />)
    fireEvent.click(screen.getByRole('button', { name: 'Strip HTML Tags' }))
    expect(screen.getByRole('button', { name: 'Stripping...' })).toBeDisabled()
    act(() => vi.advanceTimersByTime(300))
    expect(screen.getByTestId('output-value')).toHaveTextContent('Hello World')
  })

  it.each([
    ['pre', '<pre>  alpha\n\n    <span>beta  gamma</span>  </pre>', '  alpha\n\n    beta  gamma  '],
    ['code', '<p>Use <code>  one\n\n    two  </code> next.</p>', 'Use   one\n\n    two   next.'],
    ['textarea', '<textarea>  first &amp; last\n\n    second  </textarea>', '  first & last\n\n    second  '],
    ['nested inline and surrounding blocks', '<p>Before</p><pre><code>  one<br><span>  two</span></code></pre><p>After</p>', 'Before\n  one\n  two\nAfter'],
    ['whitespace-only protected content', '<pre>  \n\n  </pre>', '  \n\n  '],
    ['nested inline script and style', '<p>Before <span><script>ignored()</script>visible<style>p{color:red}</style></span> after</p>', 'Before visible after'],
    ['script and style between blocks', '<p>One</p><script>ignored()</script><style>p{color:red}</style><div>Two</div>', 'One\nTwo'],
    ['script children in preformatted text', '<pre>  left<script>ignored()</script><code>  right</code>  </pre>', '  left  right  '],
    ['escaped script and style examples', '<textarea>&lt;script&gt;example&lt;/script&gt;</textarea><code>&lt;style&gt;x&lt;/style&gt;</code>', '<script>example</script><style>x</style>'],
    ['adjacent navigation and forms', '<nav>Home</nav><nav>About</nav><form>Search</form><form>Subscribe</form>', 'Home\nAbout\nSearch\nSubscribe'],
    ['inline content inside structural elements', '<fieldset><span>First</span><strong>name</strong></fieldset><details>Read <em>more</em></details><dialog>OK</dialog>', 'Firstname\nRead more\nOK'],
    ['ordinary block spacing', '<p>  One </p>\n  <div>Two<br>  Three</div>', 'One\nTwo\nThree'],
    ['reversed list with whitespace', '<ol reversed>\n  <li> A </li>\n  <li>B</li>\n</ol>', '2. A\n1. B'],
    ['reversed list with an explicit start', '<ol reversed start="0"><li>A</li><li>B</li></ol>', '0. A\n-1. B'],
    ['nested reversed lists', '<ol reversed><li>A<ol reversed><li>X</li><li>Y</li></ol></li><li>B</li></ol>', '2. A\n  2. X\n  1. Y\n1. B'],
    ['empty reversed list', '<ol reversed>  </ol>', ''],
    ['empty reversed list items', '<ol reversed><li></li><li>A</li><li>  </li></ol>', '3.\n2. A\n1.'],
    ['ordinary lists', '<ol><li>A<ul><li>X</li></ul></li><li>B</li></ol>', '1. A\n  - X\n2. B'],
    ['ordered list overrides', '<ol start="5"><li>A</li><li value="8">B</li><li>C</li></ol>', '5. A\n8. B\n9. C'],
    ['inline image alternative text', '<p>Read the <img src="guide.png" alt="installation &amp; setup guide" title="ignored"> first.</p>', 'Read the installation & setup guide first.'],
    ['missing, empty, and whitespace-only image alternatives', '<p>Before<img src="one.png"><img src="two.png" alt=""><img src="three.png" alt="  "> after</p>', 'Before after'],
    ['image alternative inside preformatted text', '<pre>  before <img alt="one  two"><br>  after  </pre>', '  before one  two\n  after  '],
    ['empty protected content', '<p>One</p><pre></pre><p>Two</p>', 'One\nTwo'],
  ])('extracts exact plain text for %s', (_, markup, expected) => {
    render(<TestWrapper initialInput={markup} />)
    fireEvent.click(screen.getByRole('button', { name: 'Strip HTML Tags' }))
    act(() => vi.advanceTimersByTime(300))
    expect(screen.getByLabelText('Plain Text Output:')).toHaveValue(expected)
  })

  it('rejects empty input', () => {
    render(<TestWrapper initialInput="   " />)
    fireEvent.click(screen.getByRole('button', { name: 'Strip HTML Tags' }))
    expect(screen.getByText('Please enter some HTML text to strip.')).toBeInTheDocument()
  })

  it('copies output and handles empty output', async () => {
    render(<TestWrapper />)
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }))
    expect(screen.getByText('No text to copy!')).toBeInTheDocument()
    expect(navigator.clipboard.writeText).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Strip HTML Tags' }))
    act(() => vi.advanceTimersByTime(300))
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }))
    await act(async () => {})
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('Hello World')
  })

  it('copies whitespace-only preformatted output exactly', async () => {
    const whitespace = '  \t\n\n  '
    render(<TestWrapper initialInput={`<pre>${whitespace}</pre>`} />)
    fireEvent.click(screen.getByRole('button', { name: 'Strip HTML Tags' }))
    act(() => vi.advanceTimersByTime(300))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy' }))
    })
    expect(navigator.clipboard.writeText).toHaveBeenCalledExactlyOnceWith(whitespace)
  })

  it('reports clipboard failure', async () => {
    navigator.clipboard.writeText.mockRejectedValueOnce(new Error('denied'))
    render(<TestWrapper initialInput="<p>Hello</p>" />)
    fireEvent.click(screen.getByRole('button', { name: 'Strip HTML Tags' }))
    act(() => vi.advanceTimersByTime(300))
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }))
    await act(async () => {})
    expect(screen.getByText('Failed to copy text. Please try again.')).toBeInTheDocument()
  })

  it('cancels a pending result on Reset and allows a fresh strip', () => {
    render(<TestWrapper />)
    fireEvent.click(screen.getByRole('button', { name: 'Strip HTML Tags' }))
    act(() => vi.advanceTimersByTime(100))
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }))
    fireEvent.change(screen.getByLabelText('Input HTML:'), { target: { value: '<p>New</p>' } })
    fireEvent.click(screen.getByRole('button', { name: 'Strip HTML Tags' }))
    act(() => vi.advanceTimersByTime(200))
    expect(screen.getByRole('button', { name: 'Stripping...' })).toBeDisabled()
    expect(screen.getByLabelText('Plain Text Output:')).toHaveValue('')
    act(() => vi.advanceTimersByTime(100))
    expect(screen.getByLabelText('Plain Text Output:')).toHaveValue('New')
  })

  it('does not write to shared output after leaving the tool', () => {
    const view = render(<TestWrapper />)
    fireEvent.click(screen.getByRole('button', { name: 'Strip HTML Tags' }))
    view.rerender(<TestWrapper mounted={false} />)
    act(() => vi.advanceTimersByTime(300))
    expect(screen.getByTestId('output-value')).toBeEmptyDOMElement()
    expect(screen.queryByText('HTML tags stripped successfully!')).not.toBeInTheDocument()
  })

  it('resets both fields', () => {
    render(<TestWrapper />)
    fireEvent.click(screen.getByRole('button', { name: 'Strip HTML Tags' }))
    act(() => vi.advanceTimersByTime(300))
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }))
    expect(screen.getByPlaceholderText('Paste your HTML here...')).toHaveValue('')
    expect(screen.getByPlaceholderText('Stripped text will appear here...')).toHaveValue('')
  })

  it('imports locally without stripping and allows selecting again after reset', async () => {
    render(<TestWrapper />)
    const picker = screen.getByLabelText('Import HTML file')
    const file = new File(['<p>Imported</p>'], 'page.html', { type: 'text/html' })
    Object.defineProperty(file, 'text', { value: vi.fn().mockResolvedValue('<p>Imported</p>') })
    await act(async () => { fireEvent.change(picker, { target: { files: [file] } }) })
    expect(screen.getByLabelText('Input HTML:')).toHaveValue('<p>Imported</p>')
    expect(screen.getByLabelText('Plain Text Output:')).toHaveValue('')
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }))
    await act(async () => { fireEvent.change(picker, { target: { files: [file] } }) })
    expect(file.text).toHaveBeenCalledTimes(2)
    expect(screen.getByLabelText('Input HTML:')).toHaveValue('<p>Imported</p>')
  })

  it('keeps the editor on cancellation or a read failure', async () => {
    render(<TestWrapper />)
    const picker = screen.getByLabelText('Import HTML file')
    fireEvent.change(picker, { target: { files: [] } })
    const file = new File([''], 'bad.htm', { type: 'text/html' })
    Object.defineProperty(file, 'text', { value: vi.fn().mockRejectedValue(new Error('read failed')) })
    await act(async () => { fireEvent.change(picker, { target: { files: [file] } }) })
    expect(screen.getByLabelText('Input HTML:')).toHaveValue('<p>Hello <b>World</b></p>')
    expect(screen.getByText('Failed to read the HTML file.')).toBeInTheDocument()
  })

  it('ignores an import that finishes after reset', async () => {
    render(<TestWrapper />)
    let finish
    const file = new File([''], 'slow.html')
    Object.defineProperty(file, 'text', { value: () => new Promise(resolve => { finish = resolve }) })
    fireEvent.change(screen.getByLabelText('Import HTML file'), { target: { files: [file] } })
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }))
    await act(async () => { finish('<p>Late</p>') })
    expect(screen.getByLabelText('Input HTML:')).toHaveValue('')
  })

  it('separates nested and empty table cells while preserving code whitespace', () => {
    render(<TestWrapper initialInput={'<table><tr><th><strong>Name</strong></th><th></th><th>City</th></tr><tr><td><span>Ada</span> Lovelace</td><td></td><td>London</td></tr></table>'} />);
    fireEvent.click(screen.getByRole('button', { name: 'Strip HTML Tags' }));
    act(() => vi.advanceTimersByTime(300));
    expect(screen.getByTestId('output-value').textContent).toBe('Name\t\tCity\nAda Lovelace\t\tLondon');
  });

  it('keeps whitespace-sensitive code inside table cells intact', () => {
    render(<TestWrapper initialInput={'<table><tr><td><code> a  b </code></td><td>x</td></tr></table>'} />);
    fireEvent.click(screen.getByRole('button', { name: 'Strip HTML Tags' }));
    act(() => vi.advanceTimersByTime(300));
    expect(screen.getByTestId('output-value').textContent).toBe(' a  b \tx');
  });

  describe('form values option', () => {
    const stripWithFormValues = html => {
      const view = render(<TestWrapper initialInput={html} />)
      fireEvent.click(screen.getByRole('checkbox', { name: 'Include form values' }))
      fireEvent.click(screen.getByRole('button', { name: 'Strip HTML Tags' }))
      act(() => vi.advanceTimersByTime(300))
      const value = screen.getByLabelText('Plain Text Output:').value
      view.unmount()
      return value
    }

    it('leaves default output unchanged and is cleared by Reset', () => {
      render(<TestWrapper initialInput={'<label for="n">Name</label><input id="n" value="Ada">'} />)
      fireEvent.click(screen.getByRole('button', { name: 'Strip HTML Tags' }))
      act(() => vi.advanceTimersByTime(300))
      expect(screen.getByLabelText('Plain Text Output:')).toHaveValue('Name')
      fireEvent.click(screen.getByRole('checkbox', { name: 'Include form values' }))
      expect(screen.getByRole('checkbox', { name: 'Include form values' })).toBeChecked()
      fireEvent.click(screen.getByRole('button', { name: 'Reset' }))
      expect(screen.getByRole('checkbox', { name: 'Include form values' })).not.toBeChecked()
    })

    it.each([
      ['text, number and date inputs', '<input type="text" value="Ada"><input type="number" value="42"><input type="date" value="2026-12-28">', 'Ada 42 2026-12-28'],
      ['an untyped input and a spaced value', '<input value="Grace"><input type="text" value="  Hopper  ">', 'Grace Hopper'],
      ['a labelled input', '<label for="n">Name</label><input id="n" value="Ada">', 'Name Ada'],
      ['a wrapping label', '<label>Email <input type="email" value="ada@example.org"></label>', 'Email ada@example.org'],
      ['an aria-label fallback', '<input type="text" aria-label="City" value="London">', 'City London'],
      ['a disabled input', '<label for="d">Plan</label><input id="d" value="Pro" disabled>', 'Plan Pro'],
      ['a submit value', '<input type="submit" value="Send">', 'Send'],
    ])('includes %s without duplicate labels', (_, html, expected) => {
      expect(stripWithFormValues(html)).toBe(expected)
    })

    it.each([
      ['label equals value', '<label for="c">Code</label><input id="c" value="Code">', 'Code'],
      ['aria-label equals value', '<input aria-label="Phone" value="Phone">', 'Phone'],
      ['wrapping label repeats value', '<label><input type="checkbox" value="Subscribe" checked>Subscribe</label>', 'Subscribe'],
    ])('does not repeat a value already shown as its label: %s', (_, html, expected) => {
      expect(stripWithFormValues(html)).toBe(expected)
    })

    it('includes a textarea once and skips empty controls', () => {
      expect(stripWithFormValues('<textarea>Notes</textarea><input value=""><input type="text" value="   ">')).toBe('Notes')
      expect(stripWithFormValues('<input type="text"><textarea></textarea>')).toBe('')
    })

    it('never exposes password, file or hidden values', () => {
      const output = stripWithFormValues('<label>Password <input type="password" value="hunter2"></label><input type="file" value="C:\\Users\\me\\secret.pdf"><input type="hidden" value="csrf-token">')
      expect(output).toBe('Password')
      expect(output).not.toContain('hunter2')
      expect(output).not.toContain('secret.pdf')
      expect(output).not.toContain('csrf-token')
    })

    it('includes checked boxes and radios and skips unchecked ones', () => {
      expect(stripWithFormValues('<input type="checkbox" value="free"><input type="radio" name="plan" value="basic"><input type="checkbox" checked>')).toBe('')
      expect(stripWithFormValues('<input type="checkbox" value="pro" checked><input type="checkbox" value="extra">')).toBe('pro')
      expect(stripWithFormValues('<label><input type="checkbox" value="newsletter" checked> Subscribe</label>')).toBe('Subscribe newsletter')
      expect(stripWithFormValues('<label for="terms">Accept terms</label><input id="terms" type="checkbox" value="accepted" checked>')).toBe('Accept terms accepted')
      expect(stripWithFormValues('<label><input type="radio" name="size" value="M" checked> Medium</label>')).toBe('Medium M')
    })

    it.each([
      ['the selected option only', '<label for="color">Color</label><select id="color"><option>Red</option><option selected>Blue</option><option>Green</option></select>', 'Color Blue'],
      ['the first option when none is marked', '<select><option>Red</option><option>Blue</option></select>', 'Red'],
      ['every selected option of a multi-select', '<select multiple><option selected>Red</option><option>Blue</option><option selected>Green</option></select>', 'Red, Green'],
      ['nothing for an empty multi-select', '<select multiple><option>Red</option><option>Blue</option></select>', ''],
      ['the option displayed by a disabled select', '<select disabled><option>One</option><option selected>Two</option></select>', 'Two'],
      ['nothing for an empty select', '<select></select>', ''],
    ])('selects %s', (_, html, expected) => {
      expect(stripWithFormValues(html)).toBe(expected)
    })

    it('does not repeat a selected option already shown as its label', () => {
      expect(stripWithFormValues('<label for="s">Blue</label><select id="s"><option selected>Blue</option></select>')).toBe('Blue')
    })
  })

  describe('block separator option', () => {
    const stripWithSeparator = (html, label, options = {}) => {
      const view = render(<TestWrapper initialInput={html} />)
      if (label) fireEvent.click(screen.getByRole('radio', { name: label }))
      if (options.includeFormValues) fireEvent.click(screen.getByRole('checkbox', { name: 'Include form values' }))
      fireEvent.click(screen.getByRole('button', { name: 'Strip HTML Tags' }))
      act(() => vi.advanceTimersByTime(300))
      const value = screen.getByLabelText('Plain Text Output:').value
      view.unmount()
      return value
    }

    it('defaults to Single newline and resets back to it', () => {
      render(<TestWrapper initialInput="<p>One</p><p>Two</p>" />)
      expect(screen.getByRole('radio', { name: 'Single newline' })).toBeChecked()
      fireEvent.click(screen.getByRole('radio', { name: 'Blank line' }))
      expect(screen.getByRole('radio', { name: 'Blank line' })).toBeChecked()
      fireEvent.click(screen.getByRole('button', { name: 'Reset' }))
      expect(screen.getByRole('radio', { name: 'Single newline' })).toBeChecked()
    })

    it.each([
      ['Single newline', 'One\nTwo'],
      ['Blank line', 'One\n\nTwo'],
      ['Space', 'One Two'],
    ])('applies %s at adjacent, empty, and whitespace-separated block boundaries', (label, expected) => {
      expect(stripWithSeparator('<p>One</p><p>Two</p>', label)).toBe(expected)
      expect(stripWithSeparator('<p>  One </p>\n  <div></div>\n  <p>Two</p>', label)).toBe(expected)
    })

    it('keeps inline elements, <br>, and preformatted content intact', () => {
      const inline = '<p>Hello <span><b>wor</b>ld</span></p>'
      expect(stripWithSeparator(inline, 'Blank line')).toBe('Hello world')
      expect(stripWithSeparator(inline, 'Space')).toBe('Hello world')

      const withBreak = '<p>Line 1<br>Line 2</p><p>Next</p>'
      expect(stripWithSeparator(withBreak, 'Blank line')).toBe('Line 1\nLine 2\n\nNext')
      expect(stripWithSeparator(withBreak, 'Space')).toBe('Line 1\nLine 2 Next')

      const pre = '<p>Before</p><pre>  a\n\n  b  </pre><p>After</p>'
      expect(stripWithSeparator(pre, 'Blank line')).toBe('Before\n\n  a\n\n  b  \n\nAfter')
      expect(stripWithSeparator(pre, 'Space')).toBe('Before   a\n\n  b   After')
      expect(stripWithSeparator('<pre>  \n\n  </pre>', 'Space')).toBe('  \n\n  ')
      expect(stripWithSeparator('<p>Use <code>  a  b  </code> now.</p><p>End</p>', 'Blank line')).toBe('Use   a  b   now.\n\nEnd')
    })

    it.each([
      ['between blocks', '<p>One</p><br><p>Two</p>', 'One\nTwo', 'One\n\nTwo', 'One\nTwo'],
      ['at the end of a block', '<p>One<br></p><p>Two</p>', 'One\nTwo', 'One\n\nTwo', 'One\nTwo'],
      ['at the start of a block', '<p>One</p><p><br>Two</p>', 'One\nTwo', 'One\n\nTwo', 'One\nTwo'],
      ['surrounded by ordinary whitespace between blocks', '<p>One</p>  <br>  <p>Two</p>', 'One\nTwo', 'One\n\nTwo', 'One\nTwo'],
      ['repeated between blocks', '<p>One</p><br><br><p>Two</p>', 'One\n\nTwo', 'One\n\nTwo', 'One\n\nTwo'],
    ])('preserves explicit <br> breaks %s across all separators', (_, html, newline, blankLine, space) => {
      expect(stripWithSeparator(html, 'Single newline')).toBe(newline)
      expect(stripWithSeparator(html, 'Blank line')).toBe(blankLine)
      expect(stripWithSeparator(html, 'Space')).toBe(space)
    })

    it('preserves form values, accessible labels, and empty list markers', () => {
      const form = '<p><label for="n">Name</label><input id="n" value="Ada"></p><p><button aria-label="Save"><svg></svg></button></p>'
      expect(stripWithSeparator(form, 'Blank line', { includeFormValues: true })).toBe('Name Ada\n\nSave')
      expect(stripWithSeparator(form, 'Space', { includeFormValues: true })).toBe('Name Ada Save')

      const list = '<ol reversed><li></li><li>A</li><li>  </li></ol>'
      expect(stripWithSeparator(list, 'Single newline')).toBe('3.\n2. A\n1.')
      expect(stripWithSeparator(list, 'Blank line')).toBe('3.\n\n2. A\n\n1.')
      expect(stripWithSeparator(list, 'Space')).toBe('3. 2. A 1.')
    })

    it('disables block separator radios while stripping', () => {
      render(<TestWrapper initialInput="<p>One</p><p>Two</p>" />)
      fireEvent.click(screen.getByRole('button', { name: 'Strip HTML Tags' }))
      expect(screen.getByRole('radio', { name: 'Single newline' })).toBeDisabled()
      expect(screen.getByRole('radio', { name: 'Blank line' })).toBeDisabled()
      expect(screen.getByRole('radio', { name: 'Space' })).toBeDisabled()
      act(() => vi.advanceTimersByTime(300))
      expect(screen.getByRole('radio', { name: 'Single newline' })).not.toBeDisabled()
    })
  })

})
