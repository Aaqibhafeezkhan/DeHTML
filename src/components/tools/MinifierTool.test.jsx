import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import MinifierTool from './MinifierTool'
import ToastContainer from '../ToastContainer'
import { ToastProvider } from '../../context/ToastContext'

const renderTool = () => render(<ToastProvider><MinifierTool /><ToastContainer /></ToastProvider>)

beforeEach(() => {
  Object.assign(navigator, { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } })
})

describe('MinifierTool', () => {
  it('handles empty input', () => {
    renderTool()
    fireEvent.click(screen.getByRole('button', { name: 'Minify Code' }))
    expect(screen.getByText('Please enter some code to minify')).toBeInTheDocument()
  })

  it.each([
    [
      'quoted content',
      `.notice::before { content: "Please   read\n  the instructions"; }`,
      `.notice::before{content:"Please   read\n  the instructions";}`,
    ],
    [
      'a quoted URL',
      "a { background: url('images/my  file  : name.svg'); color: red; }",
      "a{background:url('images/my  file  : name.svg');color:red;}",
    ],
    [
      'escaped quotes, escaped backslashes, and comment-like string contents',
      String.raw`a /* discard */ , b { content: 'it\'s   here\' /* keep */ \\' "say \"hello\"   now"; }`,
      String.raw`a,b{content:'it\'s   here\' /* keep */ \\' "say \"hello\"   now";}`,
    ],
  ])('preserves whitespace inside %s when minifying CSS', (_case, input, expected) => {
    renderTool()
    fireEvent.click(screen.getByRole('button', { name: 'CSS minification mode' }))
    fireEvent.change(screen.getByLabelText('Original CSS Code'), { target: { value: input } })
    fireEvent.click(screen.getByRole('button', { name: 'Minify Code' }))
    expect(screen.getByLabelText('Minified Result')).toHaveValue(expected)
  })

  it('minifies html', () => {
    renderTool()
    fireEvent.change(screen.getByPlaceholderText('Paste your HTML here...'), { target: { value: '<div>  <!-- x --> <span> hi </span> </div>' } })
    fireEvent.click(screen.getByRole('button', { name: 'Minify Code' }))
    expect(screen.getByPlaceholderText('Minified output will appear here...')).toHaveValue('<div><span> hi </span></div>')
  })

  it('preserves meaningful whitespace inside pre, code, and textarea elements', () => {
    renderTool()
    const input = '<div>  <pre>\n  <code><span>a</span>   <span>b</span></code>\n</pre>  <textarea>\n  hello\n</textarea>  <pre><span>unclosed</span>   <div>kept</div>  </div>'
    fireEvent.change(screen.getByPlaceholderText('Paste your HTML here...'), { target: { value: input } })
    fireEvent.click(screen.getByRole('button', { name: 'Minify Code' }))
    expect(screen.getByPlaceholderText('Minified output will appear here...')).toHaveValue(
      '<div><pre>\n  <code><span>a</span>   <span>b</span></code>\n</pre><textarea>\n  hello\n</textarea><pre><span>unclosed</span>   <div>kept</div>  </div>',
    )
  })

  it('preserves whitespace in a standalone code element', () => {
    renderTool()
    const input = '<code><span>a</span>   <span>b</span>   <div>c</div></code>'
    fireEvent.change(screen.getByPlaceholderText('Paste your HTML here...'), { target: { value: input } })
    fireEvent.click(screen.getByRole('button', { name: 'Minify Code' }))
    expect(screen.getByPlaceholderText('Minified output will appear here...')).toHaveValue(input)
  })

  it.each(['pre', 'code', 'textarea'])('preserves whitespace after a %s start tag with a trailing slash', (tag) => {
    renderTool()
    const input = `<${tag} /><span>a</span>   <div>b</div></${tag}>`
    fireEvent.change(screen.getByPlaceholderText('Paste your HTML here...'), { target: { value: input } })
    fireEvent.click(screen.getByRole('button', { name: 'Minify Code' }))
    expect(screen.getByPlaceholderText('Minified output will appear here...')).toHaveValue(input)
  })

  it('minifies css and js', () => {
    renderTool()
    fireEvent.click(screen.getByRole('button', { name: 'CSS minification mode' }))
    fireEvent.change(screen.getByPlaceholderText('Paste your CSS here...'), { target: { value: 'a { color: red; padding: 0 1px; }' } })
    fireEvent.click(screen.getByRole('button', { name: 'Minify Code' }))
    expect(screen.getByPlaceholderText('Minified output will appear here...')).toHaveValue('a{color:red;padding:0 1px;}')

    fireEvent.click(screen.getByRole('button', { name: 'JS minification mode' }))
    fireEvent.change(screen.getByPlaceholderText('Paste your JS here...'), { target: { value: 'const x = 1 + 2; // comment' } })
    fireEvent.click(screen.getByRole('button', { name: 'Minify Code' }))
    expect(screen.getByPlaceholderText('Minified output will appear here...')).toHaveValue('const x=1+2;')
  })

  it('copies and clears output', async () => {
    renderTool()
    fireEvent.change(screen.getByPlaceholderText('Paste your HTML here...'), { target: { value: '<p>Hello</p>' } })
    fireEvent.click(screen.getByRole('button', { name: 'Minify Code' }))
    fireEvent.click(screen.getByRole('button', { name: 'Copy Output' }))
    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledWith('<p>Hello</p>'))
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    expect(screen.getByPlaceholderText('Paste your HTML here...')).toHaveValue('')
    expect(screen.getByPlaceholderText('Minified output will appear here...')).toHaveValue('')
  })
})
