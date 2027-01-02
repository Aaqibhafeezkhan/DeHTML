import { act, render, screen, fireEvent } from '@testing-library/react'
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { ToastProvider } from '../../context/ToastContext'
import ToastContainer from '../ToastContainer'

const renderWithToast = child => render(<ToastProvider>{child}<ToastContainer /></ToastProvider>)
import PreviewerTool from './PreviewerTool'
import { buildPreviewDocument, normalizePreviewMessage } from './previewerSecurity'

const DELAY = 300
const advance = ms => act(() => vi.advanceTimersByTime(ms))

describe('PreviewerTool', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('renders an accessible empty preview by default', () => {
    renderWithToast(<PreviewerTool />)
    expect(screen.getByRole('textbox')).toHaveValue('')
    const inlineStatus = screen.getByText(/No preview input yet/, { selector: 'p' })
    expect(inlineStatus).toHaveAttribute('role', 'status')
    const preview = screen.getByTitle('Preview')
    expect(preview).toHaveAttribute('sandbox', 'allow-scripts')
    expect(preview.getAttribute('sandbox')).not.toContain('allow-same-origin')
    const initialPolicy = preview.getAttribute('srcdoc').match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1]
    const initialScriptPolicy = initialPolicy.split(';').find(rule => rule.trim().startsWith('script-src'))
    expect(initialScriptPolicy).toContain("sha256-zhGD47/cl8WFW39HlCa/thx4PDeHnh8OfjLkAZrrtqo=")
    expect(initialScriptPolicy).not.toContain("'unsafe-inline'")
    expect(preview.getAttribute('sandbox')).not.toContain('allow-same-origin')
    expect(screen.getByRole('checkbox', { name: /Enable script execution/ })).not.toBeChecked()
    expect(screen.getByText(/Preview isolation is not HTML sanitization/)).toBeInTheDocument()
  })

  it('enables scripts only on explicit action without losing editor content', () => {
    renderWithToast(<PreviewerTool />)
    const editor = screen.getByRole('textbox')
    const code = '<h1 id="t">Hi</h1><script>document.getElementById("t").textContent = "ran"</script>'
    fireEvent.change(editor, { target: { value: code } })
    advance(DELAY)
    expect(screen.getByTitle('Preview')).toHaveAttribute('sandbox', 'allow-scripts')
    expect(screen.getByTitle('Preview').getAttribute('srcdoc')).toContain(code)

    fireEvent.click(screen.getByRole('checkbox', { name: /Enable script execution/ }))
    expect(screen.getByRole('checkbox', { name: /Enable script execution/ })).toBeChecked()
    const enabledPreview = screen.getByTitle('Preview')
    expect(enabledPreview).toHaveAttribute('sandbox', 'allow-scripts')
    expect(enabledPreview.getAttribute('srcdoc')).toContain("'unsafe-inline'")
    expect(enabledPreview.getAttribute('sandbox')).not.toContain('allow-same-origin')
    expect(enabledPreview.getAttribute('srcdoc')).toContain(code)
    expect(editor).toHaveValue(code)
    expect(screen.getByText(/Preview isolation is not HTML sanitization/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('checkbox', { name: /Enable script execution/ }))
    expect(screen.getByRole('checkbox', { name: /Enable script execution/ })).not.toBeChecked()
    expect(screen.getByTitle('Preview')).toHaveAttribute('sandbox', 'allow-scripts')
    expect(screen.getByTitle('Preview').getAttribute('srcdoc')).toContain(code)
    expect(editor).toHaveValue(code)
  })

  it('updates, clears and restores the demo', () => {
    renderWithToast(<PreviewerTool />)
    const editor = screen.getByRole('textbox')
    fireEvent.change(editor, { target: { value: '<p>Custom</p>' } })
    expect(editor).toHaveValue('<p>Custom</p>')
    fireEvent.click(screen.getByRole('button', { name: 'Clear Editor' }))
    expect(editor).toHaveValue('')
    fireEvent.click(screen.getByRole('button', { name: 'Load Demo' }))
    expect(editor).toHaveValue('<h1>Hello Previewer!</h1>\n<style>\n  h1 { color: #ec4899; }\n</style>')
  })

  describe('render scheduling', () => {
    const EMPTY = /Enter HTML to see a preview/
    const type = value => fireEvent.change(screen.getByRole('textbox'), { target: { value } })
    const srcDoc = () => screen.getByTitle('Preview').getAttribute('srcdoc')
    const autoToggle = () => screen.getByRole('checkbox', { name: 'Update preview automatically' })

    it('renders only the last value of a burst of edits', () => {
      renderWithToast(<PreviewerTool />)
      expect(autoToggle()).toBeChecked()
      expect(screen.queryByRole('button', { name: 'Render Preview' })).not.toBeInTheDocument()
      for (const value of ['<p>1', '<p>12', '<p>123']) {
        type(value)
        advance(DELAY - 1)
        expect(srcDoc()).toMatch(EMPTY)
      }
      advance(1)
      expect(srcDoc()).toContain('<p>123')
    })

    it('renders the latest input on request while automatic updates are paused', () => {
      renderWithToast(<PreviewerTool />)
      type('<p>First</p>')
      advance(DELAY)
      fireEvent.click(autoToggle())
      expect(screen.getByText(/The preview matches the editor/)).toBeInTheDocument()

      const latest = '<p>Second</p>\n  <!-- kept as typed -->\n'
      type(latest)
      advance(DELAY * 10)
      expect(srcDoc()).toContain('<p>First</p>')
      expect(screen.getByRole('textbox')).toHaveValue(latest)
      expect(screen.getByText(/changes that are not in the preview yet/)).toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: 'Render Preview' }))
      expect(srcDoc()).toContain(latest)
      expect(screen.getByRole('textbox')).toHaveValue(latest)
      expect(screen.getByText(/The preview matches the editor/)).toBeInTheDocument()
    })

    it('cancels a pending update when paused and catches up when resumed', () => {
      renderWithToast(<PreviewerTool />)
      type('<p>Pending</p>')
      advance(DELAY - 1)
      fireEvent.click(autoToggle())
      advance(DELAY * 10)
      expect(srcDoc()).toMatch(EMPTY)
      expect(screen.getByRole('textbox')).toHaveValue('<p>Pending</p>')

      fireEvent.click(autoToggle())
      expect(srcDoc()).toMatch(EMPTY)
      advance(DELAY)
      expect(srcDoc()).toContain('<p>Pending</p>')
      expect(screen.getByRole('textbox')).toHaveValue('<p>Pending</p>')
    })

    it('does not apply paused edits when script execution is toggled', () => {
      renderWithToast(<PreviewerTool />)
      type('<p>Shown</p>')
      advance(DELAY)
      fireEvent.click(autoToggle())
      type('<p>Not rendered</p>')
      fireEvent.click(screen.getByRole('checkbox', { name: 'Enable script execution' }))
      expect(screen.getByTitle('Preview')).toHaveAttribute('sandbox', 'allow-scripts')
      expect(srcDoc()).toContain('<p>Shown</p>')
    })

    it('clears the pending update on unmount', () => {
      const { unmount } = render(<ToastProvider><PreviewerTool /></ToastProvider>)
      type('<p>Pending</p>')
      expect(vi.getTimerCount()).toBe(1)
      unmount()
      expect(vi.getTimerCount()).toBe(0)
    })
  })

  it('reports blocked resources and runtime errors only from the active preview', async () => {
    renderWithToast(<PreviewerTool />)
    const editor = screen.getByRole('textbox')
    fireEvent.change(editor, { target: { value: '<img src="https://tracker.example/pixel"><script>throw new Error("preview failed")</script>' } })
    advance(DELAY)
    const frame = screen.getByTitle('Preview')
    const source = frame.contentWindow
    await act(async () => {
      window.dispatchEvent(new MessageEvent('message', {
        source,
        data: {
          __dehtmlPreview: true,
          token: frame.getAttribute('srcdoc').match(/name="dehtml-preview-id" content="([^"]+)"/)[1],
          type: 'blocked-resource',
          directive: 'img-src',
          blockedURI: 'https://tracker.example/pixel',
        },
      }))
    })
    expect(screen.getByRole('heading', { name: /Preview diagnostics/ })).toBeInTheDocument()
    expect(screen.getByText('tracker.example')).toBeInTheDocument()
    expect(screen.getByText('img-src')).toBeInTheDocument()

    await act(async () => {
      window.dispatchEvent(new MessageEvent('message', {
        source,
        data: {
          __dehtmlPreview: true,
          token: frame.getAttribute('srcdoc').match(/name="dehtml-preview-id" content="([^"]+)"/)[1],
          type: 'runtime-error',
          message: 'preview failed',
          line: 2,
          column: 4,
          filename: 'https://tracker.example/app.js',
        },
      }))
    })
    expect(screen.getByText('preview failed')).toBeInTheDocument()
    expect(screen.getByText('Line 2, column 4')).toBeInTheDocument()

    await act(async () => {
      window.dispatchEvent(new MessageEvent('message', {
        source,
        data: { __dehtmlPreview: true, token: 'stale-token', type: 'runtime-error', message: 'stale' },
      }))
    })
    expect(screen.queryByText('stale')).not.toBeInTheDocument()
  })

  describe('console diagnostics', () => {
    const reporter = buildPreviewDocument('', true, 'token').match(/<script>([\s\S]*?)<\/script>/)[1]
    // Runs the reporter script with stand-ins for the globals of the preview frame.
    function runReporter() {
      const console = { error: vi.fn(), warn: vi.fn(), log: vi.fn() }
      const original = { ...console }
      const postMessage = vi.fn()
      new Function('document', 'parent', 'addEventListener', 'console', reporter)(
        { querySelector: () => ({ content: 'token' }) }, { postMessage }, () => {}, console,
      )
      const reports = () => postMessage.mock.calls.map(([data]) => normalizePreviewMessage(data, 'token'))
      return { console, original, postMessage, reports }
    }

    it('allows the reporter script by its hash', async () => {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(reporter))
      const hash = btoa(String.fromCharCode(...new Uint8Array(digest)))
      expect(buildPreviewDocument('', false, 'token')).toContain("script-src 'sha256-" + hash + "'")
    })

    it('does not list a hash next to unsafe-inline, because browsers would then block user scripts', () => {
      const policy = buildPreviewDocument('', true, 'token').match(/script-src ([^;]*)/)[1]
      expect(policy).toBe("'unsafe-inline'")
    })

    it('reports errors and warnings after the original console call', () => {
      const { console, original, reports } = runReporter()
      const details = { id: 7 }
      console.error('Load failed', details)
      console.warn('Deprecated')
      console.log('Not reported')
      expect(original.error).toHaveBeenCalledExactlyOnceWith('Load failed', details)
      expect(original.warn).toHaveBeenCalledExactlyOnceWith('Deprecated')
      expect(reports()).toEqual([
        { type: 'console-error', title: 'Console error', detail: 'Load failed {"id":7}' },
        { type: 'console-warn', title: 'Console warning', detail: 'Deprecated' },
      ])
    })

    it('reads any kind of argument without breaking the page', () => {
      const { console, reports } = runReporter()
      const circular = {}
      circular.self = circular
      const hostile = { toJSON() { console.error('inside'); throw new Error('no') } }
      console.error(null, undefined, 1, true, Symbol('s'), new TypeError('bad'), [1, 'a'], () => {})
      console.error(circular, hostile, Object.create(null))
      console.error()
      console.error('one\n  two')
      expect(reports().map(report => report.detail)).toEqual([
        'null undefined 1 true Symbol(s) TypeError: bad [1,"a"] () => {}',
        '[object Object] [object Object] {}',
        '(empty message)',
        'one two',
      ])
    })

    it('limits the length and the number of reports', () => {
      const { console, original, postMessage, reports } = runReporter()
      console.error('x'.repeat(10_000), 'y')
      console.error(Array.from({ length: 10_000 }, (_, index) => index))
      expect(postMessage.mock.calls[0][0].message).toHaveLength(500)
      expect(reports()[1].detail).toBe('[object Array]')
      for (let index = 0; index < 200; index += 1) console.warn(index)
      expect(postMessage).toHaveBeenCalledTimes(100)
      expect(original.warn).toHaveBeenCalledTimes(200)
      expect(normalizePreviewMessage({ __dehtmlPreview: true, token: 'token', type: 'console-warn', message: 'z'.repeat(9999) }, 'token').detail).toHaveLength(500)
    })

    it('ignores console messages with a stale token, another source or no text', () => {
      renderWithToast(<PreviewerTool />)
      fireEvent.change(screen.getByRole('textbox'), { target: { value: '<p>Test</p>' } })
      advance(DELAY)
      const frame = screen.getByTitle('Preview')
      const token = frame.getAttribute('srcdoc').match(/name="dehtml-preview-id" content="([^"]+)"/)[1]
      const post = (source, data) => act(() => {
        window.dispatchEvent(new MessageEvent('message', { source, data: { __dehtmlPreview: true, token, type: 'console-error', ...data } }))
      })
      post(frame.contentWindow, { token: 'stale', message: 'stale' })
      post(window, { message: 'other source' })
      expect(screen.queryByRole('heading', { name: /Preview diagnostics/ })).not.toBeInTheDocument()
      post(frame.contentWindow, { message: 'shown' })
      post(frame.contentWindow, { message: { not: 'text' } })
      expect(screen.getAllByText('Console error')).toHaveLength(2)
      expect(screen.getByText('shown')).toBeInTheDocument()
      expect(screen.getByText('(empty message)')).toBeInTheDocument()
    })
  })

  it('copies bounded diagnostics from an explicit user action and can clear the list', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    renderWithToast(<PreviewerTool />)
    const editor = screen.getByRole('textbox')
    fireEvent.change(editor, { target: { value: '<img src="https://blocked.example/image.png">' } })
    advance(DELAY)
    const frame = screen.getByTitle('Preview')
    const token = frame.getAttribute('srcdoc').match(/name="dehtml-preview-id" content="([^"]+)"/)[1]
    await act(async () => {
      window.dispatchEvent(new MessageEvent('message', {
        source: frame.contentWindow,
        data: { __dehtmlPreview: true, token, type: 'blocked-resource', directive: 'img-src', blockedURI: 'https://blocked.example/image.png' },
      }))
    })
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copy diagnostics' })))
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('blocked.example'))
    expect(screen.getByText('Diagnostics copied.')).toHaveAttribute('role', 'status')
    fireEvent.click(screen.getByRole('button', { name: 'Clear diagnostics' }))
    expect(screen.queryByRole('heading', { name: /Preview diagnostics/ })).not.toBeInTheDocument()
    expect(screen.getByText('Diagnostics cleared.')).toHaveAttribute('role', 'status')
  })

  describe('diagnostic announcements', () => {
    const ANNOUNCEMENT_DELAY = 500
    const announced = () => screen.queryByText(/new preview diagnostic/i, { selector: '[role="status"]' })?.textContent ?? ''
    const report = (message, type = 'runtime-error') => {
      const frame = screen.getByTitle('Preview')
      const token = frame.getAttribute('srcdoc').match(/name="dehtml-preview-id" content="([^"]+)"/)[1]
      act(() => {
        window.dispatchEvent(new MessageEvent('message', {
          source: frame.contentWindow,
          data: { __dehtmlPreview: true, token, type, message },
        }))
      })
    }
    beforeEach(() => {
      renderWithToast(<PreviewerTool />)
      fireEvent.change(screen.getByRole('textbox'), { target: { value: '<p>Test</p>' } })
      advance(DELAY)
    })

    it('announces what is new, not the whole list', () => {
      expect(announced()).toBe('')
      report('first')
      expect(announced()).toBe('')
      advance(ANNOUNCEMENT_DELAY)
      expect(announced()).toBe('New preview diagnostic: Runtime error.')

      report('second', 'unhandled-rejection')
      expect(announced()).toBe('')
      report('third')
      advance(ANNOUNCEMENT_DELAY)
      expect(announced()).toBe('2 new preview diagnostics.')
      expect(screen.getByRole('heading', { name: 'Preview diagnostics (3)' })).toBeInTheDocument()
      expect(screen.getByRole('list').closest('[aria-live]')).toBeNull()
    })

    it('keeps announcing when the list has reached its limit', () => {
      for (let index = 0; index < 60; index += 1) report('error ' + index)
      advance(ANNOUNCEMENT_DELAY)
      expect(announced()).toBe('60 new preview diagnostics.')
      expect(screen.getAllByRole('listitem')).toHaveLength(50)
      report('one more')
      advance(ANNOUNCEMENT_DELAY)
      expect(announced()).toBe('New preview diagnostic: Runtime error.')
    })

    it.each([
      ['Clear diagnostics', () => fireEvent.click(screen.getByRole('button', { name: 'Clear diagnostics' }))],
      ['an edit', () => fireEvent.change(screen.getByRole('textbox'), { target: { value: '<p>Other</p>' } })],
      ['Clear Editor', () => fireEvent.click(screen.getByRole('button', { name: 'Clear Editor' }))],
      ['the script setting', () => fireEvent.click(screen.getByRole('checkbox', { name: 'Enable script execution' }))],
    ])('drops old and waiting announcements after %s', (_name, clear) => {
      report('announced')
      advance(ANNOUNCEMENT_DELAY)
      report('waiting')
      clear()
      expect(announced()).toBe('')
      advance(ANNOUNCEMENT_DELAY * 2)
      expect(announced()).toBe('')
      report('fresh')
      advance(ANNOUNCEMENT_DELAY)
      expect(announced()).toBe('New preview diagnostic: Runtime error.')
    })
  })

  it('applies accessible viewport presets without resetting preview content or script controls', () => {
    renderWithToast(<PreviewerTool />);
    const editor = screen.getByRole('textbox');
    const code = '<p>Responsive content</p><script>window.example = true</script>';
    fireEvent.change(editor, { target: { value: code } });
    advance(DELAY);
    const selector = screen.getByRole('combobox', { name: 'Preview width' });
    expect(selector).toHaveValue('1440');
    expect(screen.getByTitle('Preview')).toHaveStyle({ width: '1440px' });
    const scrollRegion = screen.getByRole('region', { name: 'Scrollable preview' });
    expect(scrollRegion).toHaveAttribute('tabindex', '0');
    expect(scrollRegion).toHaveAccessibleDescription(/Scroll horizontally/);

    for (const [name, width] of [['Mobile (375px)', '375'], ['Tablet (768px)', '768'], ['Desktop (1440px)', '1440']]) {
      fireEvent.change(selector, { target: { value: width } });
      expect(screen.getByRole('option', { name, selected: true })).toBeInTheDocument();
      expect(screen.getByTitle('Preview')).toHaveStyle({ width: width + 'px' });
      expect(screen.getByTitle('Preview').getAttribute('srcdoc')).toContain(code);
      expect(screen.getByTitle('Preview')).toHaveAttribute('sandbox', 'allow-scripts');
      expect(editor).toHaveValue(code);
    }
    fireEvent.click(screen.getByRole('checkbox', { name: /Enable script execution/ }));
    fireEvent.change(selector, { target: { value: '375' } });
    expect(screen.getByTitle('Preview')).toHaveAttribute('sandbox', 'allow-scripts');
    expect(screen.getByTitle('Preview').getAttribute('srcdoc')).toContain(code);
    expect(screen.getByTitle('Preview')).toHaveAttribute('referrerpolicy', 'no-referrer');
    expect(screen.getByTitle('Preview')).toHaveStyle({ width: '375px' });
    expect(screen.getByRole('checkbox', { name: /Enable script execution/ })).toBeChecked();
  });


  it('applies custom widths to the frame and preserves height across presets', () => {
    renderWithToast(<PreviewerTool />)
    const selector = screen.getByRole('combobox', { name: 'Preview width' })
    const frame = screen.getByTitle('Preview')
    fireEvent.change(screen.getByLabelText('Preview height (px)'), { target: { value: '520' } })
    fireEvent.change(selector, { target: { value: 'custom' } })
    const width = screen.getByLabelText('Custom width (px)')
    fireEvent.change(width, { target: { value: '913' } })
    expect(frame).toHaveStyle({ width: '913px', height: '520px' })
    expect(frame).toHaveAttribute('sandbox', 'allow-scripts')
    fireEvent.change(selector, { target: { value: '375' } })
    expect(frame).toHaveStyle({ width: '375px', height: '520px' })
    expect(width).not.toBeInTheDocument()
    fireEvent.change(selector, { target: { value: 'custom' } })
    expect(frame).toHaveStyle({ width: '913px' })
  })

  it('describes invalid custom widths and keeps the last valid viewport', () => {
    renderWithToast(<PreviewerTool />)
    fireEvent.change(screen.getByLabelText('Preview width'), { target: { value: 'custom' } })
    const width = screen.getByLabelText('Custom width (px)')
    fireEvent.change(width, { target: { value: '640' } })
    for (const value of ['', '0', '-3', '315.5', '999999']) {
      fireEvent.change(width, { target: { value } })
      expect(width).toHaveAttribute('aria-invalid', 'true')
      expect(width).toHaveAccessibleDescription(/whole number/i)
      expect(screen.getByTitle('Preview')).toHaveStyle({ width: '640px' })
    }
    fireEvent.change(width, { target: { value: '320' } })
    expect(width).not.toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByTitle('Preview')).toHaveStyle({ width: '320px' })
  })

  describe('preview height', () => {
    const input = () => screen.getByRole('spinbutton', { name: 'Preview height (px)' })
    const frame = () => screen.getByTitle('Preview')

    it('starts at the default height', () => {
      renderWithToast(<PreviewerTool />)
      expect(input()).toHaveValue(300)
      expect(frame()).toHaveStyle({ height: '300px' })
    })

    it.each([['50', 150], ['5000', 1200]])('limits %s to %i on blur', (typed, expected) => {
      renderWithToast(<PreviewerTool />)
      fireEvent.change(input(), { target: { value: typed } })
      fireEvent.blur(input())
      expect(input()).toHaveValue(expected)
      expect(frame()).toHaveStyle({ height: expected + 'px' })
    })

    it('applies a changed value and Enter without changing the source', () => {
      renderWithToast(<PreviewerTool />)
      const source = frame().getAttribute('srcdoc')
      fireEvent.change(input(), { target: { value: '500' } })
      fireEvent.keyDown(input(), { key: 'Enter' })
      expect(frame()).toHaveStyle({ height: '500px' })
      expect(frame().getAttribute('srcdoc')).toBe(source)
    })
  })

  describe('local HTML import', () => {
    it('imports a local HTML file into the editor without enabling scripts', async () => {
      renderWithToast(<PreviewerTool />)
      const file = new File(['<h1>Imported locally</h1>'], 'page.html', { type: 'text/html' })
      Object.defineProperty(file, 'text', { value: vi.fn().mockResolvedValue('<h1>Imported locally</h1>') })
      await act(async () => {
        fireEvent.change(screen.getByLabelText('Import HTML file'), { target: { files: [file] } })
      })
      expect(file.text).toHaveBeenCalledOnce()
      expect(screen.getByRole('textbox')).toHaveValue('<h1>Imported locally</h1>')
      expect(screen.getByRole('checkbox', { name: /Enable script execution/ })).not.toBeChecked()
      advance(DELAY)
      expect(screen.getByTitle('Preview').getAttribute('srcdoc')).toContain('<h1>Imported locally</h1>')
    })

    it('treats an empty file selection as cancellation', () => {
      renderWithToast(<PreviewerTool />)
      const editor = screen.getByRole('textbox')
      fireEvent.change(editor, { target: { value: '<p>Keep this</p>' } })
      fireEvent.change(screen.getByLabelText('Import HTML file'), { target: { files: [] } })
      expect(editor).toHaveValue('<p>Keep this</p>')
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('rejects oversized files before reading and keeps the current editor content', () => {
      renderWithToast(<PreviewerTool />)
      const editor = screen.getByRole('textbox')
      fireEvent.change(editor, { target: { value: '<p>Keep this</p>' } })
      const file = new File(['x'.repeat(500001)], 'large.html', { type: 'text/html' })
      Object.defineProperty(file, 'text', { value: vi.fn() })
      fireEvent.change(screen.getByLabelText('Import HTML file'), { target: { files: [file] } })
      expect(file.text).not.toHaveBeenCalled()
      expect(editor).toHaveValue('<p>Keep this</p>')
      expect(screen.getByText('HTML file is too large to preview (maximum 500,000 bytes).')).toBeInTheDocument()
    })

    it('reports read failures without replacing the current editor content', async () => {
      renderWithToast(<PreviewerTool />)
      const editor = screen.getByRole('textbox')
      fireEvent.change(editor, { target: { value: '<p>Keep this</p>' } })
      const file = new File([''], 'unreadable.htm', { type: 'text/html' })
      Object.defineProperty(file, 'text', { value: vi.fn().mockRejectedValue(new Error('read failed')) })
      await act(async () => {
        fireEvent.change(screen.getByLabelText('Import HTML file'), { target: { files: [file] } })
      })
      expect(editor).toHaveValue('<p>Keep this</p>')
      expect(screen.getByText('Failed to read the HTML file.')).toBeInTheDocument()
    })

    it('does not overwrite a newer edit when a file read finishes later', async () => {
      renderWithToast(<PreviewerTool />)
      let finish
      const file = new File([''], 'slow.html', { type: 'text/html' })
      Object.defineProperty(file, 'text', {
        value: () => new Promise(resolve => { finish = resolve }),
      })
      fireEvent.change(screen.getByLabelText('Import HTML file'), { target: { files: [file] } })
      fireEvent.change(screen.getByRole('textbox'), { target: { value: '<p>Newer edit</p>' } })
      await act(async () => { finish('<p>Late import</p>') })
      expect(screen.getByRole('textbox')).toHaveValue('<p>Newer edit</p>')
    })
  })

})
