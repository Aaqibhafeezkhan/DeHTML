import { describe, expect, it } from 'vitest';
import { formatJson } from './formatJson';

describe('formatJson', () => {
  it.each([[2, '  '], [4, '    '], ['tabs', '\t']])('formats nested JSON with %s indentation', (width, unit) => {
    const source = '{"items":[true,false,null,{"empty":[],"object":{}}]}';
    const result = formatJson(source, width);
    expect(result).toBe(['{', unit + '"items": [', unit.repeat(2) + 'true,', unit.repeat(2) + 'false,', unit.repeat(2) + 'null,', unit.repeat(2) + '{', unit.repeat(3) + '"empty": [],', unit.repeat(3) + '"object": {}', unit.repeat(2) + '}', unit + ']', '}'].join('\n'));
    expect(JSON.parse(result)).toEqual(JSON.parse(source));
    expect(formatJson(result, width)).toBe(result);
  });

  it.each(['null', 'true', 'false', '9007199254740993', '1e400', '-0', '"こんにちは 🌍"', '[]', '{}'])('preserves a top-level value: %s', source => {
    expect(formatJson(' \r\n' + source + '\t ')).toBe(source);
  });

  it('preserves numeric precision, key order, duplicate keys and string tokens', () => {
    const source = '{"9":9007199254740993,"2":1.234567890123456789,"same":1e400,"same":-0,"text":"雪 🌍","escaped":"comma, braces {} brackets [] colon : quote \\" backslash \\\\ newline \\n"}';
    const result = formatJson(source);
    expect(JSON.parse(result)).toEqual(JSON.parse(source));
    expect(result).toContain('9007199254740993');
    expect(result).toContain('1.234567890123456789');
    expect(result).toContain('"same": 1e400');
    expect(result).toContain('"same": -0');
    expect(result).toContain('"text": "雪 🌍"');
  });

  it.each(['', '{"a":1,}', '[1,]', '{/* comment */"a":1}', '// comment\n{}', "{'a':1}", '{a:1}', '[undefined]', 'NaN', '01', '1 2', '"bad\nstring"', '\u00a0{}', '{"a":'])('rejects invalid strict JSON: %s', source => {
    expect(() => formatJson(source)).toThrow(SyntaxError);
  });
});
