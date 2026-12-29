import { describe, expect, it } from 'vitest'
import { buildPreviewDocument } from './previewerSecurity'

const CSP_META = 'meta[http-equiv="Content-Security-Policy"]'
const parsePreview = source => new DOMParser().parseFromString(source, 'text/html')

describe('buildPreviewDocument', () => {
  it('inserts the policy into the real head instead of an earlier comment', () => {
    const source = '<!doctype html><!-- <head> --><html><head><title>Test</title></head><body><p>Hi</p></body></html>'
    const preview = buildPreviewDocument(source, false, 'token')
    const document = parsePreview(preview)

    expect(document.doctype?.name).toBe('html')
    expect(preview.startsWith('<!doctype html>')).toBe(true)
    expect(preview).toContain('<!-- <head> -->')
    expect(document.querySelectorAll(CSP_META)).toHaveLength(1)
    expect(document.head.querySelector(CSP_META)).not.toBeNull()
    expect(document.body.innerHTML).toBe('<p>Hi</p>')
  })

  it.each([
    ['script', '<script>const fake = "<head>"</script>'],
    ['style', '<style>/* <head> */</style>'],
    ['title', '<title><head></title>'],
    ['textarea', '<textarea><head></textarea>'],
  ])('ignores head-like text inside %s content', (_, content) => {
    const source = `<!doctype html><html>${content}<p>Hi</p></html>`
    const preview = buildPreviewDocument(source, false, 'token')
    const document = parsePreview(preview)

    expect(document.querySelectorAll(CSP_META)).toHaveLength(1)
    expect(document.head.querySelector(CSP_META)).not.toBeNull()
    expect(document.body.textContent).toContain('Hi')
  })

  it('adds exactly one policy to a document without a head', () => {
    const source = '<!doctype html><html><body><p>Hi</p></body></html>'
    const preview = buildPreviewDocument(source, false, 'token')
    const document = parsePreview(preview)

    expect(document.doctype?.name).toBe('html')
    expect(preview.startsWith('<!doctype html>')).toBe(true)
    expect(document.querySelectorAll(CSP_META)).toHaveLength(1)
    expect(document.head.querySelector(CSP_META)).not.toBeNull()
  })

  it('preserves a doctype-only document when adding a head', () => {
    const source = '<!doctype html><!-- <head> --><p>Hi</p>'
    const preview = buildPreviewDocument(source, false, 'token')
    const document = parsePreview(preview)

    expect(document.doctype?.name).toBe('html')
    expect(preview.startsWith('<!doctype html>')).toBe(true)
    expect(preview).toContain('<!-- <head> -->')
    expect(document.querySelectorAll(CSP_META)).toHaveLength(1)
    expect(document.head.querySelector(CSP_META)).not.toBeNull()
    expect(document.body.textContent).toBe('Hi')
  })

  it('still adds one policy to malformed but recoverable markup', () => {
    const source = '<!doctype html><html><body><p>Hi'
    const preview = buildPreviewDocument(source, false, 'token')
    const document = parsePreview(preview)

    expect(document.querySelectorAll(CSP_META)).toHaveLength(1)
    expect(document.head.querySelector(CSP_META)).not.toBeNull()
    expect(document.body.textContent).toContain('Hi')
  })
})
