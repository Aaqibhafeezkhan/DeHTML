import { describe, expect, it } from 'vitest';
import { buildUnifiedDiff } from './textTools';

// Unified diff text follows git diff's output: a/ and b/ headers, three lines
// of context, omitted ",1" counts and a trailing newline after the last line.
const patch = (...lines) => lines.join('\n') + '\n';
const headers = ['--- a/original.txt', '+++ b/original.txt'];
const NO_NEWLINE = '\\ No newline at end of file';

describe('buildUnifiedDiff', () => {
  it('writes a replacement hunk with context lines', () => {
    expect(buildUnifiedDiff('same\nold\n', 'same\nnew\n')).toBe(patch(...headers,
      '@@ -1,2 +1,2 @@',
      ' same',
      '-old',
      '+new',
    ));
  });

  it('returns an empty string for identical inputs', () => {
    expect(buildUnifiedDiff('a\nb\n', 'a\nb\n')).toBe('');
    expect(buildUnifiedDiff('', '')).toBe('');
    expect(buildUnifiedDiff('same', 'same')).toBe('');
  });

  it('writes added and removed lines for pure insertions and deletions', () => {
    expect(buildUnifiedDiff('a\nb\n', 'a\nb\nc\nd\n')).toBe(patch(...headers,
      '@@ -1,2 +1,4 @@',
      ' a',
      ' b',
      '+c',
      '+d',
    ));
    expect(buildUnifiedDiff('a\nb\nc\nd\n', 'a\nd\n')).toBe(patch(...headers,
      '@@ -1,4 +1,2 @@',
      ' a',
      '-b',
      '-c',
      ' d',
    ));
  });

  it('handles empty inputs on either side', () => {
    expect(buildUnifiedDiff('', 'a\nb\n')).toBe(patch(...headers,
      '@@ -0,0 +1,2 @@',
      '+a',
      '+b',
    ));
    expect(buildUnifiedDiff('a\nb\n', '')).toBe(patch(...headers,
      '@@ -1,2 +0,0 @@',
      '-a',
      '-b',
    ));
    expect(buildUnifiedDiff('', '\n')).toBe(patch(...headers,
      '@@ -0,0 +1 @@',
      '+',
    ));
    expect(buildUnifiedDiff('\n', '')).toBe(patch(...headers,
      '@@ -1 +0,0 @@',
      '-',
    ));
  });

  it('marks a missing final newline when it is added or removed', () => {
    expect(buildUnifiedDiff('hello', 'hello\n')).toBe(patch(...headers,
      '@@ -1 +1 @@',
      '-hello',
      NO_NEWLINE,
      '+hello',
    ));
    expect(buildUnifiedDiff('hello\n', 'hello')).toBe(patch(...headers,
      '@@ -1 +1 @@',
      '-hello',
      '+hello',
      NO_NEWLINE,
    ));
  });

  it('marks both sides when the last line stays unterminated', () => {
    expect(buildUnifiedDiff('a\nb', 'a\nc')).toBe(patch(...headers,
      '@@ -1,2 +1,2 @@',
      ' a',
      '-b',
      NO_NEWLINE,
      '+c',
      NO_NEWLINE,
    ));
  });

  it('re-emits an unterminated last line when lines are appended after it', () => {
    expect(buildUnifiedDiff('a\nb', 'a\nb\nc')).toBe(patch(...headers,
      '@@ -1,2 +1,3 @@',
      ' a',
      '-b',
      NO_NEWLINE,
      '+b',
      '+c',
      NO_NEWLINE,
    ));
    expect(buildUnifiedDiff('a\nb\nc', 'a\nb\nc\nd')).toBe(patch(...headers,
      '@@ -1,3 +1,4 @@',
      ' a',
      ' b',
      '-c',
      NO_NEWLINE,
      '+c',
      '+d',
      NO_NEWLINE,
    ));
  });

  it('merges changes separated by up to twice the context and splits wider gaps', () => {
    const original = Array.from({ length: 12 }, (_, index) => `l${index + 1}`).join('\n') + '\n';
    const close = Array.from({ length: 12 }, (_, index) => [1, 8].includes(index + 1) ? `b${index + 1}` : `l${index + 1}`).join('\n') + '\n';
    expect(buildUnifiedDiff(original, close)).toBe(patch(...headers,
      '@@ -1,11 +1,11 @@',
      '-l1',
      '+b1',
      ' l2',
      ' l3',
      ' l4',
      ' l5',
      ' l6',
      ' l7',
      '-l8',
      '+b8',
      ' l9',
      ' l10',
      ' l11',
    ));
    const far = Array.from({ length: 12 }, (_, index) => (index + 1 === 1 ? 'a1' : index + 1 === 9 ? 'a9' : `l${index + 1}`)).join('\n') + '\n';
    expect(buildUnifiedDiff(original, far)).toBe(patch(...headers,
      '@@ -1,4 +1,4 @@',
      '-l1',
      '+a1',
      ' l2',
      ' l3',
      ' l4',
      '@@ -6,7 +6,7 @@',
      ' l6',
      ' l7',
      ' l8',
      '-l9',
      '+a9',
      ' l10',
      ' l11',
      ' l12',
    ));
  });

  it('supports a custom context size and file labels', () => {
    expect(buildUnifiedDiff('a\nb\nc\n', 'a\nx\nc\n', { context: 0, originalLabel: 'before.txt', modifiedLabel: 'after.txt' })).toBe(patch(
      '--- a/before.txt',
      '+++ b/after.txt',
      '@@ -2 +2 @@',
      '-b',
      '+x',
    ));
    expect(buildUnifiedDiff('a\nb\nc\n', 'a\nx\nc\n', { context: 0, originalLabel: 'a\nb', modifiedLabel: 'c' })).toBe(patch(
      '--- a/a b',
      '+++ b/c',
      '@@ -2 +2 @@',
      '-b',
      '+x',
    ));
  });

  it('normalizes CRLF, CR and Unicode line separators to LF in the patch', () => {
    expect(buildUnifiedDiff('a\r\nb\r\n', 'a\r\nc\r\n')).toBe(patch(...headers,
      '@@ -1,2 +1,2 @@',
      ' a',
      '-b',
      '+c',
    ));
    expect(buildUnifiedDiff('a\u2028b\u2029', 'a\u2028c\u2029')).toBe(patch(...headers,
      '@@ -1,2 +1,2 @@',
      ' a',
      '-b',
      '+c',
    ));
  });

  it('treats two trailing newlines as a real added blank line', () => {
    expect(buildUnifiedDiff('hello\n', 'hello\n\n')).toBe(patch(...headers,
      '@@ -1 +1,2 @@',
      ' hello',
      '+',
    ));
  });
});
