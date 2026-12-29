import { render, screen, fireEvent, act } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import Header from './Header'
import Footer from './Footer'
import TabBar from './TabBar'
import StatsPanel from './StatsPanel'
import ToastContainer from './ToastContainer'
import { formatStatsSummary, getTextStatistics } from '../utils/textTools'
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

  it.each([
    ['', 0],
    ['é', 2],
    ['e\u0301', 3],
    ['漢', 3],
    ['😀', 4],
  ])('counts the encoded bytes of %j without normalization', (text, expected) => {
    expect(getTextStatistics(text).bytes).toBe(expected)
  })

  it.each([
    ['emoji and combining marks', '😀e\u0301', 2, 1, 1, 7],
    ['regional indicator flag', '🇨🇦', 1, 1, 1, 8],
    ['joined emoji', '👩‍💻', 1, 1, 1, 11],
    ['spaces only', '   ', 3, 0, 1, 3],
    ['LF only', '\n\n', 2, 0, 3, 2],
    ['CRLF only', '\r\n\r\n', 2, 0, 3, 4],
    ['bare CR only', '\r\r', 2, 0, 3, 2],
    ['Unicode line separator', 'A\u2028B', 3, 2, 2, 5],
    ['Unicode paragraph separator', 'A\u2029B', 3, 2, 2, 5],
    ['mixed separators with a trailing break', 'A\r\nB\rC\nD\u2028E\u2029F\u2028', 12, 6, 7, 19],
    ['ordinary multiline text', 'Hello world\nfrom DeHTML', 23, 4, 2, 23],
  ])('shows and copies matching statistics for %s', async (_, text, characters, words, lines, bytes) => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    try {
      render(<ToastProvider><StatsPanel text={text} /></ToastProvider>)
      for (const [label, value] of Object.entries({ Characters: characters, Words: words, Lines: lines, 'UTF-8 bytes': bytes })) {
        expect(screen.getByText(label).previousElementSibling.textContent).toBe(String(value))
      }
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copy statistics' })))
      expect(writeText).toHaveBeenCalledExactlyOnceWith(
        `Characters: ${characters}\nWords: ${words}\nLines: ${lines}\nUTF-8 bytes: ${bytes}`,
      )
    } finally {
      if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard)
      else delete navigator.clipboard
    }
  })

  it('has no statistics panel for empty text and formats zero counts', () => {
    render(<ToastProvider><StatsPanel text="" /></ToastProvider>)
    expect(screen.queryByRole('region', { name: 'HTML statistics' })).not.toBeInTheDocument()
    expect(formatStatsSummary('')).toBe('Characters: 0\nWords: 0\nLines: 0\nUTF-8 bytes: 0')
  })

  it('counts code points when Intl.Segmenter is unavailable', () => {
    vi.stubGlobal('Intl', {})
    try {
      const text = 'A😀e\u0301\n🇨🇦👩‍💻'
      expect(getTextStatistics(text)).toEqual({ characters: 10, words: 2, lines: 2, bytes: 28 })
      expect(formatStatsSummary(text)).toBe('Characters: 10\nWords: 2\nLines: 2\nUTF-8 bytes: 28')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('counts supplementary-plane emoji in StatsPanel and summary', () => {
    const { rerender } = render(<ToastProvider><StatsPanel text="abc" /></ToastProvider>)
    expect(screen.getByText('Characters').previousElementSibling.textContent).toBe('3')
    expect(formatStatsSummary('abc')).toBe('Characters: 3\nWords: 1\nLines: 1\nUTF-8 bytes: 3')

    rerender(<ToastProvider><StatsPanel text="A😀B" /></ToastProvider>)
    expect(screen.getByText('Characters').previousElementSibling.textContent).toBe('3')
    expect(formatStatsSummary('A😀B')).toBe('Characters: 3\nWords: 1\nLines: 1\nUTF-8 bytes: 6')

    rerender(<ToastProvider><StatsPanel text="😀🎉🚀" /></ToastProvider>)
    expect(screen.getByText('Characters').previousElementSibling.textContent).toBe('3')
    expect(formatStatsSummary('😀🎉🚀')).toBe('Characters: 3\nWords: 1\nLines: 1\nUTF-8 bytes: 12')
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
