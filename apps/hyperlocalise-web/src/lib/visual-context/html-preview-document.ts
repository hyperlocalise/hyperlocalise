/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import {
  htmlPreviewDirOf,
  resolveHtmlPreviewPath,
  type HtmlPreviewBundle,
  type HtmlPreviewFileKind,
} from "@/lib/visual-context/html-preview-bundle";

/**
 * Turns a sanitized bundle into a page the Content Editor shows in an `<iframe srcdoc>`.
 *
 * The frame is the security boundary: it is sandboxed without `allow-scripts`, so nothing in
 * the page runs, and the policy below lets it load only the object URLs made here, so it
 * cannot send anything anywhere. go-svc already removed active content and foreign URLs
 * when the bundle was uploaded; this pass does it again, so a bundle that changed in storage
 * or a sanitizer bug still yields an inert page. Every reference to a file in the bundle
 * becomes an object URL, because a srcdoc page has no base URL to resolve relative paths.
 */

/** The only policy the preview page runs under. Nothing may be fetched but object URLs. */
export const HTML_PREVIEW_CONTENT_SECURITY_POLICY =
  "default-src 'none'; script-src 'none'; object-src 'none'; base-uri 'none'; " +
  "form-action 'none'; frame-src 'none'; connect-src 'none'; media-src 'none'; " +
  "img-src blob:; font-src blob:; style-src 'unsafe-inline' blob:";

/**
 * The frame's sandbox: no scripts, forms, popups or navigation of other frames. Same origin
 * lets the editor write draft text into the page and measure it; without `allow-scripts`
 * the page itself cannot use that access.
 */
export const HTML_PREVIEW_IFRAME_SANDBOX = "allow-same-origin";

/** Set on the elements of the string being edited. */
export const HTML_PREVIEW_ACTIVE_ATTRIBUTE = "data-hl-preview-active";
/** Set on the elements of the string being edited that the translation does not fit. */
export const HTML_PREVIEW_WARNING_ATTRIBUTE = "data-hl-preview-warning";
/** Set on the style element the renderer adds, so it is never mistaken for the page's. */
export const HTML_PREVIEW_STYLE_ATTRIBUTE = "data-hl-preview-style";

// An outline only: it neither changes layout nor repaints the page's own colours.
const HIGHLIGHT_CSS =
  `[${HTML_PREVIEW_ACTIVE_ATTRIBUTE}]{outline:2px solid rgb(22 163 74)!important;` +
  "outline-offset:2px!important}" +
  `[${HTML_PREVIEW_WARNING_ATTRIBUTE}]{outline:3px dashed rgb(217 119 6)!important}`;

// A scrollbar would narrow the page below its captured width, and a transition would have
// layout checks measure where an element starts, not where it ends up.
const LAYOUT_CSS =
  "html{scrollbar-width:none!important}" + "*,*::before,*::after{transition:none!important}";

// Elements that run code, embed other documents, change how URLs resolve or animate SVG
// attributes into URLs. Removed with their content.
const REMOVED_ELEMENTS = new Set([
  "script",
  "noscript",
  "iframe",
  "frame",
  "frameset",
  "object",
  "embed",
  "applet",
  "base",
  "portal",
  "fencedframe",
  "param",
  "set",
  "animate",
  "animatemotion",
  "animatetransform",
  "discard",
  "handler",
  "listener",
]);

// Attributes that run code, send requests or point outside the page.
const REMOVED_ATTRIBUTES = new Set([
  "srcdoc",
  "formaction",
  "action",
  "ping",
  "target",
  "integrity",
  "autofocus",
  "nonce",
  "attributionsrc",
  "manifest",
  "codebase",
  "lowsrc",
  "dynsrc",
  "longdesc",
  "data",
]);

const IMAGE_KINDS: readonly HtmlPreviewFileKind[] = ["image"];
const CSS_RESOURCE_KINDS: readonly HtmlPreviewFileKind[] = ["image", "font", "css"];

export type HtmlPreviewObjectUrls = {
  create: (blob: Blob) => string;
  revoke: (url: string) => void;
};

export type HtmlPreviewDocument = {
  /** The page to put in `srcdoc`. */
  html: string;
  /** Object URL of the screenshot the bundle carries, shown when the page cannot be. */
  screenshotUrl: string | null;
  /** Revokes the object URLs the page uses. Call it once the frame is gone. */
  dispose: () => void;
};

const browserObjectUrls: HtmlPreviewObjectUrls = {
  create: (blob) => URL.createObjectURL(blob),
  revoke: (url) => URL.revokeObjectURL(url),
};

/** Reads a CSS string token starting at its quote. Returns its value and where it ends. */
function readCssString(css: string, start: number) {
  const quote = css[start];
  let value = "";
  let i = start + 1;
  while (i < css.length) {
    const char = css[i]!;
    if (char === quote) return { value, end: i + 1 };
    if (char === "\n") return { value, end: i };
    if (char === "\\") {
      const escaped = readCssEscape(css, i);
      value += escaped.value;
      i = escaped.end;
      continue;
    }
    value += char;
    i += 1;
  }
  return { value, end: i };
}

function readCssEscape(css: string, start: number) {
  const next = css[start + 1];
  if (next === undefined) return { value: "", end: start + 1 };
  if (next === "\n") return { value: "", end: start + 2 };
  const hex = /^[0-9a-f]{1,6}/i.exec(css.slice(start + 1, start + 7))?.[0];
  if (hex) {
    let end = start + 1 + hex.length;
    if (/\s/.test(css[end] ?? "")) end += 1;
    const codePoint = Number.parseInt(hex, 16);
    const valid =
      codePoint > 0 && codePoint <= 0x10ffff && !(codePoint >= 0xd800 && codePoint <= 0xdfff);
    return { value: valid ? String.fromCodePoint(codePoint) : "\uFFFD", end };
  }
  return { value: next, end: start + 2 };
}

/** A double-quoted CSS string. Characters that could end it or its element are escaped. */
function cssQuote(value: string) {
  return `"${value.replace(/["\\<>\n\r\f]/g, (char) => `\\${char.charCodeAt(0).toString(16)} `)}"`;
}

function isIdentChar(char: string | undefined) {
  return char !== undefined && /[\w-]/.test(char);
}

/**
 * Rewrites every URL in a stylesheet. `url()` in both forms becomes the object URL of the
 * bundle file it names, or `url("")`, which loads nothing. A string elsewhere (`@import`,
 * `image-set()`, `src()`) that names a bundle file becomes its object URL; an `@import` of
 * anything else is emptied. Other strings, such as `content`, are kept.
 */
export function rewriteHtmlPreviewCss(css: string, toUrl: (value: string) => string | null) {
  let out = "";
  let i = 0;
  let afterImport = false;
  while (i < css.length) {
    const char = css[i]!;
    if (char === "/" && css[i + 1] === "*") {
      const close = css.indexOf("*/", i + 2);
      const end = close < 0 ? css.length : close + 2;
      out += css.slice(i, end);
      i = end;
      continue;
    }
    if (char === '"' || char === "'") {
      const { value, end } = readCssString(css, i);
      const url = toUrl(value);
      out += url !== null ? cssQuote(url) : afterImport ? '""' : css.slice(i, end);
      i = end;
      afterImport = false;
      continue;
    }
    if ((char === "\\" || /[a-z_-]/i.test(char)) && !isIdentChar(css[i - 1])) {
      // Identifiers are compared after their escapes are decoded, as a browser does, so
      // `\75 rl(` is a url() too.
      const ident = readCssIdent(css, i);
      if (ident.value.toLowerCase() === "url" && css[ident.end] === "(") {
        const rewritten = rewriteCssUrl(css, ident.end + 1, toUrl);
        out += rewritten.text;
        i = rewritten.end;
      } else {
        out += css.slice(i, ident.end);
        i = ident.end;
      }
      afterImport = false;
      continue;
    }
    if (char === "@" && css.slice(i + 1, i + 7).toLowerCase() === "import") {
      out += css.slice(i, i + 7);
      i += 7;
      afterImport = true;
      continue;
    }
    if (!/\s/.test(char)) afterImport = false;
    out += char;
    i += 1;
  }
  return out.replace(/<\//g, "<\\/");
}

/** Reads an identifier, decoding its escapes. */
function readCssIdent(css: string, start: number) {
  let value = "";
  let i = start;
  while (i < css.length) {
    const char = css[i]!;
    if (char === "\\") {
      if (css[i + 1] === "\n" || css[i + 1] === undefined) break;
      const escaped = readCssEscape(css, i);
      value += escaped.value;
      i = escaped.end;
      continue;
    }
    if (!isIdentChar(char) && char.charCodeAt(0) < 0x80) break;
    value += char;
    i += 1;
  }
  return { value, end: Math.max(i, start + 1) };
}

/** Rewrites the argument of a url() whose `(` ends just before `start`. */
function rewriteCssUrl(css: string, start: number, toUrl: (value: string) => string | null) {
  let j = start;
  while (j < css.length && /\s/.test(css[j]!)) j += 1;
  if (css[j] === '"' || css[j] === "'") {
    // The rest, up to the `)`, is copied by the caller's scan.
    const { value, end } = readCssString(css, j);
    return { text: `url(${cssQuote(urlOrFragment(value, toUrl))}`, end };
  }
  const close = css.indexOf(")", j);
  const end = close < 0 ? css.length : close;
  let value = "";
  for (let k = j; k < end; k += 1) {
    if (css[k] === "\\") {
      const escaped = readCssEscape(css, k);
      value += escaped.value;
      k = escaped.end - 1;
    } else {
      value += css[k];
    }
  }
  return {
    text: `url(${cssQuote(urlOrFragment(value.trim(), toUrl))})`,
    end: close < 0 ? css.length : close + 1,
  };
}

function urlOrFragment(value: string, toUrl: (value: string) => string | null) {
  // An in-page reference, such as an SVG filter, loads nothing.
  if (value.startsWith("#")) return value;
  return toUrl(value) ?? "";
}

function isSvgElement(element: Element) {
  return element.namespaceURI === "http://www.w3.org/2000/svg";
}

/** Builds the page, with an object URL for every bundle file it uses. */
export function buildHtmlPreviewDocument(
  bundle: HtmlPreviewBundle,
  options: { urls?: HtmlPreviewObjectUrls; parser?: DOMParser } = {},
): HtmlPreviewDocument {
  const urls = options.urls ?? browserObjectUrls;
  const created: string[] = [];
  const fileUrls = new Map<string, string>();
  const building = new Set<string>();

  const fileUrl = (path: string, kinds: readonly HtmlPreviewFileKind[]): string | null => {
    const file = bundle.files.get(path);
    if (!file || !kinds.includes(file.kind)) return null;
    const existing = fileUrls.get(path);
    if (existing) return existing;
    // An @import cycle loads nothing the second time round.
    if (building.has(path)) return null;
    let blob: Blob;
    if (file.kind === "css") {
      building.add(path);
      try {
        const css = rewriteCss(new TextDecoder().decode(file.bytes), htmlPreviewDirOf(path));
        blob = new Blob([css], { type: file.contentType });
      } finally {
        building.delete(path);
      }
    } else {
      blob = new Blob([new Uint8Array(file.bytes)], { type: file.contentType });
    }
    const url = urls.create(blob);
    created.push(url);
    fileUrls.set(path, url);
    return url;
  };

  const urlFor = (raw: string, baseDir: string, kinds: readonly HtmlPreviewFileKind[]) => {
    const path = resolveHtmlPreviewPath(raw, baseDir);
    return path ? fileUrl(path, kinds) : null;
  };

  function rewriteCss(css: string, baseDir: string) {
    return rewriteHtmlPreviewCss(css, (value) => urlFor(value, baseDir, CSS_RESOURCE_KINDS));
  }

  const indexFile = bundle.files.get("index.html");
  const source = indexFile ? new TextDecoder().decode(indexFile.bytes) : "";
  const parser = options.parser ?? new DOMParser();
  const doc = parser.parseFromString(source, "text/html");

  sanitizeTree(doc, {
    image: (raw) => urlFor(raw, "", IMAGE_KINDS),
    stylesheet: (raw) => urlFor(raw, "", ["css"]),
    css: (css) => rewriteCss(css, ""),
  });

  const head = doc.head ?? doc.documentElement.insertBefore(doc.createElement("head"), doc.body);
  const policy = doc.createElement("meta");
  policy.setAttribute("http-equiv", "Content-Security-Policy");
  policy.setAttribute("content", HTML_PREVIEW_CONTENT_SECURITY_POLICY);
  const referrer = doc.createElement("meta");
  referrer.setAttribute("name", "referrer");
  referrer.setAttribute("content", "no-referrer");
  const highlight = doc.createElement("style");
  highlight.setAttribute(HTML_PREVIEW_STYLE_ATTRIBUTE, "");
  highlight.textContent = HIGHLIGHT_CSS + LAYOUT_CSS;
  // The policy goes first, so it governs everything the parser reads after it.
  head.prepend(policy, referrer);
  head.append(highlight);

  const screenshot = bundle.manifest.screenshot;
  const screenshotPath = screenshot ? resolveHtmlPreviewPath(screenshot, "") : null;
  const screenshotUrl = screenshotPath ? fileUrl(screenshotPath, IMAGE_KINDS) : null;

  let disposed = false;
  return {
    html: `<!DOCTYPE html>\n${doc.documentElement.outerHTML}`,
    screenshotUrl,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      for (const url of created) urls.revoke(url);
    },
  };
}

type SanitizeUrls = {
  image: (raw: string) => string | null;
  stylesheet: (raw: string) => string | null;
  css: (css: string) => string;
};

function sanitizeTree(doc: Document, urls: SanitizeUrls) {
  // Comments are dropped: the page needs none, and they can hide parser tricks.
  const walker = doc.createTreeWalker(doc, 0x80 /* NodeFilter.SHOW_COMMENT */);
  const comments: Node[] = [];
  while (walker.nextNode()) comments.push(walker.currentNode);
  for (const comment of comments) comment.parentNode?.removeChild(comment);

  for (const element of doc.querySelectorAll("*")) {
    if (!element.isConnected) continue;
    const name = element.localName.toLowerCase();
    if (REMOVED_ELEMENTS.has(name)) {
      element.remove();
      continue;
    }
    if (
      name === "meta" &&
      (element.hasAttribute("http-equiv") ||
        element.getAttribute("name")?.toLowerCase() === "referrer")
    ) {
      element.remove();
      continue;
    }
    if (name === "link") {
      const rel = (element.getAttribute("rel") ?? "").toLowerCase().split(/\s+/).filter(Boolean);
      const href = element.getAttribute("href");
      const url =
        rel.length === 1 && rel[0] === "stylesheet" && href ? urls.stylesheet(href) : null;
      if (!url) {
        element.remove();
        continue;
      }
      // Kept so print and width-specific stylesheets stay conditional.
      const media = element.getAttribute("media");
      // A snapshot: `attributes` is live, and removing from it while iterating skips entries.
      for (const attribute of Array.from(element.attributes)) {
        element.removeAttribute(attribute.name);
      }
      element.setAttribute("rel", "stylesheet");
      element.setAttribute("href", url);
      if (media !== null) element.setAttribute("media", media);
      continue;
    }
    if (name === "style") {
      element.textContent = urls.css(element.textContent ?? "");
    }
    sanitizeAttributes(element, name, urls);
  }
}

function sanitizeAttributes(element: Element, name: string, urls: SanitizeUrls) {
  // A snapshot: `attributes` is live, and removing from it while iterating skips entries.
  for (const attribute of Array.from(element.attributes)) {
    const attributeName = attribute.name.toLowerCase();
    const localName = attribute.localName.toLowerCase();
    const value = attribute.value;
    if (attributeName.startsWith("on") || REMOVED_ATTRIBUTES.has(attributeName)) {
      element.removeAttribute(attribute.name);
      continue;
    }
    switch (localName) {
      case "style":
        element.setAttribute(attribute.name, urls.css(value));
        break;
      case "src":
      case "poster":
      case "background": {
        const url = urls.image(value);
        if (url) element.setAttribute(attribute.name, url);
        else element.removeAttribute(attribute.name);
        break;
      }
      case "srcset":
      case "imagesrcset": {
        const kept = value
          .split(",")
          .map((candidate) => candidate.trim().split(/\s+/))
          .flatMap(([url = "", ...descriptor]) => {
            const resolved = url ? urls.image(url) : null;
            return resolved ? [[resolved, ...descriptor].join(" ")] : [];
          });
        if (kept.length > 0) element.setAttribute(attribute.name, kept.join(", "));
        else element.removeAttribute(attribute.name);
        break;
      }
      case "href": {
        const trimmed = value.trim();
        if (trimmed.startsWith("#")) break;
        // Links to other pages are dropped; an SVG image may name a bundle image.
        const url = isSvgElement(element) && name !== "a" ? urls.image(trimmed) : null;
        if (url) element.setAttribute(attribute.name, url);
        else element.removeAttribute(attribute.name);
        break;
      }
      default:
        break;
    }
  }
}
