export function downloadTextFile(content, filename, dependencies = {}) {
  if (typeof content !== 'string' || content.length === 0) return false;
  const documentRef = dependencies.documentRef || document;
  const urlApi = dependencies.urlApi || URL;
  const BlobClass = dependencies.BlobClass || Blob;
  const blob = new BlobClass([content], { type: 'text/plain;charset=utf-8' });
  const url = urlApi.createObjectURL(blob);
  try {
    const link = documentRef.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
  } finally {
    // Let the browser start consuming the URL before releasing it.
    setTimeout(() => urlApi.revokeObjectURL(url), 0);
  }
  return true;
}
