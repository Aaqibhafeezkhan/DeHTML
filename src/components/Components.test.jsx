import { render, screen, fireEvent, act } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import Header from './Header'
import Footer from './Footer'
import TabBar from './TabBar'
import StatsPanel from './StatsPanel'
import ToastContainer from './ToastContainer'
import { formatStatsSummary } from '../utils/textTools'
import { ToastProvider, useToast } from '../context/ToastContext'

const ToastHarness = () => {
  const { addToast } = useToast()
  return <button onClick={() => addToast('Hello', 'success')}>Add toast</button>
}

describe('shared components', () => {
  it('renders header and footer content', () => {
    render(<><Header /><Footer /></>)
    expect(screen.getByText('DeHTML Suite')).toBeInTheDocument()
    expect(screen.getByText('Advanced Web Developer Utilities')).toBeInTheDocument()
    expect(screen.getByText('Legacy Version').closest('a')).toHaveAttribute('href', './legacy/index.html')
    expect(screen.getByText('GitHub Repo')).toHaveAttribute('href', 'https://github.com/AaqibhafeezKhan/DeHTML')
  })

  it('renders tab bar and handles changes', () => {
    const onChange = vi.fn()
    render(<TabBar tabs={[{ id: 'a', label: 'Alpha' }, { id: 'b', label: 'Beta' }]} active="a" onChange={onChange} />)
    expect(screen.getByRole('tab', { name: 'Alpha' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: 'Beta' }))
    expect(onChange).toHaveBeenCalledWith('b')
  })

  it('renders stats and zero counts for whitespace', () => {
    const { rerender } = render(<ToastProvider><StatsPanel text={'Hello world\nfrom DeHTML'} /></ToastProvider>)
    expect(screen.getByText('23')).toBeInTheDocument()
    expect(screen.getByText('4')).toBeInTheDocument()
    expect(screen.getByText('2')).toBeInTheDocument()
    rerender(<ToastProvider><StatsPanel text="   " /></ToastProvider>)
    expect(screen.getByText('3')).toBeInTheDocument()
    expect(screen.getAllByText('0').length).toBe(2)
    rerender(<ToastProvider><StatsPanel text="" /></ToastProvider>)
    expect(screen.queryByText('Characters')).not.toBeInTheDocument()
  })

  it('counts Unicode code points for supplementary-plane emoji in StatsPanel and summary', () => {
    const { rerender } = render(<ToastProvider><StatsPanel text="abc" /></ToastProvider>)
    expect(screen.getByText('3')).toBeInTheDocument()
    expect(formatStatsSummary('abc')).toBe('Characters: 3\nWords: 1\nLines: 1')

    rerender(<ToastProvider><StatsPanel text="A😀B" /></ToastProvider>)
    expect(screen.getByText('3')).toBeInTheDocument()
    expect(formatStatsSummary('A😀B')).toBe('Characters: 3\nWords: 1\nLines: 1')

    rerender(<ToastProvider><StatsPanel text="😀🎉🚀" /></ToastProvider>)
    expect(screen.getByText('3')).toBeInTheDocument()
    expect(formatStatsSummary('😀🎉🚀')).toBe('Characters: 3\nWords: 1\nLines: 1')
  })

  it('exposes toasts in a polite live region and announces new ones', () => {
    vi.useFakeTimers()
    try {
      render(<ToastProvider><ToastHarness /><ToastContainer /></ToastProvider>)
      const region = screen.getByRole('status')
      expect(region).toHaveAttribute('aria-live', 'polite')
      fireEvent.click(screen.getByRole('button', { name: 'Add toast' }))
      expect(region).toHaveTextContent('Hello')
    } finally {
      vi.useRealTimers()
    }
  })

  it('adds and expires a toast', () => {
    vi.useFakeTimers()
    try {
      render(<ToastProvider><ToastHarness /><ToastContainer /></ToastProvider>)
      fireEvent.click(screen.getByRole('button', { name: 'Add toast' }))
      expect(screen.getByText('Hello')).toBeInTheDocument()
      act(() => vi.advanceTimersByTime(3000))
      expect(screen.queryByText('Hello')).not.toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })
})
