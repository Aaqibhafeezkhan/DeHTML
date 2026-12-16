import { describe, it, expect } from 'vitest'
import { minifyCss } from './minifyCss'

describe('minifyCss', () => {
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
})
