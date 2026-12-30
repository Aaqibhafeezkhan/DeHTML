const REPORTER_HASH = "'sha256-zhGD47/cl8WFW39HlCa/thx4PDeHnh8OfjLkAZrrtqo='";

// The hash above covers this exact text. Console calls still reach the browser's own console first.
// At most 100 of them per document are reported, with 500 characters each.
const REPORTER_SCRIPT = `(() => { const token = document.querySelector('meta[name="dehtml-preview-id"]')?.content; const send = (type, details) => parent.postMessage({ __dehtmlPreview: true, token, type, ...details }, "*"); addEventListener("securitypolicyviolation", event => send("blocked-resource", { directive: String(event.violatedDirective || "").slice(0, 100), blockedURI: String(event.blockedURI || "").slice(0, 2048) })); addEventListener("error", event => send("runtime-error", { message: String(event.message || "Preview script error").slice(0, 500), line: Number.isFinite(event.lineno) ? event.lineno : null, column: Number.isFinite(event.colno) ? event.colno : null, filename: String(event.filename || "").slice(0, 2048) })); addEventListener("unhandledrejection", event => send("unhandled-rejection", { message: String(event.reason?.message || event.reason || "Unhandled promise rejection").slice(0, 500) })); let left = 100, busy = false; const format = value => { if (typeof value !== "object" || value === null || value instanceof Error) return String(value); let nodes = 0; try { return JSON.stringify(value, (key, item) => { if (++nodes > 100) throw 0; return typeof item === "string" ? item.slice(0, 500) : item; }) ?? "[object]"; } catch { return Object.prototype.toString.call(value); } }; for (const level of ["error", "warn"]) { const original = console[level]; console[level] = (...args) => { original.apply(console, args); if (busy || left < 1) return; busy = true; left -= 1; let message = "(unreadable message)"; try { message = args.slice(0, 20).map(value => format(value).slice(0, 500)).join(" ").slice(0, 500); } catch {} busy = false; send("console-" + level, { message }); }; } })();`;

function escapeAttribute(value) {
  return String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

const RAW_TEXT_ELEMENTS = new Set([
  "script", "style", "title", "textarea", "xmp", "iframe", "noembed", "noframes", "plaintext", "noscript",
]);

const HEAD_BEFORE_CONTENT_ELEMENTS = new Set([
  "html", "head", "base", "basefont", "bgsound", "link", "meta", "noframes", "noscript", "script", "style", "title",
]);

function hasTagNameDelimiter(character) {
  return character === undefined || character === ">" || character === "/" || /[\t\n\f\r ]/.test(character);
}

function findTagEnd(html, start) {
  let quote = null;
  for (let index = start; index < html.length; index += 1) {
    const character = html[index];
    if (quote) {
      if (character === quote) quote = null;
    } else if (character === '"' || character === "'") {
      quote = character;
    } else if (character === ">") {
      return index + 1;
    }
  }
  return -1;
}

function findRawTextEnd(html, start, tag) {
  if (tag === "plaintext") return html.length;
  const closeTag = new RegExp("</" + tag + "(?=[\t\n\f\r />])", "ig");
  closeTag.lastIndex = start;
  const match = closeTag.exec(html);
  if (!match) return html.length;
  const end = findTagEnd(html, match.index);
  return end === -1 ? html.length : end;
}

/**
 * Locate a document head without treating head-like tokens inside inert
 * template content, SVG foreign content, or the body as the real head.
 * If the source is malformed or ambiguous, callers insert a head before body
 * parsing begins instead of trusting a lexical match.
 */
function findDocumentParts(html) {
  const parts = { headEnd: -1, htmlEnd: -1, doctypeEnd: -1 };
  let templateDepth = 0;
  let svgDepth = 0;
  let bodySeen = false;
  let headSearchBlocked = false;

  for (let index = 0; index < html.length;) {
    const start = html.indexOf("<", index);
    if (start === -1) break;

    if (html.startsWith("<!--", start)) {
      const end = html.indexOf("-->", start + 4);
      index = end === -1 ? html.length : end + 3;
      continue;
    }

    if (html[start + 1] === "!") {
      const end = findTagEnd(html, start + 2);
      if (end === -1) break;
      if (parts.doctypeEnd === -1
        && html.slice(start, start + 9).toLowerCase() === "<!doctype"
        && hasTagNameDelimiter(html[start + 9])) {
        parts.doctypeEnd = end;
      }
      index = end;
      continue;
    }

    if (html[start + 1] === "?") {
      const end = findTagEnd(html, start + 2);
      if (end === -1) break;
      index = end;
      continue;
    }

    if (html[start + 1] === "/") {
      const closeMatch = /^\/\s*([a-z][^\t\n\f\r />]*)/i.exec(html.slice(start + 1));
      const closeName = closeMatch?.[1].toLowerCase();
      const end = findTagEnd(html, start + 2);
      if (end === -1) break;
      index = end;
      if (closeName === "template" && templateDepth > 0) templateDepth -= 1;
      if (closeName === "svg" && svgDepth > 0) svgDepth -= 1;
      continue;
    }

    const match = /^[a-z][^\t\n\f\r />]*/i.exec(html.slice(start + 1));
    if (!match) {
      index = start + 1;
      continue;
    }

    const name = match[0].toLowerCase();
    const end = findTagEnd(html, start + 1 + match[0].length);
    if (end === -1) break;

    if (name === "template") {
      headSearchBlocked = true;
      templateDepth += 1;
      index = end;
      continue;
    }

    if (name === "svg") {
      headSearchBlocked = true;
      svgDepth += 1;
      index = end;
      continue;
    }

    if (name === "body" && templateDepth === 0 && svgDepth === 0) {
      bodySeen = true;
      headSearchBlocked = true;
    }

    if (name === "head" && templateDepth === 0 && svgDepth === 0 && !bodySeen && !headSearchBlocked) {
      parts.headEnd = end;
      break;
    }

    if (name === "html" && parts.htmlEnd === -1 && templateDepth === 0 && svgDepth === 0 && !bodySeen && !headSearchBlocked) {
      parts.htmlEnd = end;
    }

    if (templateDepth === 0 && svgDepth === 0 && !bodySeen && !HEAD_BEFORE_CONTENT_ELEMENTS.has(name)) {
      headSearchBlocked = true;
    }

    index = RAW_TEXT_ELEMENTS.has(name) ? findRawTextEnd(html, end, name) : end;
  }

  return parts;
}

export function createPreviewToken() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "preview-" + Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export function buildPreviewDocument(source, scriptsEnabled, token) {
  // Browsers ignore 'unsafe-inline' next to a hash, so the hash is left out once user scripts may run.
  const scriptSources = scriptsEnabled ? "'unsafe-inline'" : REPORTER_HASH;
  const policy = [
    "default-src 'none'",
    "script-src " + scriptSources,
    "style-src 'unsafe-inline' data:",
    "img-src data: blob:",
    "font-src data: blob:",
    "media-src data: blob:",
    "connect-src 'none'",
    "frame-src 'none'",
    "child-src 'none'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join("; ");
  const head = '<meta http-equiv="Content-Security-Policy" content="' + escapeAttribute(policy) + '">'
    + '<meta name="dehtml-preview-id" content="' + escapeAttribute(token) + '">'
    + '<script>' + REPORTER_SCRIPT + '</script>';
  const html = String(source ?? "");
  const { headEnd, htmlEnd, doctypeEnd } = findDocumentParts(html);
  if (headEnd !== -1) {
    return html.slice(0, headEnd) + head + html.slice(headEnd);
  }
  if (htmlEnd !== -1) {
    return html.slice(0, htmlEnd) + "<head>" + head + "</head>" + html.slice(htmlEnd);
  }
  if (doctypeEnd !== -1) {
    return html.slice(0, doctypeEnd) + "<head>" + head + "</head>" + html.slice(doctypeEnd);
  }
  return "<!doctype html><html><head>" + head + "</head><body>" + html + "</body></html>";
}

export function summarizeBlockedResource(value) {
  const resource = String(value ?? "").trim().slice(0, 2048);
  if (!resource || resource === "inline" || resource === "eval" || resource === "data" || resource === "blob") {
    return resource || "unknown resource";
  }
  try {
    const parsed = new URL(resource);
    return parsed.hostname || parsed.protocol.replace(":", "") || "unknown resource";
  } catch {
    return resource.slice(0, 160);
  }
}

export function normalizePreviewMessage(data, expectedToken) {
  if (!data || typeof data !== "object" || data.__dehtmlPreview !== true || data.token !== expectedToken) {
    return null;
  }
  if (data.type === "blocked-resource") {
    const directive = typeof data.directive === "string" ? data.directive.slice(0, 100) : "resource policy";
    return {
      type: "blocked-resource",
      title: "Blocked resource",
      detail: summarizeBlockedResource(data.blockedURI),
      directive,
    };
  }
  if (data.type === "runtime-error" || data.type === "unhandled-rejection") {
    const message = typeof data.message === "string" ? data.message.slice(0, 500) : "Preview script error";
    const line = Number.isInteger(data.line) && data.line > 0 ? data.line : null;
    const column = Number.isInteger(data.column) && data.column > 0 ? data.column : null;
    return {
      type: data.type,
      title: data.type === "runtime-error" ? "Runtime error" : "Unhandled promise rejection",
      detail: message,
      location: line ? "Line " + line + (column ? ", column " + column : "") : "",
    };
  }
  if (data.type === "console-error" || data.type === "console-warn") {
    const message = typeof data.message === "string" ? data.message.slice(0, 500).replace(/\s+/g, " ").trim() : "";
    return {
      type: data.type,
      title: data.type === "console-error" ? "Console error" : "Console warning",
      detail: message || "(empty message)",
    };
  }
  return null;
}
