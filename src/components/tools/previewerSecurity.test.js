import { describe, expect, it } from "vitest";
import { buildPreviewDocument } from "./previewerSecurity";

const CSP_META = 'meta[http-equiv="Content-Security-Policy"]';

function parsePreview(source) {
  return new DOMParser().parseFromString(source, "text/html");
}

function expectPolicyInRealHead(source) {
  const preview = buildPreviewDocument(source, false, "token");
  const document = parsePreview(preview);
  expect(document.querySelectorAll(CSP_META)).toHaveLength(1);
  expect(document.head.querySelector(CSP_META)).not.toBeNull();
  return { preview, document };
}

describe("buildPreviewDocument", () => {
  it("inserts the policy into the real head instead of an earlier comment", () => {
    const source = '<!doctype html><!-- <head> --><html><head><title>Test</title></head><body><p>Hi</p></body></html>';
    const { preview, document } = expectPolicyInRealHead(source);
    expect(document.doctype?.name).toBe("html");
    expect(preview.startsWith("<!doctype html>")).toBe(true);
    expect(preview).toContain("<!-- <head> -->");
    expect(document.body.innerHTML).toBe("<p>Hi</p>");
  });

  it.each([
    ["script", '<script>const fake = "<head>"</script>'],
    ["style", "<style>/* <head> */</style>"],
    ["title", "<title><head></title>"],
    ["textarea", "<textarea><head></textarea>"],
  ])("ignores head-like text inside %s content", (_name, content) => {
    const source = `<!doctype html><html>${content}<p>Hi</p></html>`;
    const { document } = expectPolicyInRealHead(source);
    expect(document.body.textContent).toContain("Hi");
  });

  it("does not treat a head inside template content as the document head", () => {
    const source = "<!doctype html><html><body><template><head><title>inert</title></head></template><p>content</p></body></html>";
    const { document } = expectPolicyInRealHead(source);
    expect(document.body.textContent).toContain("content");
    expect(document.querySelector("template")?.content.querySelector(CSP_META)).toBeNull();
  });

  it("does not treat a head-like token inside SVG foreign content as the document head", () => {
    const source = "<!doctype html><html><body><svg><head></head><text>icon</text></svg><p>content</p></body></html>";
    const { document } = expectPolicyInRealHead(source);
    expect(document.body.textContent).toContain("content");
    expect(document.querySelector("svg")?.querySelector("head")?.querySelector(CSP_META)).toBeNull();
  });

  it("does not treat a nested head token in body content as the document head", () => {
    const source = "<!doctype html><html><body><div><head></head><p>content</p></div></body></html>";
    const { document } = expectPolicyInRealHead(source);
    expect(document.body.textContent).toContain("content");
  });

  it("adds the policy when the document has no explicit head", () => {
    const source = "<!doctype html><html><body><p>Hi</p></body></html>";
    const { document } = expectPolicyInRealHead(source);
    expect(document.body.textContent).toBe("Hi");
  });

  it("preserves a doctype-only document when adding a head", () => {
    const source = "<!doctype html><!-- preserved --><p>Hi</p>";
    const { preview, document } = expectPolicyInRealHead(source);
    expect(document.doctype?.name).toBe("html");
    expect(preview.startsWith("<!doctype html>")).toBe(true);
    expect(preview).toContain("<!-- preserved -->");
    expect(document.body.textContent).toBe("Hi");
  });

  it("adds the policy to malformed but recoverable markup", () => {
    const source = "<!doctype html><html><body><p>Hi";
    const { document } = expectPolicyInRealHead(source);
    expect(document.body.textContent).toContain("Hi");
  });
});

  it.each([
    ["an unterminated head tag", "<!doctype html><html><head"],
    ["an unterminated quoted head attribute", '<!doctype html><html><head data-note="unfinished'],
    ["an unterminated non-head tag before a head-like token", '<!doctype html><html><div data-note="unfinished <head><title>fake</title>'],
    ["a malformed raw-text closing tag", '<!doctype html><html><head><script>const value = 1;</script data-note="unfinished'],

  ])("inserts the policy into a valid document head after %s", (_name, source) => {
    const { preview, document } = expectPolicyInRealHead(source);
    expect(preview).toContain('<head><meta http-equiv="Content-Security-Policy"');
    expect(document.head.querySelector(CSP_META)).not.toBeNull();
    expect(document.querySelectorAll(CSP_META)).toHaveLength(1);
  });
