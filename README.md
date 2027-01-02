# DeHTML

[![GitHub Pages](https://github.com/Aaqibhafeezkhan/DeHTML/actions/workflows/deploy.yml/badge.svg)](https://github.com/Aaqibhafeezkhan/DeHTML/actions/workflows/deploy.yml)

DeHTML is a browser-based toolkit for working with HTML and related web code. It brings common text and markup tasks together in one lightweight React application.

## Tools

| Tool | What it does |
| --- | --- |
| **Strip Tags** | Extracts readable text from pasted or locally imported HTML markup. The statistics panel and copied summary include character, word, and line counts plus the UTF-8 byte size of the result. Script and style contents are omitted. |
| **Encode / Decode** | Converts text to HTML entities or decodes HTML markup/entities back to text. |
| **Diff Viewer** | Compares two text inputs line by line and marks equal, removed, and added lines. |
| **Formatter** | Adds indentation and line breaks to pasted HTML or CSS to make its structure easier to read. |
| **Minifier** | Compacts HTML, CSS, JavaScript, or strict JSON. |
| **Previewer** | Renders pasted or locally imported HTML, CSS, and JavaScript in a sandboxed iframe with a live preview. |
| **Table to CSV** | Choose comma (default) or semicolon for CSV, or tab for TSV. Convert again after switching delimiters. If the selected table contains nested tables, a warning appears before conversion. The export keeps surrounding cell text and skips nested tables. Use **Table to export** to select a nested table separately. Formula-like values are prefixed with an apostrophe, except for signed numbers. |

## Examples

### Strip HTML tags

Input:

```html
<p>Hello <strong>world</strong>!</p>
```

Output:

```text
Hello world!
```

Use **Import HTML file** in Strip Tags to load a local .html or .htm file into the editor. Review it before selecting **Strip HTML Tags**. The file is read in the browser.

**Characters** counts grapheme clusters in both the statistics panel and the copied summary. An accent combined with a letter, a flag such as 🇨🇦, a joined emoji such as 👩‍💻, and a CRLF line break each count as one. Browsers without `Intl.Segmenter` count Unicode code points instead, so these sequences can count as multiple characters. Word, line, and UTF-8 byte counts use the original text in either case.

The Strip Tags tool puts adjacent navigation, form, fieldset, details, and dialog elements on separate lines while keeping inline text together. Choose **Single newline** (default), **Blank line**, or **Space** under **Block separator** to change how structural block boundaries are joined without altering inline content, `<br>` line breaks, or whitespace-sensitive elements. It preserves indentation and blank lines inside `<pre>`, `<code>`, and `<textarea>` while removing nested markup. Non-empty image `alt` text is included in place. Images without useful alternative text can use text referenced by `aria-labelledby`. When an element has no readable child text, its `aria-labelledby` IDs are resolved in order. The tool skips missing and repeated IDs and includes each label once. If no referenced text is available, an element such as an icon-only button can use its `aria-label` instead. Image URLs and other attributes are not copied to the output. The line count includes blank lines and lines containing only whitespace.

Select **Include form values** to add safe visible form state in document order: values of text, number, date and other text-like inputs, textarea content (kept once), selected options of single and multiple selects, and values of checked checkboxes and radios. Password, file, hidden and image inputs never contribute their values, so secrets and local file paths stay out of the output. Disabled controls keep their visible value, and unchecked boxes and radios add nothing. A control value is skipped when its label already shows the same text.

Unordered list items start with `- `, and ordered items with their number, including the list's `start` value. An `<ol reversed>` counts down from `start` if provided, or from the number of direct `<li>` children otherwise. Nested lists are indented by two spaces per level.

The Strip Tags tool separates adjacent table header and data cells with tabs, and table rows with newlines, so values remain distinct in copied plain text.

### Encode and decode entities

Choose **Text** for text between tags. **Quoted attribute** also escapes both kinds of quotes, so you can put the result inside single or double quotes. Neither option sanitizes scripts or URLs.

Select **Use numeric references for non-ASCII characters** to encode characters such as é as `&#233;`. An emoji gets one reference even when it occupies two UTF-16 code units. The encoder leaves C1 controls unchanged because browsers can decode their numeric references as different characters.

Encode:

```text
Input:  <div>A & B</div>
Output: &lt;div&gt;A &amp; B&lt;/div&gt;
```

Decode reads the browser's parsed text. Actual tags are omitted, but escaped
tags become literal characters in the output. It decodes one layer at a time:

```text
Input:  <strong>Hello &amp; welcome</strong>
Output: Hello & welcome

Input:  &lt;strong&gt;Hello&lt;/strong&gt;
Output: <strong>Hello</strong>

Input:  &amp;lt;strong&amp;gt;
Output: &lt;strong&gt;
```

Spaces, tabs, and line breaks can be processed on their own. When pasting into the input (including inserting at the caret or replacing a selection), if the result contains only spaces, tabs, or line breaks, Copy and Download preserve pasted CRLF line endings even though the textarea displays them as normal line breaks.

### Encode and decode URL components

Choose **Encode URL Component** or **Decode URL Component**, then press **Encode** or **Decode**. These use JavaScript's `encodeURIComponent` and `decodeURIComponent` for a single component such as a query parameter value. For example, `café & tea` encodes to `caf%C3%A9%20%26%20tea` and decodes back. Spaces become `%20`; literal `+` signs are preserved when decoding. Malformed percent sequences and invalid UTF-8 show an error. HTML entity actions remain available separately.

### Compare text

The Diff Viewer aligns matching lines in the original and modified inputs. It prefixes unchanged lines with two spaces, removed lines with `-`, and added lines with `+`. Enable **Highlight word changes** to mark edits within paired removed and added lines. This display option leaves exports unchanged. Very large comparisons and browsers without word segmentation keep the line view. Use **Copy Diff** or **Download Diff** to get the same formatted result. **Swap Texts** exchanges the two inputs and clears the result, so compare again afterwards. A bracketed final newline marker appears when an ending line break is added or removed. **Ignore whitespace differences** treats Unicode spaces, including non-breaking and em spaces, like ordinary spaces for matching without changing the displayed or copied text. **Ignore blank lines** skips empty and whitespace-only lines independently of whitespace matching. The final newline marker still reflects the original inputs. Both the Diff Viewer and the Lines statistic recognize CRLF, CR, LF, and the Unicode line and paragraph separators (U+2028 and U+2029).

Original:

```text
same
old
```

Modified:

```text
same
new
extra
```

Result:

```diff
  same
- old
+ new
+ extra
```

Next to each row, the viewer shows its line number in the original and modified text. The gutter is blank where a line does not exist on that side, and final-newline markers have no line number. Above the rows, it shows how many lines were added, removed, and unchanged; final-newline markers are not counted. A run of more than 10 unchanged lines is collapsed to its first and last three lines; select **Show … unchanged lines** to see the rest. Copied and downloaded diffs contain the complete comparison in the format above, without line numbers or counts. Use **Copy Unified Diff** or **Download Unified Diff** to export the exact inputs as a standard unified diff (`comparison.patch`) with `--- a/original.txt` and `+++ b/original.txt` headers, `@@` hunk headers, and `\ No newline at end of file` markers for unterminated last lines. The unified diff always compares the exact inputs, ignoring the whitespace and blank-line compare options, so the patch applies cleanly to the original file; it is disabled when the inputs are identical.

### Format HTML

Input:

```html
<div><p>Hello</p><img src="example.png"></div>
```

The Formatter uses two spaces per level by default. Select **4 spaces** for a wider indent or **Tabs** for one tab per level. The formatter preserves spacing in inline text and adjacent inline elements and leaves the contents of preformatted, script, and style elements unchanged. The same goes for `<title>`, `<textarea>`, `<iframe>`, and the obsolete `<xmp>`, `<noembed>`, and `<noframes>`, and for everything after `<plaintext>`, which has no end tag. `<noscript>` holds markup when scripts are off, so it is formatted like any other element. Obsolete elements without an end tag (`<frame>`, `<basefont>`, `<bgsound>`, `<keygen>`) are not supported: what follows them is indented as if it were inside them. Structural markup is still indented; the formatter does not inspect page CSS. Its output is a readability aid, not a standards-compliant HTML parser or formatter.

Start tags are copied as written by default. Select **80**, **100**, or **120** characters under **Wrap attributes at width** to put each attribute of a longer start tag on its own line:

```html
<a
  class="button button-primary"
  href="https://example.com/a/long/address?with=parameters&amp;more=parameters"
  download
>Download</a>
```

The width includes the tag's indentation, with a tab counted as four characters, but not the text or other tags on the same line. A start tag that fits is put on one line. Attribute order, names, quotes, values, and entities are copied as written, so a single long value can still exceed the width. Tags inside `<pre>` and `<listing>` are not wrapped.

Select **CSS** under **Language** to format a stylesheet instead. Rules, nested at-rules such as `@media` and `@supports`, and declarations are indented with the same setting, and comma-separated selectors go on separate lines. Strings, comments, URLs, escapes, and custom-property values are copied as written. An unclosed block, string, comment, or bracket, a stray closing brace, or a selector without a block shows an error with its line number instead of output. This is not a CSS validator: property names and values are not checked.


Select **JSON** under **Language** to format strict JSON with the same indentation controls. Objects, arrays, and scalar values are supported. The formatter preserves original number and string tokens (including large numbers and escapes), key order, duplicate keys, and Unicode without a parse/stringify round trip. Comments and trailing commas are rejected. Invalid input produces an accessible parse error, and editing or changing modes clears stale output. JSON downloads use `formatted.json`.

### Minify code

The Minifier offers separate HTML, CSS, JavaScript, and JSON modes. Switching modes keeps your input, but you need to minify again before copying or downloading a result. Editing the input also clears the previous result.

JSON mode validates the input and removes only whitespace outside strings. It preserves escapes, key order, and the exact digits of large numbers. If the input contains comments, trailing commas, or other invalid JSON, the editor keeps your input so you can correct it.

JavaScript mode preserves string, template text, and regular-expression contents while removing ordinary comments and compacting whitespace where possible. Block comments starting with `/*!` or containing `@license` or `@preserve` stay in place. JavaScript also keeps `//# sourceMappingURL=…` and `//# sourceURL=…` directives (including the legacy `//@` forms) on separate lines. In HTML mode, comments and some formatting whitespace are removed. The space between the inline elements below is preserved:

```html
<!-- greeting --><div>
  <span>Hello</span> <strong>world</strong>
</div>
```

```html
<div><span>Hello</span> <strong>world</strong></div>
```

In CSS mode, the minifier compacts formatting outside quoted values and leaves their contents unchanged, including spaces and escapes in `content`, quoted `url(...)` values, and `@property` descriptors such as `syntax`. In custom property values such as `--gap: { a : b }`, only the ends are trimmed and other whitespace is shortened to one space, because what the value is used for is not known. Ordinary CSS comments are removed; an empty `/**/` stays in a custom property where two tokens would otherwise join; license comments starting with `/*!` are kept verbatim.

### Export tables with merged cells

Table to CSV repeats the text of a cell with `rowspan` or `colspan` in every position the cell covers:

```html
<table>
  <tr><th rowspan="2">Name</th><th colspan="2">Score</th></tr>
  <tr><th>Math</th><th>Art</th></tr>
  <tr><td>Ann</td><td>1</td><td>2</td></tr>
</table>
```

```text
Name,Score,Score
Name,Math,Art
Ann,1,2
```

As in browsers, a `rowspan` ends with its `<thead>`, `<tbody>`, or `<tfoot>`, `rowspan="0"` covers the rest of that section, and an invalid span counts as 1. Columns at the right edge that only exist because of a large `colspan` are left out, and short rows are filled with empty cells. A table that would grow beyond 1,000,000 cells shows an error instead. Tables without merged cells are exported row by row, without filling short rows.

### Preview HTML, CSS, and JavaScript

Use **Import HTML file** to load a local `.html` or `.htm` file into the Previewer. Files larger than 500,000 bytes are rejected before reading; read failures leave the current editor content unchanged. Importing never enables script execution.

The Previewer updates an iframe shortly after you stop editing the input. Clear **Update preview automatically** to pause updates, then select **Render Preview** to apply the current source. Pausing never changes the editor contents. Use the **Preview width** selector to choose Mobile (375px), Tablet (768px), Desktop (1440px, the default), or Custom. Enter a whole number from 1 to 8192 pixels for a custom width. Invalid input keeps the last valid width. Narrower screens can scroll horizontally inside the keyboard-focusable preview region. Changing width preserves the selected height. Blocked resources, script errors, and `console.error()` and `console.warn()` calls are listed below the preview; console text is cut after 500 characters, and at most 100 console calls per render are listed. For example, you can paste markup with a style block and a script:

```html
<h1 id="title">Hello</h1>
<style>
  h1 { color: hotpink; }
</style>
<script>
  document.getElementById('title').textContent = 'Hello from JavaScript!';
</script>
```

## Important behavior and limitations

- **Input:** Most tools work with text pasted into their editors. Strip Tags and Previewer also support local `.html` and `.htm` imports in the browser; remote URL import is not provided.
- **HTML parsing:** Strip Tags and Encode / Decode use the browser's DOM APIs. Their output follows browser parsing and text extraction behavior; they are not HTML validators.
- **Formatting:** The Formatter uses lightweight tag-based indentation for HTML. End tags left out after `<li>`, `<dt>`, `<dd>`, and `<p>` are taken into account and are not added to the output. It does not implement the full HTML parsing specification, so complex or malformed markup may not be formatted as expected.
- **Diffing:** The Diff Viewer aligns matching lines around edits. For very large changed sections it uses a faster look-ahead that can show extra changes. It does not interpret syntax or mark moves separately.
- **Minification:** HTML mode removes comments, except conditional comments such as `<!--[if mso]>...<![endif]-->`, which it keeps exactly as they are, and drops whitespace-only gaps between tags when at least one is a recognized block element. It preserves gaps between inline tags, text containing non-whitespace characters, and whitespace within `<pre>`, `<code>`, and `<textarea>`. CSS and JavaScript modes remain lightweight text transformations and are not production-grade syntax-aware minifiers. Review output before use.
- **Preview security:** Previewed markup is not sanitized. Scripts in the input execute inside an iframe with the `allow-scripts` sandbox permission. The sandbox does not grant same-origin access, but this tool is not a security boundary for untrusted content or a general-purpose HTML sanitizer. Only preview content you trust.
- **No validation guarantees:** A successful transformation does not mean the input is valid, accessible, secure, or production-ready.

## Getting started

### Requirements

- Node.js 22
- npm

### Install dependencies

```bash
git clone https://github.com/Aaqibhafeezkhan/DeHTML.git
cd DeHTML
npm install
```

### Start the development server

```bash
npm run dev
```

Vite prints the local development URL in the terminal.

### Build for production

```bash
npm run build
```

The production build is generated in the `dist/` directory.

## Testing and quality checks

Run the test suite:

```bash
npm test
```

Run tests with V8 coverage:

```bash
npm run test:coverage
```

Run ESLint:

```bash
npm run lint
```

## Deployment

DeHTML is configured for GitHub Pages. The Vite base path is set to `/DeHTML/` in `vite.config.js`.

The GitHub Actions workflow in `.github/workflows/deploy.yml` is manual-only. To publish the current `main` branch, open **Actions → Deploy to GitHub Pages → Run workflow** and start it. The single job installs the locked dependencies, builds the `dist/` site once, and deploys that artifact to GitHub Pages. Pushes, pull requests, schedules, and releases do not start a deployment. After the run succeeds, verify the published site at the configured GitHub Pages URL.

## Contributing

Contributions are welcome, including focused bug fixes, tests, documentation improvements, and ideas for new tools. Start with the [contribution guide](CONTRIBUTING.md), then choose an open, unassigned task: [good first issues](https://github.com/Aaqibhafeezkhan/DeHTML/issues?q=is%3Aissue+is%3Aopen+no%3Aassignee+label%3A%22good+first+issue%22) · [up for grabs](https://github.com/Aaqibhafeezkhan/DeHTML/issues?q=is%3Aissue+is%3Aopen+no%3Aassignee+label%3Aup-for-grabs) · [help wanted](https://github.com/Aaqibhafeezkhan/DeHTML/issues?q=is%3Aissue+is%3Aopen+no%3Aassignee+label%3A%22help+wanted%22).

Before starting, comment on the issue with your intended approach so maintainers and other contributors can avoid duplicate work.

You can also [report a bug](https://github.com/Aaqibhafeezkhan/DeHTML/issues/new?template=bug_report.yml) or [request a feature](https://github.com/Aaqibhafeezkhan/DeHTML/issues/new?template=feature_request.yml).

## Legacy version

The previous vanilla JavaScript implementation remains available in the `legacy/` directory and is linked from the application footer.

## License

DeHTML is released under the [MIT License](LICENSE).


## Previewer sandbox boundary

The Previewer uses an iframe with the `allow-scripts` sandbox permission so pasted scripts can run as part of the preview. It does not grant `allow-same-origin`, top-level navigation, or pop-up permissions. The editor preserves the full input and warns when it exceeds 500,000 characters; it does not silently truncate large examples. This sandbox is a browser isolation measure, not an HTML sanitizer or a guarantee that arbitrary untrusted embedded content is safe. Use only code and embedded resources you trust.
