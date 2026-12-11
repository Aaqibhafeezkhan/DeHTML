import React, { useState } from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ToastProvider } from '../../context/ToastContext';
import ToastContainer from '../ToastContainer';
import App from '../../App';
import EncoderTool from './EncoderTool';
import FormatterTool from './FormatterTool';
import StripperTool from './StripperTool';

const renderWithToast = child => render(<ToastProvider>{child}<ToastContainer /></ToastProvider>);

describe('additional issue acceptance coverage', () => {
  beforeEach(() => {
    Object.assign(navigator,{clipboard:{writeText:vi.fn().mockResolvedValue(undefined)}});
  });

  it('encodes ampersands, angle brackets and decodes named and numeric entities', async () => {
    renderWithToast(<EncoderTool />);
    fireEvent.change(screen.getByLabelText('Input Text:'),{target:{value:'A & B < C > "quoted" \'apostrophe\' &lt; café'}});
    fireEvent.click(screen.getByRole('button',{name:'Encode'}));
    await waitFor(()=>expect(screen.getByLabelText('Output Text:')).toHaveValue('A &amp; B &lt; C &gt; "quoted" \'apostrophe\' &amp;lt; café'));
    fireEvent.click(screen.getByRole('button',{name:'Decode HTML Entities'}));
    fireEvent.change(screen.getByLabelText('Input Text:'),{target:{value:'&amp; &lt; &gt; &quot; &#39; &#x1F600; &amp;lt;'}});
    fireEvent.click(screen.getByRole('button',{name:'Decode'}));
    await waitFor(()=>expect(screen.getByLabelText('Output Text:')).toHaveValue('& < > " \' 😀 &lt;'));
  });

  it('reports clipboard failure rather than claiming a successful copy', async () => {
    navigator.clipboard.writeText.mockRejectedValueOnce(new Error('clipboard unavailable'));
    renderWithToast(<EncoderTool />);
    fireEvent.change(screen.getByLabelText('Input Text:'),{target:{value:'copy me'}});
    fireEvent.click(screen.getByRole('button',{name:'Encode'}));
    await waitFor(()=>expect(screen.getByLabelText('Output Text:')).toHaveValue('copy me'));
    fireEvent.click(screen.getByRole('button',{name:'Copy'}));
    expect(await screen.findByText('Failed to copy text.')).toBeInTheDocument();
  });

  it('strips nested block markup into readable lines', async () => {
    function Harness() {
      const [input,setInput] = useState('<section><p>Hello <strong>there</strong></p><p>World</p></section>');
      const [output,setOutput] = useState('');
      return <><StripperTool input={input} setInput={setInput} output={output} setOutput={setOutput}/><output aria-label="stripped-result">{output}</output></>;
    }
    renderWithToast(<Harness />);
    fireEvent.click(screen.getByRole('button',{name:'Strip HTML Tags'}));
    await waitFor(()=>expect(screen.getByLabelText('stripped-result')).toHaveTextContent(/Hello there\s+World/));
  });

  it('keeps formatter output stable on repeat formatting and tolerates malformed markup', () => {
    renderWithToast(<FormatterTool />);
    const input = screen.getByLabelText('Input HTML:');
    const output = screen.getByLabelText('Formatted HTML:');
    fireEvent.change(input,{target:{value:'<section><p>Nested <strong>text</strong></p><img src="x"><div title="a">value</div></section>'}});
    fireEvent.click(screen.getByRole('button',{name:'Format HTML'}));
    const first = output.value;
    fireEvent.change(input,{target:{value:first}});
    fireEvent.click(screen.getByRole('button',{name:'Format HTML'}));
    expect(output.value).toBe(first);
    fireEvent.change(input,{target:{value:'<div><span></div></p><img src="unfinished'}});
    expect(()=>fireEvent.click(screen.getByRole('button',{name:'Format HTML'}))).not.toThrow();
    expect(output.value.length).toBeGreaterThan(0);
  });

  it('resets shared input when moving away from the Strip Tags tab', () => {
    render(<App />);
    fireEvent.change(screen.getByLabelText('Input HTML:'),{target:{value:'<p>temporary</p>'}});
    fireEvent.click(screen.getByRole('tab',{name:'Encode / Decode'}));
    fireEvent.click(screen.getByRole('tab',{name:'Strip Tags'}));
    expect(screen.getByLabelText('Input HTML:')).toHaveValue('');
  });
});
