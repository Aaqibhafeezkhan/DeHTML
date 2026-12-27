import { describe, expect, it } from 'vitest';
import { computeTextDiff as computeNumberedDiff, highlightDiffWords } from './textTools';

// Alignment tests compare row types and text; line numbers have their own suite below.
const computeTextDiff = (...args) => computeNumberedDiff(...args).map(({ type, text }) => ({ type, text }));

const equal = text => ({ type: 'equal', text });
const added = text => ({ type: 'added', text });
const removed = text => ({ type: 'removed', text });

describe('line diff alignment', () => {
  it.each(['\r\n', '\r', '\n', '\u2028', '\u2029'])('aligns lines separated by %j', separator => {
    const before = ['start', 'old', 'end'].join(separator);
    const after = ['start', 'new', 'end'].join(separator);
    expect(computeTextDiff(before, after)).toEqual([
      equal('start'), removed('old'), added('new'), equal('end'),
    ]);
  });

  it('preserves blank lines and line contents across mixed separators', () => {
    expect(computeTextDiff('head\r\n  keep\r\u2028old\nlast\u2029', 'head\u2028  keep\n\nnew\r\nlast\u2028'))
      .toEqual([equal('head'), equal('  keep'), equal(''), removed('old'), added('new'), equal('last')]);
  });

  it('keeps repeated blocks aligned after multiple adjacent insertions', () => {
    expect(computeTextDiff(
      'start\nrepeat\nkeep\nrepeat\nend',
      'start\nnew a\nnew b\nrepeat\nkeep\nrepeat\nend'
    )).toEqual([
      equal('start'), added('new a'), added('new b'),
      equal('repeat'), equal('keep'), equal('repeat'), equal('end')
    ]);
  });

  it('represents a moved block without removing the lines it passes', () => {
    expect(computeTextDiff(
      'start\nred\norange\nblue\ngreen\nyellow\nend',
      'start\nblue\ngreen\nyellow\nred\norange\nend'
    )).toEqual([
      equal('start'), removed('red'), removed('orange'),
      equal('blue'), equal('green'), equal('yellow'),
      added('red'), added('orange'), equal('end')
    ]);
  });

  it('keeps interior equal lines when both sides have edits around duplicates', () => {
    expect(computeTextDiff(
      'start\nold a\nkeep\nrepeat\nrepeat\nold b\nend',
      'start\nnew a\nnew b\nkeep\nrepeat\nrepeat\nnew c\nend'
    )).toEqual([
      equal('start'), removed('old a'), added('new a'), added('new b'),
      equal('keep'), equal('repeat'), equal('repeat'),
      removed('old b'), added('new c'), equal('end')
    ]);
  });

  it('uses the bounded large-input fallback without dropping lines or original spacing', () => {
    const common = Array.from({ length: 1200 }, (_, i) => `  line ${i}`);
    const before = ['old start', ...common, 'old end'];
    const after = ['new start', ...common.map(line => line.trim()), 'new end'];
    const result = computeTextDiff(before.join('\n'), after.join('\n'), true);

    expect(result).toHaveLength(common.length + 4);
    expect(result.filter(line => line.type === 'equal').map(line => line.text)).toEqual(common);
    expect(result.filter(line => line.type === 'removed').map(line => line.text)).toEqual(['old start', 'old end']);
    expect(result.filter(line => line.type === 'added').map(line => line.text)).toEqual(['new start', 'new end']);
  });
});

describe('final newline changes', () => {
  it.each([
    ['hello', 'hello\n', 'Final newline added'],
    ['hello\r\n', 'hello', 'Final newline removed'],
    ['hello\r', 'hello', 'Final newline removed'],
    ['hello', 'hello\u2028', 'Final newline added'],
    ['hello\u2029', 'hello', 'Final newline removed'],
  ])('reports the final newline separately for %j and %j', (before, after, text) => {
    expect(computeTextDiff(before, after)).toEqual([equal('hello'), { type: 'eof', text }]);
  });

  it('distinguishes empty input from one blank line', () => {
    expect(computeTextDiff('', '')).toEqual([]);
    expect(computeTextDiff('', '\n')).toEqual([added(''), { type: 'eof', text: 'Final newline added' }]);
  });

  it('keeps real trailing blank lines in the diff', () => {
    expect(computeTextDiff('hello\n', 'hello\n\n')).toEqual([equal('hello'), added('')]);
    expect(computeTextDiff('hello\u2028', 'hello\u2028\u2029')).toEqual([equal('hello'), added('')]);
  });

  it('continues to ignore horizontal whitespace when requested', () => {
    expect(computeTextDiff('hello  ', 'hello\n', true)).toEqual([
      equal('hello  '), { type: 'eof', text: 'Final newline added' },
    ]);
  });
});

describe('Unicode whitespace comparison', () => {
  it.each(['\u00a0', '\u2003', '\t', '\u0085', ' \t\u00a0\u2003'])(
    'ignores %j only on request without changing the original result text',
    whitespace => {
      const original = `A${whitespace}B`;
      expect(computeTextDiff(original, 'A B', true)).toEqual([equal(original)]);
      expect(computeTextDiff(original, 'A B')).toEqual([removed(original), added('A B')]);
    },
  );

  it('keeps Unicode line separators and the final newline independent of normalization', () => {
    expect(computeTextDiff('A\u00a0B\u2028C\tD', 'A B\nC D\u2029', true)).toEqual([
      equal('A\u00a0B'), equal('C\tD'), { type: 'eof', text: 'Final newline added' },
    ]);
  });
});

describe('ignoring blank lines', () => {
  it('filters inserted and removed blank lines, including CRLF and whitespace-only lines', () => {
    const text = 'a\r\n \t\r\nb\r\n\r\n';
    const clean = 'a\nb\n';
    for (const [left, right] of [[text, clean], [clean, text]]) {
      expect(computeTextDiff(left, right, false, true)).toEqual([equal('a'), equal('b')]);
    }
  });

  it('keeps blank lines and whitespace normalization independent', () => {
    const left = '  a  b\n\nc';
    const right = 'a b\nc';
    expect(computeTextDiff(left, right)).toContainEqual(removed(''));
    expect(computeTextDiff(left, right, true)).toEqual([equal('  a  b'), removed(''), equal('c')]);
    expect(computeTextDiff(left, right, false, true)).toContainEqual(removed('  a  b'));
    expect(computeTextDiff(left, right, true, true)).toEqual([equal('  a  b'), equal('c')]);
  });
});

describe('source line numbers', () => {
  const positions = (...args) => computeNumberedDiff(...args)
    .map(line => [line.type, line.originalLine, line.modifiedLine]);

  it('advances only the modified side for insertions', () => {
    expect(positions('a\nb', 'a\nnew 1\nnew 2\nb')).toEqual([
      ['equal', 1, 1], ['added', null, 2], ['added', null, 3], ['equal', 2, 4],
    ]);
  });

  it('advances only the original side for deletions', () => {
    expect(positions('a\nold 1\nold 2\nb', 'a\nb')).toEqual([
      ['equal', 1, 1], ['removed', 2, null], ['removed', 3, null], ['equal', 4, 2],
    ]);
  });

  it('numbers replacements and the equal lines between them', () => {
    expect(positions('start\nold a\nkeep\nold b\nend', 'start\nnew a\nnew b\nkeep\nnew c\nend')).toEqual([
      ['equal', 1, 1], ['removed', 2, null], ['added', null, 2], ['added', null, 3],
      ['equal', 3, 4], ['removed', 4, null], ['added', null, 5], ['equal', 5, 6],
    ]);
  });

  it('handles empty inputs on either side', () => {
    expect(positions('', '')).toEqual([]);
    expect(positions('', 'a\nb')).toEqual([['added', null, 1], ['added', null, 2]]);
    expect(positions('a\nb', '')).toEqual([['removed', 1, null], ['removed', 2, null]]);
  });

  it('does not assign a source line to final-newline markers', () => {
    expect(positions('a', 'a\n')).toEqual([['equal', 1, 1], ['eof', null, null]]);
    expect(positions('a\n', 'a')).toEqual([['equal', 1, 1], ['eof', null, null]]);
  });

  it('keeps source positions when blank lines are ignored', () => {
    expect(positions('a\n\n\nb\nold', '\na\nb\n\nnew', false, true)).toEqual([
      ['equal', 1, 2], ['equal', 4, 3], ['removed', 5, null], ['added', null, 5],
    ]);
  });

  it('numbers every source line once in the large-input fallback', () => {
    const common = Array.from({ length: 1200 }, (_, i) => `line ${i}`);
    const result = computeNumberedDiff(['old', ...common, 'old end'].join('\n'), ['new', 'extra', ...common, 'new end'].join('\n'));
    const numbers = side => result.map(line => line[side]).filter(number => number !== null);
    expect(numbers('originalLine')).toEqual(Array.from({ length: 1202 }, (_, i) => i + 1));
    expect(numbers('modifiedLine')).toEqual(Array.from({ length: 1203 }, (_, i) => i + 1));
  });
});

describe('optional word highlights', () => {
  const changes = (a, b) => highlightDiffWords(computeNumberedDiff(a, b))
    .map(line => line.parts?.filter(part => part.type !== 'equal').map(part => part.text).join(''));

  it('keeps repeated words aligned and marks punctuation, whitespace and Unicode', () => {
    expect(changes('go go café!', 'go go thé?')).toEqual(['café!', 'thé?']);
    expect(changes('a b', 'a  b')).toEqual([' ', '  ']);
    expect(changes('test 👨‍👩‍👧', 'test 🦊')).toEqual(['👨‍👩‍👧', '🦊']);
  });

  it('only marks the inserted or removed word on the affected side', () => {
    expect(changes('a b', 'a new b')).toEqual(['', 'new ']);
    expect(changes('a new b', 'a b')).toEqual(['new ', '']);
  });

  it('pairs lines by position without crossing context or touching unmatched lines', () => {
    const rows = computeNumberedDiff('red fox\nold\nsame\na', 'blue fox\nsame\nb');
    const display = highlightDiffWords(rows);
    expect(display.map(line => line.parts?.map(part => part.text).join('')))
      .toEqual(['red fox', undefined, 'blue fox', undefined, 'a', 'b']);
    expect(rows.every(line => !line.parts)).toBe(true);
  });

  it('falls back to plain lines for oversized pairs', () => {
    expect(changes('a '.repeat(2000), 'b '.repeat(2000))).toEqual([undefined, undefined]);
  });
});
