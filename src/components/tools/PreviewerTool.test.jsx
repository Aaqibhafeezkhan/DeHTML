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
    expect(screen.getByRole('status')).toHaveTextContent(/No preview input yet/)
    expect(screen.getByTitle('Preview')).toHaveAttribute('sandbox', 'allow-scripts')
    expect(screen.getByText(/not an HTML sanitizer/)).toBeInTheDocument()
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
