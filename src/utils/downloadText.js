export function downloadTextFile(content, filename, dependencies = {}) {
  if (typeof content !== 'string' || content.length === 0) return false;
  const documentRef = dependencies.documentRef || document;
  const urlApi = dependencies.urlApi || URL;
  const BlobClass = dependencies.BlobClass || Blob;
  let url;
  try {
    const blob = new BlobClass([content], { type: 'text/plain;charset=utf-8' });
    url = urlApi.createObjectURL(blob);
    const link = documentRef.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    return true;
  } catch {
    return false;
  } finally {
    // Let the browser start consuming the URL before releasing it.
    if (url !== undefined) setTimeout(() => urlApi.revokeObjectURL(url), 0);
  }
}
