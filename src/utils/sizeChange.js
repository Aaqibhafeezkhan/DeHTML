const bytes = (count) => `${count.toLocaleString('en-US')} ${count === 1 ? 'byte' : 'bytes'}`;

/** Compares two strings by their UTF-8 size, for example "Original 120 bytes, minified 90 bytes. Saved 30 bytes (25.0%)." */
export function describeSizeChange(original, minified) {
  const before = new Blob([original]).size;
  const after = new Blob([minified]).size;
  const difference = Math.abs(before - after);
  const percent = before ? ` (${(difference / before * 100).toFixed(1)}%)` : '';
  let change = 'Same size.';
  if (after < before) change = `Saved ${bytes(difference)}${percent}.`;
  else if (after > before) change = `Larger by ${bytes(difference)}${percent}.`;
  return `Original ${bytes(before)}, minified ${bytes(after)}. ${change}`;
}
