import { describe, expect, it } from 'vitest';
import { formatXml } from './formatXml';

describe('formatXml', () => {
  it('preserves XML declarations, processing instructions, namespaces, case, comments, CDATA and self-closing elements', () => {
    const input = '<?xml version="1.0" encoding="UTF-8"?><?app keep?><Svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><LinearGradient id="g"><Stop offset="0"/></LinearGradient><Text><![CDATA[A < B]]></Text><!--keep--></Svg>';
    expect(formatXml(input)).toBe([
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<?app keep?>',
      '<Svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">',
      '  <LinearGradient id="g">',
      '    <Stop offset="0"/>',
      '  </LinearGradient>',
      '  <Text><![CDATA[A < B]]></Text>',
      '  <!--keep-->',
      '</Svg>',
    ].join('\n'));
  });

  it('preserves mixed content and xml:space while remaining stable on repeat formatting', () => {
    const mixed = '<Root><Text> a <b>bold</b> c </Text></Root>';
    expect(formatXml(mixed)).toBe('<Root>\n  <Text> a <b>bold</b> c </Text>\n</Root>');
    const preserved = '<Root xml:space="preserve">  <Child/>\n</Root>';
    expect(formatXml(preserved)).toBe(preserved);
    const formatted = formatXml('<Root><Child/><Other/></Root>');
    expect(formatXml(formatted)).toBe(formatted);
  });

  it('supports tab indentation', () => {
    expect(formatXml('<Root><Child><Leaf/></Child></Root>', '\t')).toBe('<Root>\n\t<Child>\n\t\t<Leaf/>\n\t</Child>\n</Root>');
  });

  it.each([
    '<Root><Path></Root>',
    '<Root><Path>',
    '<Root/><Other/>',
    '<Root a=unquoted/>',
    '<Root a="x" a="y"/>',
    '<Root>bad & value</Root>',
    '<Root><!-- a -- b --></Root>',
  ])('rejects malformed XML: %s', source => {
    expect(() => formatXml(source)).toThrow();
  });
});
