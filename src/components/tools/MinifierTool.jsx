import { minifyCss } from '../../utils/minifyCss';
import { useState } from 'react';
import { useToast } from '../../context/ToastContext';
import { minifyHtmlSafely } from '../../utils/textTools';
import { downloadTextFile } from '../../utils/downloadText';
import { describeSizeChange } from '../../utils/sizeChange';
import styles from './ToolLayout.module.css';

const lineBreak = /[\n\r\u2028\u2029]/;
const controlHead = /^(?:if|for|while|with|switch|catch)$/;
const expressionKeyword = /^(?:return|throw|case|delete|void|typeof|new|in|instanceof|else|do|default|extends)$/;
const ambiguousKeyword = /^(?:await|yield|of|break|continue|debugger)$/;

function minifyJavaScript(input) {
  const word = /#?[$_\p{ID_Start}0-9][$\u200c\u200d\p{ID_Continue}]*/uy;
  const punctuation = /\.\.\.|\+\+|--|[=+\-*/%<>^~{}()[\],;:.?&|!]/y;
  const regexFlags = /[$\u200c\u200d\p{ID_Continue}]*/uy;
  const delimiter = /^[{}()[\],;:]$/;
  const compactOperator = /^[=+\-*%<>^~?&|!]/;
  const anyOperator = /^[=+\-*/%<>^~.?&|!]/;

  function readLiteral(start, quote) {
    let inClass = false;
    let text = '';
    let segment = start;
    for (let i = start + 1; i < input.length; i++) {
      const char = input[i];
      if (char === '\\') {
        i += input.startsWith('\r\n', i + 1) ? 2 : 1;
      } else if (quote === '`' && input.startsWith('${', i)) {
        const expression = compact(i + 2, true);
        if (!expression) return null;
        text += input.slice(segment, i + 2) + expression.text;
        segment = i = expression.end;
      } else if (quote === '/' && char === '[') {
        inClass = true;
      } else if (quote === '/' && char === ']') {
        inClass = false;
      } else if (char === quote && !inClass) {
        let end = i + 1;
        if (quote === '/') {
          regexFlags.lastIndex = end;
          end += regexFlags.exec(input)[0].length;
        }
        return { text: text + input.slice(segment, end), end };
      } else if (quote !== '`' && lineBreak.test(char)) {
        return null;
      }
    }
    return null;
  }

  function compact(start, interpolation = false) {
    const parens = [];
    let braces = 0;
    let output = '';
    let previous = '';
    let slash = 'regex';
    let control = false;
    let i = start;
    while (i < input.length) {
      const gap = i;
      let notices = '';
      while (i < input.length) {
        if (/\s/.test(input[i])) i++;
        else if (input.startsWith('//', i)) {
          const start = i;
          while (i < input.length && !lineBreak.test(input[i])) i++;
          const comment = input.slice(start, i);
          if (/^\/\/[@#]\s*source(?:Mapping)?URL=\S+\s*$/.test(comment)) {
            // Keep each directive on its own line so it cannot swallow the next token.
            if (notices ? !notices.endsWith('\n') : previous) notices += '\n';
            notices += comment + (i < input.length ? '\n' : '');
          }
        } else if (input.startsWith('/*', i)) {
          const end = input.indexOf('*/', i + 2);
          if (end < 0) break;
          const comment = input.slice(i, end + 2);
          if (comment.startsWith('/*!') || /@(license|preserve)\b/.test(comment)) {
            // A division slash immediately followed by /* would start a line comment.
            if (!notices && previous === '/') notices += ' ';
            notices += comment;
          }
          i = end + 2;
        } else break;
      }
      if (i === input.length) {
        output += notices;
        break;
      }
      const char = input[i];
      const newline = lineBreak.test(input.slice(gap, i));
      if (interpolation && char === '}' && !braces) return { text: output + notices, end: i };

      let token;
      if (!input.startsWith('<!--', i) && !input.startsWith('-->', i) && !input.startsWith('/*', i)) {
        if (char === '"' || char === "'" || char === '`' || (char === '/' && slash === 'regex')) {
          token = readLiteral(i, char);
        } else if (char !== '/' || (slash === 'division' && !newline)) {
          word.lastIndex = punctuation.lastIndex = i;
          const text = word.exec(input)?.[0] ?? punctuation.exec(input)?.[0];
          if (text) token = { text, end: i + text.length };
        }
      }
      // Keep the rest unchanged when a slash or other syntax cannot be classified safely.
      if (!token) return interpolation ? null : { text: output + input.slice(gap) };

      output += notices;
      if (previous && gap < i && !notices.endsWith('\n')) {
        const tight = delimiter.test(previous) || delimiter.test(token.text)
          || (compactOperator.test(previous) && !anyOperator.test(token.text))
          || (compactOperator.test(token.text) && !anyOperator.test(previous));
        output += newline ? '\n' : tight || notices ? '' : ' ';
      }
      output += token.text;

      if (char === '(') parens.push(control);
      if (char === '{') braces++;
      if (char === '}') braces--;
      const property = previous === '.';
      control = !property && (controlHead.test(token.text) || (control && token.text === 'await'));
      if (char === ')') slash = parens.pop() ? 'regex' : 'division';
      else if (char === '}' || (!property && ambiguousKeyword.test(token.text))) slash = 'unknown';
      else if (token.text === '++' || token.text === '--') {
        if (newline && slash === 'division') slash = 'unknown';
      } else if ((!property && expressionKeyword.test(token.text)) || /^[=+\-*/%<>^~{([,;:?&|!]$/.test(token.text)
        || token.text === '...') slash = 'regex';
      else slash = 'division';
      previous = token.text;
      i = token.end;
    }
    return interpolation ? null : { text: output };
  }

  return compact(0).text;
}

export default function MinifierTool() {
  const [input, setInput] = useState('');
  const [output, setOutput] = useState('');
  const [sizeChange, setSizeChange] = useState('');
  const [type, setType] = useState('html');
  const { addToast } = useToast();

  const changeType = (nextType) => {
    if (nextType === type) return;
    setType(nextType);
    setOutput('');
    setSizeChange('');
  };

  const changeInput = (event) => {
    setInput(event.target.value);
    setOutput('');
    setSizeChange('');
  };

  const handleMinify = () => {
    if (!input.trim()) { addToast('Please enter some code to minify', 'error'); return; }
    let result = input;
    if (type === 'html') result = minifyHtmlSafely(input);
    else if (type === 'css') result = minifyCss(input);
    else if (type === 'js') result = minifyJavaScript(input);
    else if (type === 'json') {
      try {
        JSON.parse(input);
      } catch {
        addToast('Invalid JSON. Check quotes and brackets, and remove comments or trailing commas.', 'error');
        return;
      }
      // Reusing the original tokens avoids rounding large numbers or reordering keys.
      result = input.replace(/("(?:[^"\\]|\\.)*")|[ \t\r\n]+/g, '$1');
    }
    setOutput(result);
    setSizeChange(describeSizeChange(input, result));
    addToast('Minified successfully!', 'success');
  };

  const handleCopy = async () => {
    if (!output) { addToast('Nothing to copy!', 'error'); return; }
    try { await navigator.clipboard.writeText(output); addToast('Copied to clipboard!', 'success'); }
    catch { addToast('Failed to copy', 'error'); }
  };
  const handleDownload = () => {
    if (downloadTextFile(output, `minified.${type === 'js' ? 'js' : type}`)) addToast('Minified output downloaded.', 'success');
    else addToast('There is no output to download.', 'warning');
  };
  const handleClear = () => { setInput(''); setOutput(''); setSizeChange(''); };

  return (
    <div className={styles.container}>
      <div className={styles.actions} style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
          {['html', 'css', 'js', 'json'].map(t => (
            <button key={t} onClick={() => changeType(t)} aria-pressed={type === t}
              aria-label={`${t.toUpperCase()} minification mode`}
              className={type === t ? styles.btnPrimary : styles.btnSecondary}>
              {t.toUpperCase()}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button onClick={handleClear} className={styles.btnOutline}>Clear</button>
          <button onClick={handleMinify} className={styles.btnPrimary}>Minify Code</button>
          <button onClick={handleCopy} className={styles.btnSecondary}>Copy Output</button>
          <button onClick={handleDownload} className={styles.btnSecondary} disabled={!output}>Download</button>
        </div>
      </div>
      <div className={styles.editorGrid}>
        <div className={styles.inputGroup}>
          <label className={styles.label} htmlFor="minifier-input">Original {type.toUpperCase()} Code</label>
          <textarea id="minifier-input" className={styles.textarea} value={input} onChange={changeInput} placeholder={`Paste your ${type.toUpperCase()} here...`} />
        </div>
        <div className={styles.inputGroup}>
          <label className={styles.label} htmlFor="minifier-output">Minified Result</label>
          <textarea id="minifier-output" className={styles.textarea} value={output} readOnly placeholder="Minified output will appear here..." />
          {/* Always in the page, so that screen readers announce the text when it appears. */}
          <p role="status">{sizeChange}</p>
        </div>
      </div>
    </div>
  );
}
