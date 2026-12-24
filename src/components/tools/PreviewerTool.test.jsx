import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import { ToastProvider } from '../../context/ToastContext'
import ToastContainer from '../ToastContainer'

const renderWithToast = child => render(<ToastProvider>{child}<ToastContainer /></ToastProvider>)
import PreviewerTool from './PreviewerTool'

describe('PreviewerTool', () => {
  it('renders an accessible empty preview by default', () => {
    renderWithToast(<PreviewerTool />)
    expect(screen.getByRole('textbox')).toHaveValue('')
    const inlineStatus = screen.getByText(/No preview input yet/, { selector: 'p' })
    expect(inlineStatus).toHaveAttribute('role', 'status')
    const preview = screen.getByTitle('Preview')
    expect(preview).toHaveAttribute('sandbox', '')
    expect(preview.getAttribute('sandbox')).not.toContain('allow-scripts')
    expect(preview.getAttribute('sandbox')).not.toContain('allow-same-origin')
    expect(screen.getByRole('checkbox', { name: /Enable script execution/ })).not.toBeChecked()
    expect(screen.getByText(/not an HTML sanitizer/)).toBeInTheDocument()
    expect(screen.getByText(/Preview isolation is not HTML sanitization/)).toBeInTheDocument()
  })

  it('enables scripts only on explicit action without losing editor content', () => {
    renderWithToast(<PreviewerTool />)
    const editor = screen.getByRole('textbox')
    const code = '<h1 id="t">Hi</h1><script>document.getElementById("t").textContent = "ran"</script>'
    fireEvent.change(editor, { target: { value: code } })
    expect(screen.getByTitle('Preview')).toHaveAttribute('sandbox', '')
    expect(screen.getByTitle('Preview')).toHaveAttribute('srcdoc', code)

    fireEvent.click(screen.getByRole('checkbox', { name: /Enable script execution/ }))
    expect(screen.getByRole('checkbox', { name: /Enable script execution/ })).toBeChecked()
    const enabledPreview = screen.getByTitle('Preview')
    expect(enabledPreview).toHaveAttribute('sandbox', 'allow-scripts')
    expect(enabledPreview.getAttribute('sandbox')).not.toContain('allow-same-origin')
    expect(enabledPreview).toHaveAttribute('srcdoc', code)
    expect(editor).toHaveValue(code)
    expect(screen.getByText(/not an HTML sanitizer/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('checkbox', { name: /Enable script execution/ }))
    expect(screen.getByRole('checkbox', { name: /Enable script execution/ })).not.toBeChecked()
    expect(screen.getByTitle('Preview')).toHaveAttribute('sandbox', '')
    expect(screen.getByTitle('Preview')).toHaveAttribute('srcdoc', code)
    expect(editor).toHaveValue(code)
  })

  it('applies accessible viewport presets without resetting preview content or script controls', () => {
    renderWithToast(<PreviewerTool />)
    const editor = screen.getByRole('textbox')
    const code = '<p>Responsive content</p><script>window.example = true</script>'
    fireEvent.change(editor, { target: { value: code } })
    const selector = screen.getByRole('combobox', { name: 'Preview width' })
    expect(selector).toHaveValue('1440')
    expect(screen.getByTitle('Preview')).toHaveStyle({ width: '1440px' })
    const scrollRegion = screen.getByRole('region', { name: 'Scrollable preview' })
    expect(scrollRegion).toHaveAttribute('tabindex', '0')
    expect(scrollRegion).toHaveAccessibleDescription(/Scroll horizontally/)

    for (const [name, width] of [['Mobile (375px)', '375'], ['Tablet (768px)', '768'], ['Desktop (1440px)', '1440']]) {
      fireEvent.change(selector, { target: { value: width } })
      expect(screen.getByRole('option', { name, selected: true })).toBeInTheDocument()
      expect(screen.getByTitle('Preview')).toHaveStyle({ width: `${width}px` })
      expect(screen.getByTitle('Preview')).toHaveAttribute('srcdoc', code)
      expect(screen.getByTitle('Preview')).toHaveAttribute('sandbox', '')
      expect(editor).toHaveValue(code)
    }
    fireEvent.click(screen.getByRole('checkbox', { name: /Enable script execution/ }))
    fireEvent.change(selector, { target: { value: '375' } })
    expect(screen.getByTitle('Preview')).toHaveAttribute('sandbox', 'allow-scripts')
    expect(screen.getByTitle('Preview')).toHaveAttribute('srcdoc', code)
    expect(screen.getByTitle('Preview')).toHaveAttribute('referrerpolicy', 'no-referrer')
    expect(screen.getByTitle('Preview')).toHaveStyle({ width: '375px' })
    expect(screen.getByRole('checkbox', { name: /Enable script execution/ })).toBeChecked()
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
})
