import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import App from './App'

describe('App', () => {
  it('renders the default strip tool and shared layout', () => {
    render(<App />)
    expect(screen.getByText('DeHTML Suite')).toBeInTheDocument()
    expect(screen.getByText('Advanced Web Developer Utilities')).toBeInTheDocument()
    expect(screen.getByText('Strip HTML Tags')).toBeInTheDocument()
    expect(screen.getByText('Legacy Version')).toBeInTheDocument()
  })

  it('clears shared strip input and output when changing tools', () => {
    render(<App />)
    const input = screen.getByLabelText('Input HTML:')
    fireEvent.change(input, { target: { value: '<p>temporary</p>' } })
    fireEvent.click(screen.getByRole('tab', { name: 'Encode / Decode' }))
    fireEvent.click(screen.getByRole('tab', { name: 'Strip Tags' }))
    expect(screen.getByLabelText('Input HTML:')).toHaveValue('')
  })

  it('switches through every tool tab', () => {
    render(<App />)

    fireEvent.click(screen.getByRole('tab', { name: 'Encode / Decode' }))
    expect(screen.getByText('Encode HTML Entities')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: 'Diff Viewer' }))
    expect(screen.getByText('Compare Texts')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: 'Formatter' }))
    expect(screen.getByText('Format HTML')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: 'Minifier' }))
    expect(screen.getByText('Minify Code')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: 'Previewer' }))
    expect(screen.getByTitle('Preview')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: 'Table to CSV' }))
    expect(screen.getByRole('button', { name: 'Convert to CSV' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: 'Strip Tags' }))
    expect(screen.getByText('Strip HTML Tags')).toBeInTheDocument()
  })
})
