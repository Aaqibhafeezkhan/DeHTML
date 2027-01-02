import { describe, it, expect } from 'vitest'
import { minifyCss } from './minifyCss'

describe('minifyCss', () => {
  it('keeps exact license comments before, within and after the stylesheet', () => {
    const start = '/*!  Copyright Example\n * MIT: A { B }\n */'
    const middle = '/*! SPDX-License-Identifier: MIT */'
    const end = '/*!  End license notice  */'
    const input = `${start} /* remove */ .a { color: red; ${middle} margin: 0; } /* remove too */ ${end}`
    const result = minifyCss(input)
    expect(result).toContain(start)
    expect(result).toContain(middle)
    expect(result).toContain(end)
    expect(result).not.toContain('remove')
    expect(result.indexOf(start)).toBe(0)
    expect(result.indexOf(middle)).toBeGreaterThan(result.indexOf('color:red'))
    expect(result.indexOf(middle)).toBeLessThan(result.indexOf('margin:0'))
    expect(result.endsWith(end)).toBe(true)
  })

  it('keeps source map directives verbatim at the start and end of a stylesheet', () => {
    const start = '/*@ sourceMappingURL=legacy.css.map */'
    const end = '/*#  sourceMappingURL=data:application/json;base64,e30= */'
    const input = `${start}/* remove */.a { color: red; }/*! keep */${end}`
    expect(minifyCss(input)).toBe(`${start}.a{color:red;}/*! keep */${end}`)
  })

  it('keeps a license comment immediately before a removed comment', () => {
    const input = '/*! keep *//* drop */.a { margin: 0/**/0 }'
    expect(minifyCss(input)).toBe('/*! keep */.a{margin:0 0}')
  })

  it('removes lookalike comments and leaves quoted source map text alone', () => {
    const literal = '"/*#  sourceMappingURL=literal.css.map */"'
    const input = `/*# sourceURL=app.css */.a { content: ${literal}; }/*# sourceMappingURL=app.css.map is stale */`
    expect(minifyCss(input)).toBe(`.a{content:${literal};}`)
  })

  it('does not treat comment-like text inside quoted values as CSS comments', () => {
    const quoted = `content: "not /* a comment */ or /*! a license */"`
    expect(minifyCss(`.a { ${quoted}; /* drop */ }`)).toBe('.a{content:"not /* a comment */ or /*! a license */";}')
  })

  it('treats an escaped brace in a custom property value as text, not a block boundary', () => {
    expect(minifyCss('.a { --x: a\\}  ; color : red }')).toBe('.a{--x:a\\};color:red}')
  })

  it.each([
    ['an escaped semicolon in a custom property value', '.a { --x: a\\;b ; color : red }', '.a{--x:a\\;b;color:red}'],
    ['escaped spaces and hex escapes in a custom property value', '.a { --x: \\31 0 ; color : red }', '.a{--x:\\31 0;color:red}'],
    ['a removed comment inside a custom property value', '.a { --x: a /* c */ b ; color : red }', '.a{--x:a b;color:red}'],
    ['a retained comment inside a custom property value', '.a { --x: a /*! keep */ b ; color : red }', '.a{--x:a /*! keep */ b;color:red}'],
    ['a quoted var() fallback', '.a { --x: var(--y, "a  b") ; color : red }', '.a{--x:var(--y, "a  b");color:red}'],
    ['an escaped brace in a custom property inside a nested at-rule', '@media (min-width : 1px) { .a { --x : a\\} ; color : red } }', '@media (min-width:1px){.a{--x:a\\};color:red}}'],
  ])('preserves %s', (_, input, expected) => {
    expect(minifyCss(input)).toBe(expected)
  })

  it.each([
    ['an escaped colon in a class name', '.sm\\:p-4 { padding: 1rem }', '.sm\\:p-4{padding:1rem}'],
    ['an escaped space inside a selector', '.a\\ b { color: red }', '.a\\ b{color:red}'],
    ['an escaped space before a brace', '.a\\  { color: red }', '.a\\ {color:red}'],
    ['an escaped space right before a brace', '.a\\ { color: red }', '.a\\ {color:red}'],
    ['an escaped space before a comma', '.a\\  , .b { color: red }', '.a\\ ,.b{color:red}'],
    ['a descendant after an escaped space', '.a\\   .b { color: red }', '.a\\  .b{color:red}'],
    ['a hex escape in a selector', '.\\31 0 { color: red }', '.\\31 0{color:red}'],
    ['a descendant after a hex escape', '.\\26   .b { color: red }', '.\\26  .b{color:red}'],
    ['a descendant after an escaped brace', '.a\\{ :hover { color: red }', '.a\\{ :hover{color:red}'],
    ['a pseudo-class before an escaped semicolon in a nested rule', '.a { & :hover .b\\;c { color: red } }', '.a{& :hover .b\\;c{color:red}}'],
    ['a pseudo-class before a comment and an escaped semicolon', '.a { & :hover /*! c */ .b\\;c { color: red } }', '.a{& :hover /*! c */ .b\\;c{color:red}}'],
    ['a pseudo-class before an escaped semicolon between comments', '.a { & :hover /*! c */ .b\\;c /*! d */ .e { color: red } }', '.a{& :hover /*! c */ .b\\;c /*! d */ .e{color:red}}'],
    ['a removed comment before an escaped semicolon in a nested rule', '.a { & .b/* c */.c\\;d { color: red } }', '.a{& .b.c\\;d{color:red}}'],
  ])('keeps %s in selectors', (_, input, expected) => {
    expect(minifyCss(input)).toBe(expected)
  })

  it('compacts @property descriptors without rewriting the custom property name', () => {
    const input = '@property --brand-color { syntax: "<color>" ; inherits : false ; initial-value: red; }'
    expect(minifyCss(input)).toBe('@property --brand-color{syntax:"<color>";inherits:false;initial-value:red;}')
  })

  it('preserves quoted @property descriptor contents inside a group rule', () => {
    const syntax = '" <length>  |  auto "'
    const notice = '/*! keep this notice */'
    const input = `@media screen { @PROPERTY --space-S { syntax : ${syntax} ; ${notice} inherits: false; initial-value : 0px; } }`
    expect(minifyCss(input)).toBe(`@media screen{@PROPERTY --space-S{syntax:${syntax};${notice} inherits:false;initial-value:0px;}}`)
  })

  it('does not treat an at-rule with a similar name as @property', () => {
    expect(minifyCss('@property-other --a { sample : value ; }')).toBe('@property-other --a{sample : value;}')
  })

  it('does not let a retained comment hide the boundary of a nested selector', () => {
    const input = '.a { & :/*! { ignored } */hover { color: red } }'
    expect(minifyCss(input)).toBe('.a{& :/*! { ignored } */hover{color:red}}')
  })

  it.each([
    ['a descendant combinator before a pseudo-class', '.card :hover {\n  color: red;\n}', '.card :hover{color:red;}'],
    ['a descendant combinator before a pseudo-element', '.menu :focus-visible {\n  outline: 2px solid currentColor;\n}', '.menu :focus-visible{outline:2px solid currentColor;}'],
    ['pseudo-classes without a combinator', '.card:hover { color: red; }', '.card:hover{color:red;}'],
    ['functional pseudo-classes', 'a :nth-child(2n+1) { color: red }', 'a :nth-child(2n+1){color:red}'],
    ['multiple descendant levels and combinators', 'div > :first-child, ul li :last-child { margin: 0 }', 'div > :first-child,ul li :last-child{margin:0}'],
    ['selectors inside media queries', '@media (max-width: 600px) { .card :hover { color : red; } }', '@media (max-width:600px){.card :hover{color:red;}}'],
    ['selectors inside supports rules', '@supports (display: grid) { .a :hover { b: c } }', '@supports (display:grid){.a :hover{b:c}}'],
    ['page selectors', '@page :first { margin: 1cm; }', '@page :first{margin:1cm;}'],
    ['declarations in font-face rules', '@font-face { font-family: x; src: url(a.woff); }', '@font-face{font-family:x;src:url(a.woff);}'],
    ['nested descendant selectors', '.a { &:hover { color: red } & :hover { color: blue } }', '.a{&:hover{color:red}& :hover{color:blue}}'],
    ['declarations after a comment', '.a { color: red; } /* c: d */ .b :hover { e: f }', '.a{color:red;}.b :hover{e:f}'],
    ['strings', '.a::before { content: " x :hover "; }', '.a::before{content:" x :hover ";}'],
  ])('keeps %s', (_, input, expected) => {
    expect(minifyCss(input)).toBe(expected)
  })
  it.each([
    ['a descendant combinator inside :is()', '.card :is(.foo :hover) {\n  color: red;\n}', '.card :is(.foo :hover){color:red;}'],
    ['a descendant combinator inside :not()', '.card :not(.foo :focus-visible) { color: red; }', '.card :not(.foo :focus-visible){color:red;}'],
    ['a descendant combinator inside :has()', '.card :has(.foo :hover) { color: red; }', '.card :has(.foo :hover){color:red;}'],
    ['a descendant combinator inside :where()', ':where(.foo :hover) { color: red; }', ':where(.foo :hover){color:red;}'],
    ['nested selector functions', ':is(.a :not(.b :hover)) { color: red }', ':is(.a :not(.b :hover)){color:red}'],
    ['selector lists inside :is()', ':is(.a :hover, .b :focus) { color: red }', ':is(.a :hover,.b :focus){color:red}'],
    ['the selector list of :nth-child(... of S)', '.x:nth-child(2n of .a :hover) { color: red }', '.x:nth-child(2n of .a :hover){color:red}'],
    ['selector functions inside media queries', '@media (min-width: 600px) { .a :is(.b :hover) { c: d } }', '@media (min-width:600px){.a :is(.b :hover){c:d}}'],
    ['selector functions in nested rules', '.a { color: red; &:is(.b :hover) { c: d } & :not(.e :focus) { f: g } }', '.a{color:red;&:is(.b :hover){c:d}& :not(.e :focus){f:g}}'],
    ['selectors inside @supports selector()', '@supports selector(:has(.a :hover)) { .b { c: d } }', '@supports selector(:has(.a :hover)){.b{c:d}}'],
    ['selectors inside @scope', '@scope (.card :hover) to (.footer :focus) { .a { b: c } }', '@scope (.card :hover) to (.footer :focus){.a{b:c}}'],
  ])('keeps %s', (_, input, expected) => {
    expect(minifyCss(input)).toBe(expected)
  })

  it.each([
    ['media conditions', '@media screen and (min-width: 600px) and (max-width : 900px) { .a { b : c } }', '@media screen and (min-width:600px) and (max-width:900px){.a{b:c}}'],
    ['supports conditions', '@supports not (display: grid) { .a { b : c } }', '@supports not (display:grid){.a{b:c}}'],
    ['container conditions', '@container style(color: red) { .a { b : c } }', '@container style(color:red){.a{b:c}}'],
    ['media conditions nested in rules', '.a { @media (min-width : 600px) { &:hover { b : c } & :is(.d :hover) { e : f } } }', '.a{@media (min-width:600px){&:hover{b:c}& :is(.d :hover){e:f}}}'],
    ['functions in declaration values', '.a { background: url(a : b); color: var(--x, red); width: calc(100% - 10px) }', '.a{background:url(a:b);color:var(--x,red);width:calc(100% - 10px)}'],
  ])('still strips whitespace around colons in %s', (_, input, expected) => {
    expect(minifyCss(input)).toBe(expected)
  })

  it.each([
    ['braces and semicolons', '.a { --x: { color : red ; b: c; } ; color : blue; }', '.a{--x:{ color : red ; b: c; };color:blue;}'],
    ['semicolons in brackets', '.a { --x: [ a ; b ] ( c ; } d ) ; color : red }', '.a{--x:[ a ; b ] ( c ; } d );color:red}'],
    ['selector-like values', '.a { --x: .b :hover , .c:focus; --y: foo(a : b) }', '.a{--x:.b :hover , .c:focus;--y:foo(a : b)}'],
    ['quoted values', `.a { --x: "a  ;  }"  '/* b */' ; color : red }`, `.a{--x:"a  ;  }" '/* b */';color:red}`],
    ['escaped punctuation', '.a { --x: a\\;b\\}c\\{ d\\"e ; color : red }', '.a{--x:a\\;b\\}c\\{ d\\"e;color:red}'],
    ['an escaped space at the end', '.a { --x: a\\ ; --y: \\26 ; color : red }', '.a{--x:a\\ ;--y:\\26 ;color:red}'],
    ['a space after a hex escape', '.a { --x: \\26   b ; color : red }', '.a{--x:\\26  b;color:red}'],
    ['unquoted URLs', '.a { --x: url( a;b/*c*/d ) ; color : red }', '.a{--x:url( a;b/*c*/d );color:red}'],
    ['var() fallbacks', '.a { --x: var( --y , ) var(--z,{ a : b }); color: var(--x , red) }', '.a{--x:var( --y , ) var(--z,{ a : b });color:var(--x,red)}'],
    ['empty values', '.a { --x: ; --y:; --z: /* none */; color : red }', '.a{--x:;--y:;--z:;color:red}'],
    ['nested at-rules', '@media (min-width : 1px) { .a { @supports (display : grid) { --x: { b :hover } ; } & :hover { --y: a  b } } }', '@media (min-width:1px){.a{@supports (display:grid){--x:{ b :hover };}& :hover{--y:a b}}}'],
    ['the case and the escapes of names', '.a { --Main\\:Color  :  Red  Blue !important }', '.a{--Main\\:Color:Red Blue !important}'],
    ['a value at the end of the input', '.a { --x: { b : c', '.a{--x:{ b : c'],
    ['hex escapes in names', '.a { --\\26 b\\26  : c :d }', '.a{--\\26 b\\26 :c :d}'],
  ])('preserves custom properties with %s', (_, input, expected) => {
    expect(minifyCss(input)).toBe(expected)
    expect(minifyCss(expected)).toBe(expected)
  })

  it('removes comments in custom properties without joining the tokens around them', () => {
    const input = '.a { /* one */ --x: /* two */ 1/* three */px /* four */ a, /* five */ b/* six */(c/* seven */) /* eight */; }'
    expect(minifyCss(input)).toBe('.a{--x:1/**/px a, b/**/(c);}')
  })

  it.each([
    ['comments before the colon', '.a { --x /* a : b */ : red ; --y/*! k : */ : a :b ; color : blue }', '.a{--x:red;--y/*! k : */:a :b;color:blue}'],
    ['type selectors', '--foo .b { color : red } .c { d : e }', '--foo .b{color:red}.c{d:e}'],
    ['names without a value', '.a { --x ; color : red } .b { --y } .c { d : e }', '.a{--x;color:red}.b{--y}.c{d:e}'],
    ['an unfinished name', '.a { b : c } ; --x', '.a{b:c};--x'],
  ])('reads names that start with two dashes correctly with %s', (_, input, expected) => {
    expect(minifyCss(input)).toBe(expected)
    expect(minifyCss(expected)).toBe(expected)
  })

  it('keeps license comments in and before custom properties', () => {
    const input = '.a { /*! one */ --x: a  /*!  two ; } */  b ; color : red }'
    expect(minifyCss(input)).toBe('.a{/*! one */ --x:a /*!  two ; } */ b;color:red}')
  })

  it('keeps value tokens apart when a removed comment sits between them', () => {
    expect(minifyCss('.a { margin: 0/**/0; --x: a/**/b }')).toBe('.a{margin:0 0;--x:a/**/b}')
    expect(minifyCss('.a { font: 12px/**/serif; color: re/**/d }')).toBe('.a{font:12px serif;color:re d}')
    expect(minifyCss('.a { margin: 1/**/.5; padding: 0/*a*//*b*/0 }')).toBe('.a{margin:1 .5;padding:0 0}')
    expect(minifyCss('@media (min-width: 1/**/0px) { .a { color: red } }')).toBe('@media (min-width:1 0px){.a{color:red}}')
    expect(minifyCss('@media/**/screen { .a { color: red } }')).toBe('@media screen{.a{color:red}}')
  })

  it('keeps selectors tight when a removed comment sits between compound parts', () => {
    expect(minifyCss('.a/**/.b { color: red }')).toBe('.a.b{color:red}')
    expect(minifyCss('.a { .child/**/.active { color: red } }')).toBe('.a{.child.active{color:red}}')
    expect(minifyCss(':is(.a/**/.b) { color: red }')).toBe(':is(.a.b){color:red}')
    expect(minifyCss('@supports selector(.a/**/.b) { .c { color: red } }')).toBe('@supports selector(.a.b){.c{color:red}}')
  })

  it('does not add spaces around punctuation when a comment is removed', () => {
    expect(minifyCss('.a { color: red/**/; margin: /**/0; padding: 1/**/, 2 }')).toBe('.a{color:red;margin:0;padding:1,2}')
    expect(minifyCss('.a { margin: 0 /**/ 0 }')).toBe('.a{margin:0 0}')
  })
})
