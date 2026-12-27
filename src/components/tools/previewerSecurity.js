const REPORTER_HASH = "'sha256-zhGD47/cl8WFW39HlCa/thx4PDeHnh8OfjLkAZrrtqo='";

// The hash above covers this exact text. Console calls still reach the browser's own console first.
// At most 100 of them per document are reported, with 500 characters each.
const REPORTER_SCRIPT = `(() => { const token = document.querySelector('meta[name="dehtml-preview-id"]')?.content; const send = (type, details) => parent.postMessage({ __dehtmlPreview: true, token, type, ...details }, "*"); addEventListener("securitypolicyviolation", event => send("blocked-resource", { directive: String(event.violatedDirective || "").slice(0, 100), blockedURI: String(event.blockedURI || "").slice(0, 2048) })); addEventListener("error", event => send("runtime-error", { message: String(event.message || "Preview script error").slice(0, 500), line: Number.isFinite(event.lineno) ? event.lineno : null, column: Number.isFinite(event.colno) ? event.colno : null, filename: String(event.filename || "").slice(0, 2048) })); addEventListener("unhandledrejection", event => send("unhandled-rejection", { message: String(event.reason?.message || event.reason || "Unhandled promise rejection").slice(0, 500) })); let left = 100, busy = false; const format = value => { if (typeof value !== "object" || value === null || value instanceof Error) return String(value); let nodes = 0; try { return JSON.stringify(value, (key, item) => { if (++nodes > 100) throw 0; return typeof item === "string" ? item.slice(0, 500) : item; }) ?? "[object]"; } catch { return Object.prototype.toString.call(value); } }; for (const level of ["error", "warn"]) { const original = console[level]; console[level] = (...args) => { original.apply(console, args); if (busy || left < 1) return; busy = true; left -= 1; let message = "(unreadable message)"; try { message = args.slice(0, 20).map(value => format(value).slice(0, 500)).join(" ").slice(0, 500); } catch {} busy = false; send("console-" + level, { message }); }; } })();`;

function escapeAttribute(value) {
  return String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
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
  if (/<head\b[^>]*>/i.test(html)) {
    return html.replace(/<head\b[^>]*>/i, match => match + head);
  }
  if (/<html\b[^>]*>/i.test(html)) {
    return html.replace(/<html\b[^>]*>/i, match => match + "<head>" + head + "</head>");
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
