import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { downloadTextFile } from '../../utils/downloadText'
import { minifyHtmlSafely } from '../../utils/textTools'
import MinifierTool from './MinifierTool'
import ToastContainer from '../ToastContainer'
import { ToastProvider } from '../../context/ToastContext'

vi.mock('../../utils/downloadText', () => ({ downloadTextFile: vi.fn(() => true) }))

const renderTool = () => render(<ToastProvider><MinifierTool /><ToastContainer /></ToastProvider>)

beforeEach(() => {
  vi.clearAllMocks()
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

  it.each([
    ['double', `data-fragment="<span> </span>" title='120 > 90'`],
    ['single', `data-fragment='120 > 90; <div>   </div>'`],
  ])('preserves %s-quoted HTML attributes without preserving whitespace between elements', (_quote, attributes) => {
    renderTool()
    const input = `<section>  <!-- remove -->  <div ${attributes}>content</div>  <div>next</div>  </section>`
    fireEvent.change(screen.getByPlaceholderText('Paste your HTML here...'), { target: { value: input } })
    fireEvent.click(screen.getByRole('button', { name: 'Minify Code' }))
    expect(screen.getByPlaceholderText('Minified output will appear here...')).toHaveValue(
      `<section><div ${attributes}>content</div><div>next</div></section>`,
    )
  })

  it('preserves script and style contents as raw text when minifying html', () => {
    renderTool()
    const input = '<DIV>  <!-- x --> <SCRIPT type="text/javascript">const markup = "<div> </div>"; const comment = "<!-- keep -->";</SCRIPT>  <style data-x="1">.example::after { content: "<div> </div> <!-- keep -->"; }</style>  </DIV>'
    fireEvent.change(screen.getByPlaceholderText('Paste your HTML here...'), { target: { value: input } })
    fireEvent.click(screen.getByRole('button', { name: 'Minify Code' }))
    expect(screen.getByPlaceholderText('Minified output will appear here...')).toHaveValue(
      '<DIV><SCRIPT type="text/javascript">const markup = "<div> </div>"; const comment = "<!-- keep -->";</SCRIPT>  <style data-x="1">.example::after { content: "<div> </div> <!-- keep -->"; }</style></DIV>',
    )
  })

  it('does not treat script-loader or style-panel custom elements as raw text', () => {
    renderTool()
    const input = '<section>  <script-loader>  <!-- remove -->  <div>one</div>  </script-loader>  <style-panel>  <!-- remove -->  <div>two</div>  </style-panel>  </section>'
    fireEvent.change(screen.getByPlaceholderText('Paste your HTML here...'), { target: { value: input } })
    fireEvent.click(screen.getByRole('button', { name: 'Minify Code' }))
    expect(screen.getByPlaceholderText('Minified output will appear here...')).toHaveValue(
      '<section><script-loader><div>one</div></script-loader>  <style-panel><div>two</div></style-panel></section>',
    )
  })

  it('keeps a double-escaped script region opaque when minifying html', () => {
    renderTool()
    const input = '<div>  <script><!-- <script> const a = 1; </script> const comment = "<!-- keep -->"; </script>  <span>after</span>  </div>'
    fireEvent.change(screen.getByPlaceholderText('Paste your HTML here...'), { target: { value: input } })
    fireEvent.click(screen.getByRole('button', { name: 'Minify Code' }))
    expect(screen.getByPlaceholderText('Minified output will appear here...')).toHaveValue(
      '<div><script><!-- <script> const a = 1; </script> const comment = "<!-- keep -->"; </script>  <span>after</span></div>',
    )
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

  it('preserves leading and trailing whitespace in text nodes', () => {
    renderTool()
    const input = screen.getByPlaceholderText('Paste your HTML here...')
    const output = screen.getByPlaceholderText('Minified output will appear here...')
    fireEvent.change(input, { target: { value: '  Keep this spacing  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Minify Code' }))
    expect(output).toHaveValue('  Keep this spacing  ')

    fireEvent.change(input, { target: { value: '  Hello <strong>world</strong>  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Minify Code' }))
    expect(output).toHaveValue('  Hello <strong>world</strong>  ')

    fireEvent.change(input, { target: { value: 'foo<!-- first -->   <!-- second -->bar' } })
    fireEvent.click(screen.getByRole('button', { name: 'Minify Code' }))
    expect(output).toHaveValue('foo   bar')

    fireEvent.change(input, { target: { value: '<div>  hello</div>' } })
    fireEvent.click(screen.getByRole('button', { name: 'Minify Code' }))
    expect(output).toHaveValue('<div>  hello</div>')

    fireEvent.change(input, { target: { value: '<div>hello  </div>' } })
    fireEvent.click(screen.getByRole('button', { name: 'Minify Code' }))
    expect(output).toHaveValue('<div>hello  </div>')

    fireEvent.change(input, { target: { value: '  <div>hello</div>  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Minify Code' }))
    expect(output).toHaveValue('  <div>hello</div>  ')
  })

  it('preserves an all-whitespace HTML text fragment', () => {
    expect(minifyHtmlSafely('   ')).toBe('   ')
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
      'source directives and their line boundaries',
      '//# sourceURL=app.js\r\nconst a = 1; // remove\n//@ sourceMappingURL=legacy.map\nconst b = 2;\n//# sourceMappingURL=data:application/json;base64,e30=',
      '//# sourceURL=app.js\nconst a=1;\n//@ sourceMappingURL=legacy.map\nconst b=2;\n//# sourceMappingURL=data:application/json;base64,e30=',
    ],
    [
      'directive-like strings, templates and ordinary comments',
      'const a = "//# sourceURL=file"; // sourceURL=ignored\nconst b = `//@ sourceMappingURL=literal`; //# sourceURL=bad extra\n//@ sourceURL=ok.js',
      'const a="//# sourceURL=file";\nconst b=`//@ sourceMappingURL=literal`;\n//@ sourceURL=ok.js',
    ],
    [
      'adjacent directives followed by a license notice and code',
      '//# sourceURL=a.js\n//@ sourceMappingURL=a.map\n/*! keep */ let a = 1;',
      '//# sourceURL=a.js\n//@ sourceMappingURL=a.map\n/*! keep */let a=1;',
    ],
    [
      'explicit license notices in their original order',
      '/*!  A  */ /* remove */ const x = 1; /** @license MIT */ const y = 2; // gone\n/* @preserve B */',
      '/*!  A  */const x=1;/** @license MIT */const y=2;/* @preserve B */',
    ],
    [
      'division before a notice and a notice at the end of an interpolation',
      'const x = 4 / /*! keep */ 2; const y = `${x /*! inner */}`;',
      'const x=4 / /*! keep */2;const y=`${x/*! inner */}`;',
    ],
    [
      'a line break before a license comment after return',
      'function f() { return\n/*! legal */ value; }',
      'function f(){return/*! legal */\nvalue;}',
    ],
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

  it.each([
    [' { "data": [ true, false, null, {}, [ ] ] } ', '{"data":[true,false,null,{},[]]}'],
    ['\n[ 9007199254740993, -0, 1.20e+400 ]\t', '[9007199254740993,-0,1.20e+400]'],
    [' { "2": "雪  ☃", "1": "a \\" b \\\\ // c" }', '{"2":"雪  ☃","1":"a \\" b \\\\ // c"}'],
    [' "  hello  " ', '"  hello  "'],
  ])('compacts JSON without changing values in %s', (input, expected) => {
    renderTool()
    fireEvent.click(screen.getByRole('button', { name: 'JSON minification mode' }))
    fireEvent.change(screen.getByLabelText('Original JSON Code'), { target: { value: input } })
    fireEvent.click(screen.getByRole('button', { name: 'Minify Code' }))
    expect(screen.getByLabelText('Minified Result')).toHaveValue(expected)
  })

  it.each(['{"x":}', '[1,]', '{"a":1,}', '[/* note */1]', '// note\n{}', '1 2'])(
    'rejects invalid JSON and keeps the original input for correction: %s', (input) => {
      renderTool()
      fireEvent.click(screen.getByRole('button', { name: 'JSON minification mode' }))
      const editor = screen.getByLabelText('Original JSON Code')
      fireEvent.change(editor, { target: { value: input } })
      fireEvent.click(screen.getByRole('button', { name: 'Minify Code' }))
      expect(screen.getByText(/Invalid JSON/)).toBeInTheDocument()
      expect(editor).toHaveValue(input)
      expect(screen.getByLabelText('Minified Result')).toHaveValue('')
      expect(screen.getByRole('button', { name: 'Download' })).toBeDisabled()
    },
  )

  it.each([
    ['HTML', '<p> <!-- note -->hi</p>', 'CSS', 'a { color: red; }', 'a{color:red;}'],
    ['JS', 'let x = 1;', 'JSON', '{ "id": 42 }', '{"id":42}'],
    ['CSS', 'a { color: red; }', 'JS', 'const x = 1 + 2;', 'const x=1+2;'],
    ['JS', 'const x = 1 + 2;', 'HTML', '<p><!-- note -->hi</p>', '<p>hi</p>'],
  ])('invalidates output when switching from %s (%s) to %s', async (from, original, to, input, expected) => {
    renderTool()
    const mode = (name) => screen.getByRole('button', { name: name + ' minification mode' })
    const editor = (name) => screen.getByLabelText('Original ' + name + ' Code')
    const output = screen.getByLabelText('Minified Result')
    const minify = screen.getByRole('button', { name: 'Minify Code' })
    const download = screen.getByRole('button', { name: 'Download' })
    const copy = screen.getByRole('button', { name: 'Copy Output' })

    fireEvent.click(mode(from))
    fireEvent.change(editor(from), { target: { value: original } })
    fireEvent.click(minify)
    expect(output.value).not.toBe('')
    fireEvent.click(mode(from))
    expect(output.value).not.toBe('')
    fireEvent.click(mode(to))
    expect(mode(to)).toHaveAttribute('aria-pressed', 'true')
    expect(mode(from)).toHaveAttribute('aria-pressed', 'false')
    expect(editor(to)).toHaveValue(original)
    expect(output).toHaveValue('')
    expect(download).toBeDisabled()
    fireEvent.click(download)
    fireEvent.click(copy)
    expect(downloadTextFile).not.toHaveBeenCalled()
    expect(navigator.clipboard.writeText).not.toHaveBeenCalled()

    fireEvent.change(editor(to), { target: { value: input } })
    fireEvent.click(minify)
    expect(output).toHaveValue(expected)
    fireEvent.click(download)
    expect(downloadTextFile).toHaveBeenCalledExactlyOnceWith(expected, 'minified.' + to.toLowerCase())
    fireEvent.click(copy)
    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledExactlyOnceWith(expected))
  })

  it('invalidates a result when the input changes without a mode switch', () => {
    renderTool()
    const input = screen.getByLabelText('Original HTML Code')
    fireEvent.change(input, { target: { value: '<p>Old</p>' } })
    fireEvent.click(screen.getByRole('button', { name: 'Minify Code' }))
    expect(screen.getByLabelText('Minified Result')).toHaveValue('<p>Old</p>')
    fireEvent.change(input, { target: { value: '<p>New</p>' } })
    expect(screen.getByLabelText('Minified Result')).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Download' })).toBeDisabled()
  })

  describe('size change', () => {
    const minify = (mode, input) => {
      fireEvent.click(screen.getByRole('button', { name: `${mode} minification mode` }))
      fireEvent.change(screen.getByLabelText(`Original ${mode} Code`), { target: { value: input } })
      fireEvent.click(screen.getByRole('button', { name: 'Minify Code' }))
    }

    it.each([
      ['HTML', '<p> <!-- ☃ -->hi</p>', 'Original 22 bytes, minified 10 bytes. Saved 12 bytes (54.5%).'],
      ['CSS', 'a { color: red; }', 'Original 17 bytes, minified 13 bytes. Saved 4 bytes (23.5%).'],
      ['JS', 'const x = "é";', 'Original 15 bytes, minified 13 bytes. Saved 2 bytes (13.3%).'],
      ['JSON', '{ "a": 1 }', 'Original 10 bytes, minified 7 bytes. Saved 3 bytes (30.0%).'],
      ['HTML', '<!-- only a comment -->', 'Original 23 bytes, minified 0 bytes. Saved 23 bytes (100.0%).'],
    ])('is shown in a status region for %s', (mode, input, expected) => {
      renderTool()
      minify(mode, input)
      expect(screen.getByText(expected)).toHaveAttribute('role', 'status')
    })

    it.each([
      ['the input changes', () => fireEvent.change(screen.getByLabelText('Original CSS Code'), { target: { value: 'b { }' } })],
      ['the mode changes', () => fireEvent.click(screen.getByRole('button', { name: 'JS minification mode' }))],
      ['the tool is cleared', () => fireEvent.click(screen.getByRole('button', { name: 'Clear' }))],
    ])('is removed when %s', (_name, act) => {
      renderTool()
      minify('CSS', 'a { color: red; }')
      const status = screen.getByText(/^Original 17 bytes/)
      act()
      expect(status).toBeInTheDocument()
      expect(status).toBeEmptyDOMElement()
    })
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

  it('keeps repeated double-escaped script regions opaque until the real closing tag', () => {
    const input = '<script><!-- <script>first</script> <!-- <script>second</script> const marker = "<!-- keep -->"; </script><p>after</p>'
    expect(minifyHtmlSafely(input)).toBe(input)
  })

  it('does not mistake a partial closing tag name for the script end tag', () => {
    const input = '<script>const marker = "</script-loader>";</script>  <p>after</p>'
    expect(minifyHtmlSafely(input)).toBe('<script>const marker = "</script-loader>";</script><p>after</p>')
  })

  it('keeps an unclosed style element opaque through the end of the input', () => {
    const input = '<div><style>.example::after { content: "<!-- keep -->"; }<!-- also keep -->'
    expect(minifyHtmlSafely(input)).toBe(input)
  })


  it.each([
    ['a hidden block', '<!--[if mso]>\n  <table>  <tr>  <td>\n<![endif]-->'],
    ['a condition with operators', '<!--[if (gte mso 9)|(IE)]> <p> Outlook </p> <![endif]-->'],
    ['a block that other clients also read', '<!--[if !mso]><!-->  <div>  <!-- kept --> <p>web</p>  </div>  <!--<![endif]-->'],
    ['a block in upper case', '<!--[IF MSO]> <br> <![ENDIF]-->'],
  ])('preserves %s verbatim', (_case, block) => {
    expect(minifyHtmlSafely(block)).toBe(block)
    expect(minifyHtmlSafely(`<div>  ${block}  <p>after</p>  </div>`)).toBe(`<div>${block}<p>after</p></div>`)
  })

  it('removes ordinary comments around conditional comments', () => {
    const first = '<!--[if mso]> <b> one </b> <![endif]-->'
    const second = '<!--[if IE]> <b> two </b> <![endif]-->'
    const input = `<!-- start -->${first}<!-- [if mso] is only mentioned here -->${second}<!-- end -->`
    expect(minifyHtmlSafely(input)).toBe(first + second)
  })

  it('keeps minifying after a conditional comment that is never closed', () => {
    const input = '<!--[if !mso]><!--><div>  <!-- remove -->  <p>text</p>  </div>'
    expect(minifyHtmlSafely(input)).toBe('<!--[if !mso]><!--><div><p>text</p></div>')
  })

  it('keeps script termination aligned after Unicode text', () => {
    const input = '<script>const city = "İstanbul";</script>  <p>after</p>'
    expect(minifyHtmlSafely(input)).toBe('<script>const city = "İstanbul";</script><p>after</p>')
  })

  it('preserves literal tags, comments, and whitespace inside title and textarea', () => {
    const title = '<title>  <b>Hi</b> <!-- kept --> </title>'
    expect(minifyHtmlSafely(`<head>${title}<!-- drop --></head>`)).toBe(`<head>${title}</head>`)
    const textarea = '<textarea>\n  <!-- not a comment -->\n  </textareax>\n  <span>lit</span>\n</textarea>'
    expect(minifyHtmlSafely(`<div>  ${textarea}  <p>after</p>  </div>`)).toBe(`<div>${textarea}<p>after</p></div>`)
  })

  it.each(['xmp', 'iframe', 'noembed', 'noframes'])('keeps %s bodies opaque with surrounding minified markup and lookalike end tags', (tag) => {
    const input = `<div>  <!-- remove -->  <${tag} data-x="1"><b>keep</b> <!-- keep --> </${tag}-fake>  </${tag.toUpperCase()}>  <p>after</p>  </div>`
    expect(minifyHtmlSafely(input)).toBe(
      `<div><${tag} data-x="1"><b>keep</b> <!-- keep --> </${tag}-fake>  </${tag.toUpperCase()}><p>after</p></div>`,
    )
  })

  it('keeps plaintext contents opaque through the end of the input', () => {
    const input = '<div>  <!-- remove -->  <span>before</span>  </div>  <plaintext><b>keep</b> <!-- keep --> </plaintext>  <p>still raw</p>'
    expect(minifyHtmlSafely(input)).toBe(
      '<div><span>before</span></div><plaintext><b>keep</b> <!-- keep --> </plaintext>  <p>still raw</p>',
    )
  })

  it('keeps an unclosed legacy raw-text element opaque through the end of the input', () => {
    const input = '<div>  <!-- remove -->  <xmp><span>keep</span> <!-- also keep -->'
    expect(minifyHtmlSafely(input)).toBe('<div><xmp><span>keep</span> <!-- also keep -->')
  })

})
