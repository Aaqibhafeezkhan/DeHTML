import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import FormatterTool from './FormatterTool';
import { ToastProvider } from '../../context/ToastContext';
import { downloadTextFile } from '../../utils/downloadText';

vi.mock('../../utils/downloadText', () => ({ downloadTextFile: vi.fn(() => true) }));

const setup = () => {
  render(<ToastProvider><FormatterTool /></ToastProvider>);
  fireEvent.click(screen.getByRole('radio', { name: 'JSON' }));
};
const format = source => {
  fireEvent.change(screen.getByLabelText('Input JSON:'), { target: { value: source } });
  fireEvent.click(screen.getByRole('button', { name: 'Format JSON' }));
};

describe('Formatter JSON mode', () => {
  it('formats nested JSON with the selected indentation and downloads JSON', () => {
    setup();
    fireEvent.click(screen.getByRole('radio', { name: 'Tabs' }));
    format('{"nested":["雪 🌍",9007199254740993]}');
    const output = screen.getByLabelText('Formatted JSON:');
    expect(output).toHaveValue('{\\n\\t"nested": [\\n\\t\\t"雪 🌍",\\n\\t\\t9007199254740993\\n\\t]\\n}');
    fireEvent.click(screen.getByRole('button', { name: 'Download' }));
    expect(downloadTextFile).toHaveBeenCalledWith(output.value, 'formatted.json');
  });

  it('shows accessible parse errors and clears stale output before recovery', () => {
    setup();
    format('{}');
    format('{"a":1,}');
    const input = screen.getByLabelText('Input JSON:');
    expect(screen.getByRole('alert')).toHaveTextContent(/Invalid JSON: .+/);
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription(/Invalid JSON/);
    expect(screen.getByLabelText('Formatted JSON:')).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Download' })).toBeDisabled();
    format('false');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(input).toHaveAttribute('aria-invalid', 'false');
    expect(screen.getByLabelText('Formatted JSON:')).toHaveValue('false');
  });

  it('clears results and errors on edits, mode changes and reset', () => {
    setup();
    format('{}');
    fireEvent.change(screen.getByLabelText('Input JSON:'), { target: { value: '[]' } });
    expect(screen.getByLabelText('Formatted JSON:')).toHaveValue('');
    format('[1,]');
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Input JSON:')).toHaveValue('');
    format('{}');
    fireEvent.click(screen.getByRole('radio', { name: 'CSS' }));
    expect(screen.getByLabelText('Formatted CSS:')).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Format CSS' })).toBeInTheDocument();
  });
});
