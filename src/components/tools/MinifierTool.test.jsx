import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import MinifierTool from './MinifierTool'
import ToastContainer from '../ToastContainer'
import { ToastProvider } from '../../context/ToastContext'

const renderTool = () => render(<ToastProvider><MinifierTool /><ToastContainer /></ToastProvider>)

beforeEach(() => {
  Object.assign(navigator, { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } })
})

describe('MinifierTool', () => {
  it('handles empty input', () => {
    renderTool()
    fireEvent.click(screen.getByRole('button', { name: 'Minify Code' }))
    expect(screen.getByText('Please enter some code to minify')).toBeInTheDocument()
  })

  it.each([
    [
      'quoted content',
      `.notice::before { content: "Please   read\n  the instructions"; }`,
      `.notice::before{content:"Please   read\n  the instructions";}`,
    ],
    [
      'a quoted URL',
      "a { background: url('images/my  file  : name.svg'); color: red; }",
      "a{background:url('images/my  file  : name.svg');color:red;}",
    ],
    [
      'escaped quotes, escaped backslashes, and comment-like string contents',
      String.raw`a /* discard */ , b { content: 'it\'s   here\' /* keep */ \\' "say \"hello\"   now"; }`,
      String.raw`a,b{content:'it\'s   here\' /* keep */ \\' "say \"hello\"   now";}`,
    ],
  ])('preserves whitespace inside %s when minifying CSS', (_case, input, expected) => {
    renderTool()
    fireEvent.click(screen.getByRole('button', { name: 'CSS minification mode' }))
    fireEvent.change(screen.getByLabelText('Original CSS Code'), { target: { value: input } })
    fireEvent.click(screen.getByRole('button', { name: 'Minify Code' }))
    expect(screen.getByLabelText('Minified Result')).toHaveValue(expected)
  })

  it('minifies html', () => {
    renderTool()
    fireEvent.change(screen.getByPlaceholderText('Paste your HTML here...'), { target: { value: '<div>  <!-- x --> <span> hi </span> </div>' } })
    fireEvent.click(screen.getByRole('button', { name: 'Minify Code' }))
    expect(screen.getByPlaceholderText('Minified output will appear here...')).toHaveValue('<div><span> hi </span></div>')
  })

  it('preserves meaningful whitespace inside pre, code, and textarea elements', () => {
    renderTool()
    const input = '<div>  <pre>\n  <code><span>a</span>   <span>b</span></code>\n</pre>  <textarea>\n  hello\n</textarea>  <pre><span>unclosed</span>   <div>kept</div>  </div>'
    fireEvent.change(screen.getByPlaceholderText('Paste your HTML here...'), { target: { value: input } })
    fireEvent.click(screen.getByRole('button', { name: 'Minify Code' }))
    expect(screen.getByPlaceholderText('Minified output will appear here...')).toHaveValue(
      '<div><pre>\n  <code><span>a</span>   <span>b</span></code>\n</pre><textarea>\n  hello\n</textarea><pre><span>unclosed</span>   <div>kept</div>  </div>',
    )
  })

  it('preserves whitespace in a standalone code element', () => {
    renderTool()
    const input = '<code><span>a</span>   <span>b</span>   <div>c</div></code>'
    fireEvent.change(screen.getByPlaceholderText('Paste your HTML here...'), { target: { value: input } })
    fireEvent.click(screen.getByRole('button', { name: 'Minify Code' }))
    expect(screen.getByPlaceholderText('Minified output will appear here...')).toHaveValue(input)
  })

  it.each(['pre', 'code', 'textarea'])('preserves whitespace after a %s start tag with a trailing slash', (tag) => {
    renderTool()
    const input = `<${tag} /><span>a</span>   <div>b</div></${tag}>`
    fireEvent.change(screen.getByPlaceholderText('Paste your HTML here...'), { target: { value: input } })
    fireEvent.click(screen.getByRole('button', { name: 'Minify Code' }))
    expect(screen.getByPlaceholderText('Minified output will appear here...')).toHaveValue(input)
  })

  it('minifies css and js', () => {
    renderTool()
    fireEvent.click(screen.getByRole('button', { name: 'CSS minification mode' }))
    fireEvent.change(screen.getByPlaceholderText('Paste your CSS here...'), { target: { value: 'a { color: red; padding: 0 1px; }' } })
    fireEvent.click(screen.getByRole('button', { name: 'Minify Code' }))
    expect(screen.getByPlaceholderText('Minified output will appear here...')).toHaveValue('a{color:red;padding:0 1px;}')

    fireEvent.click(screen.getByRole('button', { name: 'JS minification mode' }))
    fireEvent.change(screen.getByPlaceholderText('Paste your JS here...'), { target: { value: 'const x = 1 + 2; // comment' } })
    fireEvent.click(screen.getByRole('button', { name: 'Minify Code' }))
    expect(screen.getByPlaceholderText('Minified output will appear here...')).toHaveValue('const x=1+2;')
  })

  it.each([
    [
      'quoted strings',
      [
        'const url = "https://example.com/a//b"; // remove this',
        String.raw`const single = 'it\'s /* text */  // text';`,
        String.raw`const double = "say \"hi\"  /* text */  // text";`,
      ].join('\n'),
      [
        'const url="https://example.com/a//b";',
        String.raw`const single='it\'s /* text */  // text';`,
        String.raw`const double="say \"hi\"  /* text */  // text";`,
      ].join('\n'),
    ],
    [
      'templates and nested interpolation',
      [
        'const message = `Use \\` and // /* text */',
        '  ${ `nested // /* text */ ${ 1 /* remove this */ + 2 }` }`; // remove this too',
      ].join('\n'),
      [
        'const message=`Use \\` and // /* text */',
        '  ${`nested // /* text */ ${1+2}`}`;',
      ].join('\n'),
    ],
    [
      'regular expressions alongside division',
      [
        String.raw`const pattern = /a\/\/  [/*]b/gi; /* remove this */`,
        String.raw`if (pattern) /[//]/.test("x"); // remove this too`,
        'const ratio = 4 / /* divisor */ 2;',
      ].join('\n'),
      [
        String.raw`const pattern= /a\/\/  [/*]b/gi;`,
        String.raw`if(pattern)/[//]/.test("x");`,
        'const ratio=4 / 2;',
      ].join('\n'),
    ],
    [
      'line breaks and token separators',
      'function f() { return /*\nremove this */ 1; }\nconst/**/c = 1 + /* remove this too */ +2;',
      'function f(){return\n1;}\nconst c=1+ +2;',
    ],
    [
      'unclassified slash after a closing brace',
      'if (true) {} /[//]/.test("x");',
      'if(true){} /[//]/.test("x");',
    ],
  ])('minifies JS without changing %s', (_name, input, output) => {
    renderTool()
    fireEvent.click(screen.getByRole('button', { name: 'JS minification mode' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Original JS Code' }), { target: { value: input } })
    fireEvent.click(screen.getByRole('button', { name: 'Minify Code' }))
    expect(screen.getByRole('textbox', { name: 'Minified Result' })).toHaveValue(output)
  })

  it('copies and clears output', async () => {
    renderTool()
    fireEvent.change(screen.getByPlaceholderText('Paste your HTML here...'), { target: { value: '<p>Hello</p>' } })
    fireEvent.click(screen.getByRole('button', { name: 'Minify Code' }))
    fireEvent.click(screen.getByRole('button', { name: 'Copy Output' }))
    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledWith('<p>Hello</p>'))
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    expect(screen.getByPlaceholderText('Paste your HTML here...')).toHaveValue('')
    expect(screen.getByPlaceholderText('Minified output will appear here...')).toHaveValue('')
  })
})
