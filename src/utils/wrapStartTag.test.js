import { describe, expect, it } from 'vitest';
import { wrapStartTag } from './wrapStartTag';

const wrap = (source, options) => wrapStartTag(source, { indent: '', attributeIndent: '  ', maxWidth: 20, ...options });
const parse = html => {
  const element = new DOMParser().parseFromString(html, 'text/html').body.firstElementChild;
  return [element.localName, ...Array.from(element.attributes, ({ name, value }) => [name, value])];
};

describe('wrapStartTag', () => {
  it('wraps a tag only when it is longer than the maximum width', () => {
    const tag = '<a id="b" class="c">';
    expect(tag).toHaveLength(20);
    expect(wrap(tag)).toBe(tag);
    expect(wrap(tag, { maxWidth: 19 })).toBe('<a\n  id="b"\n  class="c"\n>');
  });

  it('counts the indentation, with a tab as four characters', () => {
    const tag = '<a id="b" class="c">';
    expect(wrap(tag, { indent: '  ', attributeIndent: '    ', maxWidth: 22 })).toBe(tag);
    expect(wrap(tag, { indent: '  ', attributeIndent: '    ', maxWidth: 21 })).toBe('<a\n    id="b"\n    class="c"\n  >');
    expect(wrap(tag, { indent: '\t', attributeIndent: '\t\t', maxWidth: 24 })).toBe(tag);
    expect(wrap(tag, { indent: '\t', attributeIndent: '\t\t', maxWidth: 23 })).toBe('<a\n\t\tid="b"\n\t\tclass="c"\n\t>');
  });

  it.each([
    ['order and duplicates', '<p title="z" class="a" title="y" id="b">', ['title="z"', 'class="a"', 'title="y"', 'id="b"'], '>'],
    ['boolean attributes', '<input required type=text disabled>', ['required', 'type=text', 'disabled'], '>'],
    ['quotes and spaces in values', '<p title=" a  \'b\' " data-x=\'c > "d"\'>', ['title=" a  \'b\' "', 'data-x=\'c > "d"\''], '>'],
    ['line breaks in values', '<p title="a\n   b" class="long enough">', ['title="a\n   b"', 'class="long enough"'], '>'],
    ['entities', '<a title="&lt;&amp;&#39;" href="?a=1&amp;b=2">', ['title="&lt;&amp;&#39;"', 'href="?a=1&amp;b=2"'], '>'],
    ['unquoted values', '<a href=/a/b?c=d data-long=value>', ['href=/a/b?c=d', 'data-long=value'], '>'],
    ['space around the equals sign', '<a href = "/a" title= "long title">', ['href = "/a"', 'title= "long title"'], '>'],
    ['framework attribute names', '<a @click.stop="go()" :class="{ b }" [c]="d">', ['@click.stop="go()"', ':class="{ b }"', '[c]="d"'], '>'],
    ['a self-closing tag', '<img src="example.png" alt="" />', ['src="example.png"', 'alt=""'], '/>'],
    ['values without a space between them', '<a href="example"title="long">', ['href="example"', 'title="long"'], '>'],
  ])('copies attributes as written: %s', (_, tag, attributes, end) => {
    const result = wrap(tag);
    const name = tag.match(/^<\w+/)[0];
    expect(result).toBe([name, ...attributes.map(text => '  ' + text), end].join('\n'));
    expect(parse(result)).toEqual(parse(tag));
    expect(wrap(result)).toBe(result);
  });

  it('keeps a slash that ends an unquoted value apart from the end of the tag', () => {
    expect(wrap('<a title="long title" href=/b/>')).toBe('<a\n  title="long title"\n  href=/b/>');
    expect(wrap('<a title="long title" href=/b/ >')).toBe('<a\n  title="long title"\n  href=/b/\n>');
    expect(wrap('<a title="long title" href=/b/ />')).toBe('<a\n  title="long title"\n  href=/b/\n/>');
    expect(wrap('<a  href=/b/>')).toBe('<a href=/b/>');
    expect(wrap('<a\n  href=/b/\n>')).toBe('<a href=/b/ >');
  });

  it('puts a wrapped tag that fits on one line again', () => {
    expect(wrap('<a\n  href="/b"\n  download\n>', { maxWidth: 80 })).toBe('<a href="/b" download>');
    expect(wrap('<img\n  src="b.png"\n  alt=""\n/>', { maxWidth: 80 })).toBe('<img src="b.png" alt="" />');
  });

  it('returns what follows the start tag unchanged', () => {
    expect(wrap('<script src="long-name.js">if (a  <  b) c = "<p id=\'d\'   class>";</script>'))
      .toBe('<script\n  src="long-name.js"\n>if (a  <  b) c = "<p id=\'d\'   class>";</script>');
  });

  it.each([
    ['text', 'a long text without any tag'],
    ['an end tag', '</a-long-custom-element-name>'],
    ['a comment', '<!-- <a href="a long comment"> -->'],
    ['a doctype', '<!DOCTYPE html PUBLIC "a long identifier">'],
    ['no attributes', '<a-long-custom-element-name>'],
    ['a slash between attributes', '<a title="long title" / href="b">'],
    ['quotes in an unquoted value', '<a title="long title" href=b"c  d">'],
    ['a missing value', '<a title="long title" href=>'],
  ])('leaves other input alone: %s', (_, source) => {
    expect(wrap(source)).toBe(source);
  });
});
