import { describe, it, expect } from 'vitest'
import { describeSizeChange } from './sizeChange'

describe('describeSizeChange', () => {
  it.each([
    ['ASCII', 'a { color: red; }', 'a{color:red;}', 'Original 17 bytes, minified 13 bytes. Saved 4 bytes (23.5%).'],
    ['multibyte text', '<p>  é ☃ 😀</p>', '<p>é☃😀</p>', 'Original 20 bytes, minified 16 bytes. Saved 4 bytes (20.0%).'],
    ['one byte', 'a ', 'a', 'Original 2 bytes, minified 1 byte. Saved 1 byte (50.0%).'],
    ['large sizes', 'x'.repeat(2000), 'x'.repeat(1000), 'Original 2,000 bytes, minified 1,000 bytes. Saved 1,000 bytes (50.0%).'],
    ['an empty result', '<!---->', '', 'Original 7 bytes, minified 0 bytes. Saved 7 bytes (100.0%).'],
    ['a larger result', 'abcd', 'abcde', 'Original 4 bytes, minified 5 bytes. Larger by 1 byte (25.0%).'],
    ['a result with fewer characters but more bytes', 'abc', '☃é', 'Original 3 bytes, minified 5 bytes. Larger by 2 bytes (66.7%).'],
    ['an unchanged result', 'é', 'é', 'Original 2 bytes, minified 2 bytes. Same size.'],
    ['empty input and output', '', '', 'Original 0 bytes, minified 0 bytes. Same size.'],
    ['empty input only', '', 'a', 'Original 0 bytes, minified 1 byte. Larger by 1 byte.'],
  ])('describes %s', (_name, original, minified, expected) => {
    expect(describeSizeChange(original, minified)).toBe(expected)
  })
})
