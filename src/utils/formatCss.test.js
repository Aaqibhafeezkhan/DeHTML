import { describe, it, expect } from 'vitest'
import { formatCss } from './formatCss'

describe('formatCss', () => {
  it.each([
    ['rules and declarations', 'a{color:red;margin : 0}p{}', 'a {\n  color: red;\n  margin: 0;\n}\np {\n}'],
    ['selector lists and pseudo-classes', 'a:hover,\n   .card :focus,li:is(.a, .b)::after{color:red}', 'a:hover,\n.card :focus,\nli:is(.a, .b)::after {\n  color: red;\n}'],
    ['nested at-rules', '@supports (display:grid){@media screen and (min-width: 600px){.a{display:grid}}}', '@supports (display:grid) {\n  @media screen and (min-width: 600px) {\n    .a {\n      display: grid;\n    }\n  }\n}'],
    ['nested rules', '.a{color:red;&:hover{color:blue}.b :focus{top:0}}', '.a {\n  color: red;\n  &:hover {\n    color: blue;\n  }\n  .b :focus {\n    top: 0;\n  }\n}'],
    ['statement at-rules', '@charset "utf-8";@import url(a.css)', '@charset "utf-8";\n@import url(a.css);'],
    ['!important', 'a{color:red !important;top:0!important}', 'a {\n  color: red !important;\n  top: 0!important;\n}'],
  ])('formats %s', (_, input, expected) => {
    expect(formatCss(input)).toBe(expected)
  })

  it.each([
    ['braces and semicolons in strings', 'a::after{content:"} ;  {";}', 'a::after {\n  content: "} ;  {";\n}'],
    ['escaped quotes and line continuations', 'a{content:"x\\"  }\\\ny"}', 'a {\n  content: "x\\"  }\\\ny";\n}'],
    ['strings in attribute selectors', "a[title='{ ; , }']{top:0}", "a[title='{ ; , }'] {\n  top: 0;\n}"],
    ['unquoted data URLs', 'a{background:url(data:image/png;base64,iVBOR//w0K{}=)}', 'a {\n  background: url(data:image/png;base64,iVBOR//w0K{}=);\n}'],
    ['escaped punctuation', '.a\\{b\\;c{top:0}', '.a\\{b\\;c {\n  top: 0;\n}'],
    ['the space that ends a hex escape', '.\\31  .b{top:0}', '.\\31  .b {\n  top: 0;\n}'],
    ['comments', '/* a { */a{/* b;  } */top:0;/* c */}', '/* a { */\na {\n  /* b;  } */\n  top: 0;\n  /* c */\n}'],
    ['comments inside selectors and values', 'a/*;*/b{margin:0 /* { */ 1px}', 'a/*;*/b {\n  margin: 0 /* { */ 1px;\n}'],
    ['custom property whitespace', ':root{--gap:  1px   2px ;--empty:;}', ':root {\n  --gap: 1px   2px;\n  --empty: ;\n}'],
    ['braces in custom property values', 'a{--json:{ "a": 1; b:{c} };top:0}', 'a {\n  --json: { "a": 1; b:{c} };\n  top: 0;\n}'],
  ])('preserves %s', (_, input, expected) => {
    expect(formatCss(input)).toBe(expected)
    expect(formatCss(expected)).toBe(expected)
  })

  it('gives the same result when formatting twice', () => {
    const input = '@media print{/* one */ a,\n b >  c{ --x: [a;\n  b] ; width:calc(100% - (2px))  ;} }/* two */'
    const once = formatCss(input, '\t')
    expect(formatCss(once, '\t')).toBe(once)
    expect(once).toContain('\n\t\t--x: [a;\n  b];\n')
  })

  it.each([
    ['an unclosed block', 'a {\n  top: 0;', 'Unclosed "{" on line 1.'],
    ['an unclosed nested block', '@media print {\n  a { top: 0 }', 'Unclosed "{" on line 1.'],
    ['an unclosed string', 'a {\n  content: "x;\n}', 'Unclosed string on line 2.'],
    ['an unclosed comment', 'a {}\n/* note', 'Unclosed comment on line 2.'],
    ['an unclosed url()', 'a { background: url(data:x;base64,AA }', 'Unclosed url() on line 1.'],
    ['an unclosed parenthesis', 'a { width: calc(1px; }', 'Unexpected "}" on line 1.'],
    ['an extra closing brace', 'a {}\n}', 'Unexpected "}" on line 2.'],
    ['a selector without a block', 'a {}\n.b', 'Expected "{" after selector on line 2.'],
    ['a block without a selector', '{ top: 0 }', 'Missing selector before "{" on line 1.'],
    ['a stray semicolon between rules', 'a {};\nb {}', 'Unexpected ";" on line 1.'],
    ['a trailing backslash', 'a {} \\', 'Unclosed escape on line 1.'],
  ])('rejects %s', (_, input, message) => {
    expect(() => formatCss(input)).toThrow(new SyntaxError(message))
  })
})
