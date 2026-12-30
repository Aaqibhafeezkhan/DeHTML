import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import FormatterTool from './FormatterTool'
import ToastContainer from '../ToastContainer'
import { ToastProvider } from '../../context/ToastContext'

const renderTool = () => render(<ToastProvider><FormatterTool /><ToastContainer /></ToastProvider>)

beforeEach(() => {
  vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } })
})

describe('FormatterTool', () => {
  it('rejects empty input', () => {
    renderTool()
    fireEvent.click(screen.getByRole('button', { name: 'Format HTML' }))
    expect(screen.getByText('Please enter some HTML to format.')).toBeInTheDocument()
  })

  it('formats nested and void elements', () => {
    renderTool()
    fireEvent.change(screen.getByPlaceholderText('Paste your unformatted HTML here...'), { target: { value: '<div><p>Hello</p><img src="x"><br><input></div>' } })
    fireEvent.click(screen.getByRole('button', { name: 'Format HTML' }))
    const output = screen.getByPlaceholderText('Formatted output will appear here...')
    expect(output.value).toContain('<div>')
    expect(output.value).toContain('<p>Hello</p>')
    expect(output.value).toContain('<img src="x">')
    expect(output.value).toContain('<br>')
  })

  it('preserves text nodes and supports changing indentation with keyboard navigation', async () => {
    const user = userEvent.setup()
    renderTool()
    fireEvent.change(screen.getByLabelText('Input HTML:'), {
      target: { value: '<main><section><p>Text</p></section><hr></main>' },
    })
    const format = screen.getByRole('button', { name: 'Format HTML' })
    const output = screen.getByLabelText('Formatted HTML:')
    const twoSpaces = screen.getByRole('radio', { name: '2 spaces' })
    const fourSpaces = screen.getByRole('radio', { name: '4 spaces' })

    expect(twoSpaces).toBeChecked()
    await user.click(twoSpaces)
    await user.keyboard('{ArrowRight}')
    expect(fourSpaces).toBeChecked()

    await user.click(format)
    expect(output).toHaveValue('<main>\n    <section>\n        <p>Text</p>\n    </section>\n    <hr>\n</main>')

    await user.click(fourSpaces)
    await user.keyboard('{ArrowLeft}')
    expect(twoSpaces).toBeChecked()
    await user.click(format)
    expect(output).toHaveValue('<main>\n  <section>\n    <p>Text</p>\n  </section>\n  <hr>\n</main>')
  })

  it('treats script content as raw text, not markup', () => {
    renderTool()
    const input = '<div><script>const ok = a < b && c > d; const s = "<span>x</span>"; const f = () => 1;</script></div>'
    fireEvent.change(screen.getByLabelText('Input HTML:'), { target: { value: input } })
    fireEvent.click(screen.getByRole('button', { name: 'Format HTML' }))
    expect(screen.getByLabelText('Formatted HTML:')).toHaveValue([
      '<div>',
      '  <script>const ok = a < b && c > d; const s = "<span>x</span>"; const f = () => 1;</script>',
      '</div>',
    ].join('\n'))
  })

  it('treats style content as raw text and matches mixed-case closing tags', () => {
    renderTool()
    const input = '<STYLE>ul > li > a { color: red; }</StYlE><SCRIPT>if (a < b) go();</SCRIPT><p>x</p>'
    fireEvent.change(screen.getByLabelText('Input HTML:'), { target: { value: input } })
    fireEvent.click(screen.getByRole('button', { name: 'Format HTML' }))
    expect(screen.getByLabelText('Formatted HTML:')).toHaveValue([
      '<STYLE>ul > li > a { color: red; }</StYlE>',
      '<SCRIPT>if (a < b) go();</SCRIPT>',
      '<p>x</p>',
    ].join('\n'))
  })

  it('keeps multi-line script content line by line', () => {
    renderTool()
    const input = '<div><script>\nconst a = 1;\nif (a < 2) { go(); }\n</script></div>'
    fireEvent.change(screen.getByLabelText('Input HTML:'), { target: { value: input } })
    fireEvent.click(screen.getByRole('button', { name: 'Format HTML' }))
    expect(screen.getByLabelText('Formatted HTML:')).toHaveValue([
      '<div>',
      '  <script>',
      'const a = 1;',
      'if (a < 2) { go(); }',
      '</script>',
      '</div>',
    ].join('\n'))
  })

  it('preserves blank lines and indentation inside multiline raw text byte-for-byte', () => {
    renderTool()
    const input = '<div><script>const s = `line1\n\n  indented`;</script><style>.a > .b {\n  content: " x ";\n\n  color: red;\n}</style></div>'
    fireEvent.change(screen.getByLabelText('Input HTML:'), { target: { value: input } })
    fireEvent.click(screen.getByRole('button', { name: 'Format HTML' }))
    expect(screen.getByLabelText('Formatted HTML:')).toHaveValue([
      '<div>',
      '  <script>const s = `line1\n\n  indented`;</script>',
      '  <style>.a > .b {\n  content: " x ";\n\n  color: red;\n}</style>',
      '</div>',
    ].join('\n'))
  })

  it('does not end raw text at a tag-like string with a non-delimiter suffix', () => {
    renderTool()
    const input = '<script>const s = "</script.foo>";\nconst t = 1;</script>'
    fireEvent.change(screen.getByLabelText('Input HTML:'), { target: { value: input } })
    fireEvent.click(screen.getByRole('button', { name: 'Format HTML' }))
    expect(screen.getByLabelText('Formatted HTML:')).toHaveValue(input)
  })

  it('finds the closing tag inside a declaration-like token', () => {
    renderTool()
    const input = '<script>const marker = "<!--";</script><p>after</p>'
    fireEvent.change(screen.getByLabelText('Input HTML:'), { target: { value: input } })
    fireEvent.click(screen.getByRole('button', { name: 'Format HTML' }))
    expect(screen.getByLabelText('Formatted HTML:')).toHaveValue([
      '<script>const marker = "<!--";</script>',
      '<p>after</p>',
    ].join('\n'))
  })

  it('splits only the end tag out of a comment token and formats what follows', () => {
    renderTool()
    const input = '<script>const marker = "<!--";</script><p>after</p><!-- trailing comment -->';
    fireEvent.change(screen.getByLabelText('Input HTML:'), { target: { value: input } })
    fireEvent.click(screen.getByRole('button', { name: 'Format HTML' }))
    expect(screen.getByLabelText('Formatted HTML:')).toHaveValue([
      '<script>const marker = "<!--";</script>',
      '<p>after</p>',
      '<!-- trailing comment -->',
    ].join('\n'))
  })

  it('does not end script raw text at a tag-like string with a non-breaking space', () => {
    renderTool()
    const input = '<script>const marker = "</script\u00a0x>"; const after = 1;</script><p>tail</p>'
    fireEvent.change(screen.getByLabelText('Input HTML:'), { target: { value: input } })
    fireEvent.click(screen.getByRole('button', { name: 'Format HTML' }))
    expect(screen.getByLabelText('Formatted HTML:')).toHaveValue([
      '<script>const marker = "</script\u00a0x>"; const after = 1;</script>',
      '<p>tail</p>',
    ].join('\n'))
  })

  it('does not end style raw text at a tag-like string with a non-breaking space', () => {
    renderTool()
    const input = '<style>.a::after { content: "</style\u00a0x"; }</style><p>tail</p>'
    fireEvent.change(screen.getByLabelText('Input HTML:'), { target: { value: input } })
    fireEvent.click(screen.getByRole('button', { name: 'Format HTML' }))
    expect(screen.getByLabelText('Formatted HTML:')).toHaveValue([
      '<style>.a::after { content: "</style\u00a0x"; }</style>',
      '<p>tail</p>',
    ].join('\n'))
  })

  it('ends script raw text at a closing tag with a slash delimiter', () => {
    renderTool()
    const input = '<script>const a = 1;</script/><p>after</p>'
    fireEvent.change(screen.getByLabelText('Input HTML:'), { target: { value: input } })
    fireEvent.click(screen.getByRole('button', { name: 'Format HTML' }))
    expect(screen.getByLabelText('Formatted HTML:')).toHaveValue([
      '<script>const a = 1;</script/>',
      '<p>after</p>',
    ].join('\n'))
  })

  it('ends style raw text at a closing tag with a slash delimiter', () => {
    renderTool()
    const input = '<style>.a { color: red; }</style/><p>after</p>'
    fireEvent.change(screen.getByLabelText('Input HTML:'), { target: { value: input } })
    fireEvent.click(screen.getByRole('button', { name: 'Format HTML' }))
    expect(screen.getByLabelText('Formatted HTML:')).toHaveValue([
      '<style>.a { color: red; }</style/>',
      '<p>after</p>',
    ].join('\n'))
  })

  it('treats the rest of the input as raw text when a script is never closed', () => {
    renderTool()
    const input = '<div><script>const a = 1 < 2;</div>'
    fireEvent.change(screen.getByLabelText('Input HTML:'), { target: { value: input } })
    fireEvent.click(screen.getByRole('button', { name: 'Format HTML' }))
    const output = screen.getByLabelText('Formatted HTML:').value
    expect(output).toContain('const a = 1 < 2;')
    expect(output).toContain('<script>')
  })

  it.each([
    ['adjacent inline elements', '<span>Hello</span><span>world</span>'],
    ['space attached to inline text', '<span> Hello </span><span>world </span>'],
    ['a whitespace-only separator', '<div><span>Hello</span> <strong>world</strong></div>'],
    ['mixed content around nested inline elements', '<p> Hello <em><strong>kind</strong> world</em>! </p>'],
    ['multiline preformatted content', '<pre>  first\n\n    <b>second</b>  \n</pre>'],
  ])('keeps text and spacing in %s', (_, fragment) => {
    renderTool()
    const input = `<main><section><h2>Before</h2></section>${fragment}<footer><p>After</p></footer></main>`
    fireEvent.change(screen.getByLabelText('Input HTML:'), { target: { value: input } })
    fireEvent.click(screen.getByRole('button', { name: 'Format HTML' }))
    const output = screen.getByLabelText('Formatted HTML:').value
    expect(output).toContain(fragment)
    expect(output).toContain('<section>\n    <h2>Before</h2>\n  </section>')
    expect(output).toContain('<footer>\n    <p>After</p>\n  </footer>')
    const parse = (html) => new DOMParser().parseFromString(html, 'text/html')
    const insideText = (html) => [...parse(html).querySelector('main').childNodes]
      .filter(node => node.nodeType !== 3 || node.textContent.trim())
      .map(node => node.textContent)
    expect(insideText(output).slice(1, -1)).toEqual(insideText(input).slice(1, -1))
  })

  it('copies output and resets state', async () => {
    renderTool()
    fireEvent.change(screen.getByPlaceholderText('Paste your unformatted HTML here...'), { target: { value: '<p>Hello</p>' } })
    fireEvent.click(screen.getByRole('button', { name: 'Format HTML' }))
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }))
    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalled())
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }))
    expect(screen.getByPlaceholderText('Paste your unformatted HTML here...')).toHaveValue('')
    expect(screen.getByPlaceholderText('Formatted output will appear here...')).toHaveValue('')
  })

  it('preserves script content and formats the surrounding HTML', () => {
    renderTool()
    const script = '<script data-note=">">\nif (a < b && c > d) {\n  const next = x => x + 1;\n  const label = "<em>";\n}\n</ScRiPt >'
    fireEvent.change(screen.getByLabelText('Input HTML:'), {
      target: { value: `<section><h2>Before</h2>${script}<p>After</p></section>` },
    })
    const format = screen.getByRole('button', { name: 'Format HTML' })
    fireEvent.click(format)

    const expected = `<section>\n  <h2>Before</h2>\n  ${script}\n  <p>After</p>\n</section>`
    expect(screen.getByLabelText('Formatted HTML:')).toHaveValue(expected)
    fireEvent.change(screen.getByLabelText('Input HTML:'), { target: { value: expected } })
    fireEvent.click(format)
    expect(screen.getByLabelText('Formatted HTML:')).toHaveValue(expected)
  })

  it('preserves CSS selectors, strings and comments inside a style element', () => {
    renderTool()
    const style = '<STYLE>\n/* keep < and > */\nmain > p::after { content: "<mark>"; }\n</style>'
    fireEvent.change(screen.getByLabelText('Input HTML:'), {
      target: { value: `<head>${style}<title>Next</title></head>` },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Format HTML' }))
    expect(screen.getByLabelText('Formatted HTML:')).toHaveValue(
      `<head>\n  ${style}\n  <title>Next</title>\n</head>`,
    )
  })

  it.each([
    ['script', 'if (a < b) { const label = "<em>"; }'],
    ['style', 'main > p::after { content: "<mark>"; }'],
  ])('preserves raw text after a trailing slash in <%s>', (tag, code) => {
    renderTool()
    const raw = `<${tag} />\n${code}\n</${tag}>`
    fireEvent.change(screen.getByLabelText('Input HTML:'), {
      target: { value: `<div>${raw}<p>After</p></div>` },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Format HTML' }))
    expect(screen.getByLabelText('Formatted HTML:')).toHaveValue(
      `<div>\n  ${raw}\n  <p>After</p>\n</div>`,
    )
  })

  it('preserves an unclosed raw-text region to the end of the input', () => {
    renderTool()
    const raw = '<script>\nconst label = "<em>";\n// </script-example> is not a closing tag  '
    fireEvent.change(screen.getByLabelText('Input HTML:'), {
      target: { value: `<div><p>Start</p>${raw}` },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Format HTML' }))
    expect(screen.getByLabelText('Formatted HTML:').value).toBe(`<div>\n  <p>Start</p>\n  ${raw}`)
  })

  it('keeps CDATA sections in SVG as they are and formats around them', () => {
    renderTool()
    const cdata = '<![CDATA[ if (a < b && b > c) {\n\n   "</text><g>" } ]]>'
    const input = screen.getByLabelText('Input HTML:')
    const output = screen.getByLabelText('Formatted HTML:')
    const format = html => {
      fireEvent.change(input, { target: { value: html } })
      fireEvent.click(screen.getByRole('button', { name: 'Format HTML' }))
      return output.value
    }

    // An SVG is kept on one line, with or without CDATA.
    const svg = `<svg><text>${cdata}</text><rect width="1"/></svg>`
    expect(format(`<div><hr>${svg}<section><p>After</p></section></div>`)).toBe([
      '<div>',
      '  <hr>',
      `  ${svg}`,
      '  <section>',
      '    <p>After</p>',
      '  </section>',
      '</div>',
    ].join('\n'))
    // Text next to a section stays next to it, and a second section is its own.
    expect(format('<div><p>a <![CDATA[<b>]]> c <![CDATA[>]]></p><hr></div>')).toBe([
      '<div>',
      '  <p>a <![CDATA[<b>]]> c <![CDATA[>]]></p>',
      '  <hr>',
      '</div>',
    ].join('\n'))
    // A section between blocks does not stop the blocks from being formatted.
    expect(format('<![CDATA[<b>]]>\n<div><![CDATA[x]]><section><p>a</p></section></div>')).toBe([
      '<![CDATA[<b>]]>',
      '<div>',
      '  <![CDATA[x]]>',
      '  <section>',
      '    <p>a</p>',
      '  </section>',
      '</div>',
    ].join('\n'))
  })

  it.each([
    ['with tags after it', '<![CDATA[ a > b </text></svg></div>\n<p>After</p>  \n'],
    ['without any closing bracket', '<![CDATA[ a < b  '],
    ['that ends in the middle of its end', '<![CDATA[ <b>]]'],
  ])('keeps an unterminated CDATA section %s to the end of the input', (_name, rest) => {
    renderTool()
    fireEvent.change(screen.getByLabelText('Input HTML:'), { target: { value: `<div><hr><svg><text>${rest}` } })
    fireEvent.click(screen.getByRole('button', { name: 'Format HTML' }))
    expect(screen.getByLabelText('Formatted HTML:').value).toBe(`<div>\n  <hr>\n  <svg>\n    <text>\n      ${rest}`)
  })

  it('formats void, self-closing, and mixed-case tags without closing tags or extra indentation', () => {
    renderTool()
    const input = '<HEAD><META charset="utf-8"><LINK rel="stylesheet" href="a.css"></HEAD><BODY><DIV><IMG src="a.png" alt="a"><BR><hr /><INPUT type="text" /><svg><path d="M0 0" /></svg><P>End</P></DIV></BODY>'
    fireEvent.change(screen.getByLabelText('Input HTML:'), { target: { value: input } })
    fireEvent.click(screen.getByRole('button', { name: 'Format HTML' }))

    expect(screen.getByLabelText('Formatted HTML:')).toHaveValue(
      [
        '<HEAD>',
        '  <META charset="utf-8">',
        '  <LINK rel="stylesheet" href="a.css">',
        '</HEAD>',
        '<BODY>',
        '  <DIV>',
        '    <IMG src="a.png" alt="a"><BR>',
        '    <hr />',
        '    <INPUT type="text" /><svg><path d="M0 0" /></svg>',
        '    <P>End</P>',
        '  </DIV>',
        '</BODY>',
      ].join('\n'),
    )
  })

  it.each([
    [
      'a div',
      '<div/><section><p>a</p></section></div><p>b</p>',
      ['<div/>', '  <section>', '    <p>a</p>', '  </section>', '</div>', '<p>b</p>'],
    ],
    [
      'a custom element',
      '<my-card /><ul><li>a</li></ul></my-card><p>b</p>',
      ['<my-card /><ul><li>a</li></ul></my-card>', '<p>b</p>'],
    ],
    [
      'void elements',
      '<div><hr><hr/><img src="a.png"><img src="b.png"/><ul><li>a</li></ul></div>',
      ['<div>', '  <hr>', '  <hr/>', '  <img src="a.png"><img src="b.png"/>', '  <ul>', '    <li>a</li>', '  </ul>', '</div>'],
    ],
    [
      'svg content',
      '<section><svg><g/><path d="M0 0"/></svg><svg/><p>a</p></section>',
      ['<section>', '  <svg><g/><path d="M0 0"/></svg>', '  <svg/>', '  <p>a</p>', '</section>'],
    ],
    [
      'HTML inside foreignObject',
      '<svg><foreignObject><div/><p>a</p></div></foreignObject><path/></svg><p>b</p>',
      ['<svg><foreignObject><div/><p>a</p></div></foreignObject><path/></svg>', '<p>b</p>'],
    ],
  ])('follows HTML parsing for a trailing slash: %s', (_, input, expected) => {
    renderTool()
    fireEvent.change(screen.getByLabelText('Input HTML:'), { target: { value: input } })
    fireEvent.click(screen.getByRole('button', { name: 'Format HTML' }))
    expect(screen.getByLabelText('Formatted HTML:')).toHaveValue(expected.join('\n'))
  })

  it.each([
    [2, '  '],
    [4, '    '],
  ])('preserves greater-than characters in quoted attributes with %i-space indentation', (width, indent) => {
    renderTool()
    const input = '<p>Check the reading:</p><input name="systolic" value="120 > 90" placeholder="e.g. 120>90"><p>Then submit.</p><input value=\'a>b\' /><img alt="1 > 0"><div title="a>b"><p>x</p></div>'
    if (width === 4) fireEvent.click(screen.getByRole('radio', { name: '4 spaces' }))

    const format = screen.getByRole('button', { name: 'Format HTML' })
    const output = screen.getByLabelText('Formatted HTML:')
    const expected = [
      '<p>Check the reading:</p>',
      '<input name="systolic" value="120 > 90" placeholder="e.g. 120>90">',
      '<p>Then submit.</p>',
      "<input value='a>b' /><img alt=\"1 > 0\">",
      '<div title="a>b">',
      indent + '<p>x</p>',
      '</div>',
    ].join('\n')

    fireEvent.change(screen.getByLabelText('Input HTML:'), { target: { value: input } })
    fireEvent.click(format)
    expect(output).toHaveValue(expected)

    fireEvent.change(screen.getByLabelText('Input HTML:'), { target: { value: expected } })
    fireEvent.click(format)
    expect(output).toHaveValue(expected)
  })


  it.each([
    ['title, single line', '<html><head><title>Use <b>literal</b> text</title></head></html>', ['<html>', '  <head>', '    <title>Use <b>literal</b> text</title>', '  </head>', '</html>']],
    ['textarea, single line', '<form><textarea><strong>Keep this markup as text</strong></textarea></form>', ['<form>', '  <textarea><strong>Keep this markup as text</strong></textarea>', '</form>']],
    ['title, multi-line', '<head><title>Line one\n  <i>two</i>\n</title></head>', ['<head>', '  <title>Line one\n  <i>two</i>\n</title>', '</head>']],
    ['textarea with attributes and surrounding markup', '<div><label>Bio</label><textarea class="bio" rows="3">  first\n    <span>second</span>  </textarea><p>After</p></div>', ['<div>', '  <label>Bio</label>', '  <textarea class="bio" rows="3">  first\n    <span>second</span>  </textarea>', '  <p>After</p>', '</div>']],
    ['uppercase RCDATA tags', '<HEAD><TITLE>A <B>b</B></TITLE></HEAD><TEXTAREA>x <I>y</I></TEXTAREA>', ['<HEAD>', '  <TITLE>A <B>b</B></TITLE>', '</HEAD>', '<TEXTAREA>x <I>y</I></TEXTAREA>']],
    ['markup after a textarea resumes normal formatting', '<div><textarea>a <b>c</b></textarea><section><p>x</p></section></div>', ['<div>', '  <textarea>a <b>c</b></textarea>', '  <section>', '    <p>x</p>', '  </section>', '</div>']],
  ])('preserves RCDATA text in %s', (_, input, expected) => {
    renderTool()
    fireEvent.change(screen.getByLabelText('Input HTML:'), { target: { value: input } })
    fireEvent.click(screen.getByRole('button', { name: 'Format HTML' }))
    expect(screen.getByLabelText('Formatted HTML:')).toHaveValue(expected.join('\n'))
  })

  it.each([
    ['xmp', '<div><xmp>  <b>1 < 2</b> && 3 > 2\n<p></xmp><p>After</p></div>', ['<div>', '  <xmp>  <b>1 < 2</b> && 3 > 2\n<p></xmp>', '  <p>After</p>', '</div>']],
    ['noembed', '<div><noembed><div>a</div></noembed><p>After</p></div>', ['<div>', '  <noembed><div>a</div></noembed>', '  <p>After</p>', '</div>']],
    ['noframes', '<div><noframes><p>a\n</p></noframes><p>After</p></div>', ['<div>', '  <noframes><p>a\n</p></noframes>', '  <p>After</p>', '</div>']],
    ['an iframe between inline elements', '<section><div><b>a</b><iframe src="x"><p>no <frames</p></iframe> <i>b</i></div><p>After</p></section>', ['<section>', '  <div><b>a</b><iframe src="x"><p>no <frames</p></iframe> <i>b</i></div>', '  <p>After</p>', '</section>']],
    ['hidden elements between inline elements', '<div><p><b>a</b><noembed><p>x</p></noembed><b>b</b><noframes><i></noframes><b>c</b></p></div>', ['<div>', '  <p><b>a</b><noembed><p>x</p></noembed><b>b</b><noframes><i></noframes><b>c</b></p>', '</div>']],
    ['uppercase tags with attributes', '<DIV><XMP class="a > b"><I>x</I></xmp ><P>After</P></DIV>', ['<DIV>', '  <XMP class="a > b"><I>x</I></xmp >', '  <P>After</P>', '</DIV>']],
    ['an element with end tags of other elements in it', '<div><xmp></div></script></xmpa></xmp-a></ xmp></xmp><p>After</p></div>', ['<div>', '  <xmp></div></script></xmpa></xmp-a></ xmp></xmp>', '  <p>After</p>', '</div>']],
    ['an end tag with attributes', '<div><script>a</script x="1"><p>After</p></div>', ['<div>', '  <script>a</script x="1">', '  <p>After</p>', '</div>']],
    ['an element without an end tag', '<div><xmp><p>a</p></div>', ['<div>', '  <xmp><p>a</p></div>']],
    ['an end tag that is cut off', '<div><script>a</script <p', ['<div>', '  <script>a</script <p']],
    ['everything behind plaintext', '<div><p>a</p><plaintext><p>b</p></plaintext>\n</div>', ['<div>', '  <p>a</p>', '  <plaintext><p>b</p></plaintext>\n</div>']],
    ['elements whose names only begin the same', '<div><xmp-box><p>a</p></div><p>b</p>', ['<div>', '  <xmp-box>', '    <p>a</p>', '  </div>', '  <p>b</p>']],
    ['noscript as markup', '<noscript><div><p>a</p></div>', ['<noscript>', '  <div>', '    <p>a</p>', '  </div>']],
  ])('preserves raw text: %s', (_, input, expected) => {
    renderTool()
    const field = screen.getByLabelText('Input HTML:')
    const format = screen.getByRole('button', { name: 'Format HTML' })
    fireEvent.change(field, { target: { value: input } })
    fireEvent.click(format)
    expect(screen.getByLabelText('Formatted HTML:')).toHaveValue(expected.join('\n'))

    fireEvent.change(field, { target: { value: expected.join('\n') } })
    fireEvent.click(format)
    expect(screen.getByLabelText('Formatted HTML:')).toHaveValue(expected.join('\n'))
  })

  it.each([
    ['SVG', '<svg><iframe/><p>inside</p></svg>'],
    ['MathML', '<math><xmp/><mi>inside</mi></math>'],
  ])('formats markup after self-closing raw-text names in %s foreign content', (_, foreignContent) => {
    renderTool()
    const input = `<div>${foreignContent}<p>After</p></div>`
    fireEvent.change(screen.getByLabelText('Input HTML:'), { target: { value: input } })
    fireEvent.click(screen.getByRole('button', { name: 'Format HTML' }))
    const output = screen.getByLabelText('Formatted HTML:').value
    expect(output).toContain(foreignContent)
    expect(output).toContain('<p>After</p>')
    expect(output).toContain('\n  <p>After</p>')
  })

  it('switches back to HTML raw-text handling inside SVG foreignObject', () => {
    renderTool()
    const foreignContent = '<svg><foreignObject><iframe><p>raw iframe text</p></iframe></foreignObject><text>SVG</text></svg>'
    const input = `<div>${foreignContent}<p>After</p></div>`
    fireEvent.change(screen.getByLabelText('Input HTML:'), { target: { value: input } })
    fireEvent.click(screen.getByRole('button', { name: 'Format HTML' }))
    const output = screen.getByLabelText('Formatted HTML:').value
    expect(output).toContain(foreignContent)
    expect(output).toContain('<p>After</p>')
  })

  it.each([
    ['a single inline child inside a block', '<p><span>Hello</span></p>'],
    ['custom and inline control elements', '<p><x-chip>one</x-chip><button>two</button></p>'],
    ['inline void elements between text', '<p><span>left</span> <img alt="marker"> <x-chip>right</x-chip></p>'],
    ['a line break between inline elements', '<p><span>before</span><br><span>after</span></p>'],
  ])('keeps whitespace in %s', (_, fragment) => {
    renderTool()
    const input = '<main><section><h2>Before</h2></section>' + fragment + '<footer><p>After</p></footer></main>'
    fireEvent.change(screen.getByLabelText('Input HTML:'), { target: { value: input } })
    fireEvent.click(screen.getByRole('button', { name: 'Format HTML' }))
    const output = screen.getByLabelText('Formatted HTML:').value

    expect(output).toContain(fragment)

    const textNodes = (html) => {
      const document = new DOMParser().parseFromString(html, 'text/html')
      const walker = document.createTreeWalker(document.querySelector('main'), NodeFilter.SHOW_TEXT)
      const values = []
      while (walker.nextNode()) {
        if (walker.currentNode.textContent.trim()) values.push(walker.currentNode.textContent)
      }
      return values
    }

    expect(textNodes(output)).toEqual(textNodes(input))
  })


  it.each([
    ['list items', '<ul><li>First<li>Second</ul><p>After</p>', ['<ul>', '  <li>First', '  <li>Second', '</ul>', '<p>After</p>']],
    ['list items on their own lines', '<ul>\n <li>First\n <li><b>Second</b>\n</ul>\n', ['<ul>', '  <li>First', '  <li><b>Second</b>', '</ul>']],
    ['only some list items', '<ol><li>a</li><li>b<li>c</li></ol>', ['<ol>', '  <li>a</li>', '  <li>b', '  <li>c</li>', '</ol>']],
    ['nested lists', '<ul><li><p>a</p><ul><li>b<li>c</ul><li>d</ul>', ['<ul>', '  <li>', '    <p>a</p>', '    <ul>', '      <li>b', '      <li>c', '    </ul>', '  <li>d', '</ul>']],
    ['list items with blocks inside', '<ul><li><div><p>a</p></div><li><div>b</div></ul>', ['<ul>', '  <li>', '    <div>', '      <p>a</p>', '    </div>', '  <li>', '    <div>b</div>', '</ul>']],
    ['a paragraph before a block', '<section><p>Intro<div>Body</div><p>End</section>', ['<section>', '  <p>Intro', '  <div>Body</div>', '  <p>End', '</section>']],
    ['paragraphs before a void block and a list', '<div><P>a<HR><p>b<ul><li>c</li></ul></div>', ['<div>', '  <P>a', '  <HR>', '  <p>b', '  <ul>', '    <li>c</li>', '  </ul>', '</div>']],
    ['paragraphs in list items', '<ul><li><p>a<p>b<li><p>c</li></ul>', ['<ul>', '  <li>', '    <p>a', '    <p>b', '  <li>', '    <p>c', '  </li>', '</ul>']],
    ['terms and descriptions', '<dl><dt>a<dd>b<dt>c<dd><p>d</dl>', ['<dl>', '  <dt>a', '  <dd>b', '  <dt>c', '  <dd>', '    <p>d', '</dl>']],
    ['paragraphs at the end of the input', '<p>a<p>b\n', ['<p>a', '<p>b']],
    ['an end tag after its paragraph has ended', '<main><p>a<div>b</div></p><p>c</p></main>', ['<main>', '  <p>a', '  <div>b</div>', '  </p>', '  <p>c</p>', '</main>']],
    ['paragraphs next to text', '<div>text <p>a <p>b </div>', ['<div>text <p>a <p>b </div>']],
    ['a table cell that is also left open', '<table><tr><td><p>a<p>b</table>', ['<table>', '  <tr>', '    <td>', '      <p>a', '      <p>b', '    </table>']],
    ['parents that stay on one line', '<template><li>a<li>b</template><section><hgroup><h1>c</h1><p>d</hgroup><p>e</section>', ['<template><li>a<li>b</template>', '<section>', '  <hgroup><h1>c</h1><p>d</hgroup>', '  <p>e', '</section>']],
    ['a script between list items', '<ul><li>a<script>"<li>"</script><li>b</ul>', ['<ul>', '  <li>a<script>"<li>"</script>', '  <li>b', '</ul>']],
  ])('indents after omitted end tags: %s', (_, input, expected) => {
    renderTool()
    const field = screen.getByLabelText('Input HTML:')
    const format = screen.getByRole('button', { name: 'Format HTML' })
    fireEvent.change(field, { target: { value: input } })
    fireEvent.click(format)
    expect(screen.getByLabelText('Formatted HTML:')).toHaveValue(expected.join('\n'))

    fireEvent.change(field, { target: { value: expected.join('\n') } })
    fireEvent.click(format)
    expect(screen.getByLabelText('Formatted HTML:')).toHaveValue(expected.join('\n'))
  })

  it.each([
    ['a list with all end tags', '<ul><li>a</li><li><p>b</p><ul><li>c</li></ul></li></ul>', ['<ul>', '  <li>a</li>', '  <li>', '    <p>b</p>', '    <ul>', '      <li>c</li>', '    </ul>', '  </li>', '</ul>']],
    ['paragraphs with all end tags', '<div><p>a</p><div>b</div><p>c</p></div>', ['<div>', '  <p>a</p>', '  <div>b</div>', '  <p>c</p>', '</div>']],
    ['inline elements in paragraphs', '<div><p>a <a href="/">b</a> <span>c</span><br>d</p></div>', ['<div>', '  <p>a <a href="/">b</a> <span>c</span><br>d</p>', '</div>']],
    ['an open inline element', '<div><p><span><section>a</section></span></p></div>', ['<div>', '  <p><span><section>a</section></span></p>', '</div>']],
  ])('keeps elements open that have not ended: %s', (_, input, expected) => {
    renderTool()
    fireEvent.change(screen.getByLabelText('Input HTML:'), { target: { value: input } })
    fireEvent.click(screen.getByRole('button', { name: 'Format HTML' }))
    expect(screen.getByLabelText('Formatted HTML:')).toHaveValue(expected.join('\n'))
  })

  it.each([['2 spaces', '  '], ['4 spaces', '    '], ['Tabs', '\t']])(
    'formats and remains stable with %s', (option, indent) => {
      renderTool()
      fireEvent.click(screen.getByRole('radio', { name: option }))
      const input = screen.getByLabelText('Input HTML:')
      const output = screen.getByLabelText('Formatted HTML:')
      const format = screen.getByRole('button', { name: 'Format HTML' })
      fireEvent.change(input, { target: { value: '<main><section><p>Hello <b>world</b></p></section></main>' } })
      fireEvent.click(format)
      const expected = ['<main>', indent + '<section>', indent.repeat(2) + '<p>Hello <b>world</b></p>', indent + '</section>', '</main>'].join('\n')
      expect(output).toHaveValue(expected)
      fireEvent.change(input, { target: { value: expected } })
      fireEvent.click(format)
      expect(output).toHaveValue(expected)
    }
  )

  describe('attribute wrapping', () => {
    const format = (value, options = []) => {
      renderTool()
      options.forEach(name => fireEvent.click(screen.getByRole('radio', { name })))
      const input = screen.getByLabelText('Input HTML:')
      const run = source => {
        fireEvent.change(input, { target: { value: source } })
        fireEvent.click(screen.getByRole('button', { name: 'Format HTML' }))
        return screen.getByLabelText('Formatted HTML:').value
      }
      const result = run(value)
      expect(run(result)).toBe(result)
      return result
    }
    const long = 'x'.repeat(40)
    const attributes = `class="${long}"   data-name='${long}' hidden`

    it('is off by default and leaves start tags as they are', () => {
      const result = format(`<div ${attributes}><hr ${attributes}></div>`)
      expect(screen.getByRole('radio', { name: 'Off' })).toBeChecked()
      expect(result).toBe(`<div ${attributes}>\n  <hr ${attributes}>\n</div>`)
    })

    it.each([['2 spaces', '  '], ['4 spaces', '    '], ['Tabs', '\t']])('puts each attribute on its own line with %s', (option, unit) => {
      const wrapped = depth => [`class="${long}"`, `data-name='${long}'`, 'hidden'].map(text => unit.repeat(depth + 1) + text)
      expect(format(`<main><section ${attributes}><hr ${attributes}><p id="a">b</p></section></main>`, [option, '80'])).toBe([
        '<main>',
        unit + '<section', ...wrapped(1), unit + '>',
        unit.repeat(2) + '<hr', ...wrapped(2), unit.repeat(2) + '>',
        unit.repeat(2) + '<p id="a">b</p>',
        unit + '</section>',
        '</main>',
      ].join('\n'))
    })

    it.each([[80, 100], [100, 120]])('uses the selected width: %i', (width, wider) => {
      const tag = `<hr id="a" class="${'x'.repeat(width - 21)}">`
      expect(tag).toHaveLength(width - 1)
      expect(format(`<div>${tag}</div>`, [String(width)])).toContain('<hr\n')
      fireEvent.click(screen.getByRole('radio', { name: String(wider) }))
      fireEvent.click(screen.getByRole('button', { name: 'Format HTML' }))
      expect(screen.getByLabelText('Formatted HTML:')).toHaveValue(`<div>\n  ${tag}\n</div>`)
    })

    it('wraps inline tags without adding spaces to the text', () => {
      expect(format(`<p>a <a href="${long}" title="${long}">b</a>, <b class="c">d</b></p>`, ['80'])).toBe([
        '<p>a <a', `  href="${long}"`, `  title="${long}"`, '>b</a>, <b class="c">d</b></p>',
      ].join('\n'))
    })

    it.each(['pre', 'listing'])('wraps the start tag of <%s> but not its contents', tag => {
      const contents = `\n  a  <b ${attributes}>c</b>\n`
      expect(format(`<${tag} ${attributes}>${contents}</${tag}><hr ${attributes}>`, ['80'])).toBe([
        `<${tag}`, `  class="${long}"`, `  data-name='${long}'`, `  hidden`, `>${contents}</${tag}>`,
        '<hr', `  class="${long}"`, `  data-name='${long}'`, '  hidden', '>',
      ].join('\n'))
    })

    it.each(['script', 'style', 'textarea', 'iframe'])('wraps the start tag of <%s> but not its contents', tag => {
      const contents = `\n  "<b ${attributes}>"  \n`
      expect(format(`<${tag} ${attributes}>${contents}</${tag}>`, ['80'])).toBe([
        `<${tag}`, `  class="${long}"`, `  data-name='${long}'`, `  hidden`, `>${contents}</${tag}>`,
      ].join('\n'))
    })

    it('leaves comments and CDATA sections alone and keeps self-closing SVG tags', () => {
      const comment = `<!-- <b ${attributes}> -->`
      const cdata = `<![CDATA[<b ${attributes}>]]>`
      expect(format(`<div>${comment}<svg>${cdata}<path d="${long}" class="${long}"/></svg></div>`, ['80'])).toBe([
        `<div>${comment}<svg>${cdata}<path`, `  d="${long}"`, `  class="${long}"`, '/></svg></div>',
      ].join('\n'))
    })

    it('is offered for HTML only', () => {
      renderTool()
      expect(screen.getByRole('group', { name: 'Wrap attributes at width' })).toBeInTheDocument()
      fireEvent.click(screen.getByRole('radio', { name: 'CSS' }))
      expect(screen.queryByRole('group', { name: 'Wrap attributes at width' })).not.toBeInTheDocument()
    })
  })

  it('formats CSS with the selected indentation', async () => {
    const user = userEvent.setup()
    renderTool()
    expect(screen.getByRole('radio', { name: 'HTML' })).toBeChecked()
    await user.click(screen.getByRole('radio', { name: 'CSS' }))
    await user.click(screen.getByRole('radio', { name: 'Tabs' }))
    fireEvent.change(screen.getByLabelText('Input CSS:'), { target: { value: '@media print{a{color:red}}' } })
    await user.click(screen.getByRole('button', { name: 'Format CSS' }))
    expect(screen.getByLabelText('Formatted CSS:')).toHaveValue('@media print {\n\ta {\n\t\tcolor: red;\n\t}\n}')
  })

  it('associates CSS errors with the input and formats corrected CSS', () => {
    renderTool()
    fireEvent.click(screen.getByRole('radio', { name: 'CSS' }))
    const input = screen.getByLabelText('Input CSS:')
    const output = screen.getByLabelText('Formatted CSS:')
    const format = screen.getByRole('button', { name: 'Format CSS' })

    fireEvent.change(input, { target: { value: 'a{top:0}' } })
    fireEvent.click(format)
    expect(output).toHaveValue('a {\n  top: 0;\n}')

    fireEvent.change(input, { target: { value: 'a{}\nb{top:0' } })
    fireEvent.click(format)
    const message = 'Invalid CSS: Unclosed "{" on line 2.'
    const error = screen.getByRole('alert')
    expect(error).toHaveTextContent(message)
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAttribute('aria-describedby', error.id)
    expect(input).toHaveAccessibleDescription(message)
    expect(output).toHaveValue('')

    fireEvent.change(input, { target: { value: 'a{}\nb{top:0}' } })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(input).toHaveAttribute('aria-invalid', 'false')
    expect(input).not.toHaveAttribute('aria-describedby')

    fireEvent.click(format)
    expect(output).toHaveValue('a {\n}\nb {\n  top: 0;\n}')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(input).toHaveAttribute('aria-invalid', 'false')
  })

  it('clears the CSS error when switching languages', () => {
    renderTool()
    fireEvent.click(screen.getByRole('radio', { name: 'CSS' }))
    fireEvent.change(screen.getByLabelText('Input CSS:'), { target: { value: 'a{' } })
    fireEvent.click(screen.getByRole('button', { name: 'Format CSS' }))
    expect(screen.getByRole('alert')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('radio', { name: 'HTML' }))
    const input = screen.getByLabelText('Input HTML:')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(input).toHaveAttribute('aria-invalid', 'false')
    expect(input).not.toHaveAttribute('aria-describedby')
  })

  it('keeps the input and clears the output when the language changes', () => {
    renderTool()
    fireEvent.change(screen.getByLabelText('Input HTML:'), { target: { value: '<p>Text</p>' } })
    fireEvent.click(screen.getByRole('button', { name: 'Format HTML' }))
    fireEvent.click(screen.getByRole('radio', { name: 'CSS' }))
    expect(screen.getByLabelText('Input CSS:')).toHaveValue('<p>Text</p>')
    expect(screen.getByLabelText('Formatted CSS:')).toHaveValue('')
  })

  it.each([
    ['a list item before its explicit parent closes', '<ul><li>First</ul><p>After</p>', ['<ul>', '  <li>First', '</ul>', '<p>After</p>']],
    ['nested lists closed by their parent end tags', '<ul><li>Outer<ul><li>Inner</ul><li>Sibling</ul>', ['<ul>', '  <li>Outer', '    <ul>', '      <li>Inner', '    </ul>', '  <li>Sibling', '</ul>']],
    ['a paragraph before its explicit parent closes', '<div><p>Intro</div><p>Next</p>', ['<div>', '  <p>Intro', '</div>', '<p>Next</p>']],
  ])('closes optional descendants before an explicit parent: %s', (_, input, expected) => {
    renderTool()
    fireEvent.change(screen.getByLabelText('Input HTML:'), { target: { value: input } })
    fireEvent.click(screen.getByRole('button', { name: 'Format HTML' }))
    expect(screen.getByLabelText('Formatted HTML:')).toHaveValue(expected.join('\n'))

    fireEvent.change(screen.getByLabelText('Input HTML:'), { target: { value: expected.join('\n') } })
    fireEvent.click(screen.getByRole('button', { name: 'Format HTML' }))
    expect(screen.getByLabelText('Formatted HTML:')).toHaveValue(expected.join('\n'))
  })

  it('closes omitted option, optgroup and ruby end tags before indenting', () => {
    renderTool()
    const input = screen.getByLabelText('Input HTML:')
    const output = screen.getByLabelText('Formatted HTML:')
    const format = html => {
      fireEvent.change(input, { target: { value: html } })
      fireEvent.click(screen.getByRole('button', { name: 'Format HTML' }))
      return output.value
    }

    // Omitted end tags close at the next sibling, so the paragraph stays at the wrapper's depth.
    expect(format('<div><select><option>1<option>2</select></div><p>after</p>'))
      .toBe('<div><select><option>1<option>2</select></div>\n<p>after</p>')
    expect(format('<div><select><optgroup label="A"><option>1<optgroup label="B"><option>2</select></div><p>after</p>'))
      .toBe('<div><select><optgroup label="A"><option>1<optgroup label="B"><option>2</select></div>\n<p>after</p>')
    expect(format('<div><ruby>漢<rp>(<rt>kan<rp>)</ruby></div><p>after</p>'))
      .toBe('<div><ruby>漢<rp>(<rt>kan<rp>)</ruby></div>\n<p>after</p>')
    expect(format('<div><ruby>漢<rb>字<rt>kan</ruby></div><p>after</p>'))
      .toBe('<div><ruby>漢<rb>字<rt>kan</ruby></div>\n<p>after</p>')
    expect(format('<div><ruby>漢<rtc>x<rb>字</ruby></div><p>after</p>'))
      .toBe('<div><ruby>漢<rtc>x<rb>字</ruby></div>\n<p>after</p>')
    expect(format('<div><ruby>漢<rb>字<rtc>x<rp>(</ruby></div><p>after</p>'))
      .toBe('<div><ruby>漢<rb>字<rtc>x<rp>(</ruby></div>\n<p>after</p>')
  })

  it('keeps explicitly closed option, optgroup and ruby elements at their nesting depth', () => {
    renderTool()
    const input = screen.getByLabelText('Input HTML:')
    const output = screen.getByLabelText('Formatted HTML:')
    const format = html => {
      fireEvent.change(input, { target: { value: html } })
      fireEvent.click(screen.getByRole('button', { name: 'Format HTML' }))
      return output.value
    }

    expect(format('<div><select><option>1</option><option>2</option></select></div><p>after</p>'))
      .toBe('<div><select><option>1</option><option>2</option></select></div>\n<p>after</p>')
    expect(format('<select><optgroup label="A"><option>1</option></optgroup><optgroup label="B"><option>2</option></optgroup></select>'))
      .toBe('<select><optgroup label="A"><option>1</option></optgroup><optgroup label="B"><option>2</option></optgroup></select>')
    expect(format('<div><ruby>漢<rb>字</rb><rt>kan</rt></ruby></div><p>after</p>'))
      .toBe('<div><ruby>漢<rb>字</rb><rt>kan</rt></ruby></div>\n<p>after</p>')
  })

  it('formats XML while preserving declarations, processing instructions, namespaces, case and self-closing elements', () => {
    renderTool()
    fireEvent.click(screen.getByRole('radio', { name: 'XML' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Tabs' }))
    fireEvent.change(screen.getByLabelText('Input XML:'), {
      target: { value: '<?xml version="1.0"?><Svg xmlns="http://www.w3.org/2000/svg"><LinearGradient><Stop offset="0"/></LinearGradient><?app keep?><!--keep--></Svg>' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Format XML' }))
    expect(screen.getByLabelText('Formatted XML:')).toHaveValue([
      '<?xml version="1.0"?>',
      '<Svg xmlns="http://www.w3.org/2000/svg">',
      '\t<LinearGradient>',
      '\t\t<Stop offset="0"/>',
      '\t</LinearGradient>',
      '\t<?app keep?>',
      '\t<!--keep-->',
      '</Svg>',
    ].join('\n'))
  })

  it('reports malformed XML and keeps the source available for correction', () => {
    renderTool()
    fireEvent.click(screen.getByRole('radio', { name: 'XML' }))
    const input = screen.getByLabelText('Input XML:')
    const output = screen.getByLabelText('Formatted XML:')
    fireEvent.change(input, { target: { value: '<Svg><Path></Svg>' } })
    fireEvent.click(screen.getByRole('button', { name: 'Format XML' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Invalid XML:')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveValue('<Svg><Path></Svg>')
    expect(output).toHaveValue('')
    fireEvent.change(input, { target: { value: '<Svg><Path/></Svg>' } })
    fireEvent.click(screen.getByRole('button', { name: 'Format XML' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(output).toHaveValue('<Svg>\n  <Path/>\n</Svg>')
  })


})
