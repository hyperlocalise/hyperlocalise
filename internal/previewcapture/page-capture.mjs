// Turns the page a browser shows into the files of an HTML preview bundle.
//
// The Storybook capture (the CLI) and the browser extension both use this module. It has no
// imports. `capturePage` also uses nothing outside its own body, so a runner can send its
// source to the page, for example with Playwright's `page.evaluate`.

/**
 * @typedef {{ key: string, selector: string, sourcePath?: string | null }} CaptureBinding
 *
 * @typedef {object} CaptureOptions
 * @property {string} [keyAttribute] Attribute that names an element's string. Default `data-i18n-key`.
 * @property {string} [sourcePathAttribute] Attribute that names an element's file. Default `data-i18n-source-path`.
 * @property {string | null} [sourcePath] File of every key that names no other.
 * @property {CaptureBinding[]} [bindings] Strings bound to elements by selector.
 * @property {string[]} [exclude] Selectors of elements to leave out.
 * @property {string[]} [redact] Selectors of elements whose words become bars and whose images are dropped.
 * @property {boolean} [keepChoices] Keep which boxes are ticked and which options are chosen.
 * @property {Record<string, string>} [stylesheets] Text of stylesheets by URL, from a previous call's `wantedStylesheets`.
 * @property {(original: Element, clone: Element) => void} [onElement] Called for each copied element.
 *   Attributes it adds that start with `data-hl-capture-` stay in the page.
 *
 * @typedef {{ code: string, message: string }} CaptureProblem
 * @typedef {{ url: string, token: string, kind: "image" | "font" }} CaptureResource
 * @typedef {{ id: string, key: string, sourcePath: string | null, box: { left: number, top: number, width: number, height: number } }} CaptureNode
 *
 * @typedef {object} CapturedPage
 * @property {Record<string, string>} files `index.html` and stylesheets. They name resources by token; see `placeResources`.
 * @property {CaptureResource[]} resources Images and fonts to fetch.
 * @property {string[]} wantedStylesheets Stylesheets to fetch and pass to a second call.
 * @property {CaptureNode[]} nodes
 * @property {string} locale `<html lang>`, or an empty string.
 * @property {"ltr" | "rtl"} direction
 * @property {CaptureProblem[]} problems
 */

/**
 * Copies the page as it looks now, without changing it. Scripts, form values, hidden content,
 * links and addresses are left out.
 *
 * @param {CaptureOptions} [options]
 * @returns {CapturedPage}
 */
export function capturePage(options = {}) {
  const keyAttribute = options.keyAttribute || "data-i18n-key";
  const sourcePathAttribute = options.sourcePathAttribute || "data-i18n-source-path";
  const stylesheets = options.stylesheets ?? {};
  const NODE_ATTRIBUTE = "data-hl-node";
  const CAPTURE_PREFIX = "data-hl-capture-";
  const SVG_NAMESPACE = "http://www.w3.org/2000/svg";

  /** @type {CaptureProblem[]} */
  const problems = [];
  const reported = new Set();
  const report = (code, message) => {
    const id = `${code}\n${message}`;
    if (reported.has(id)) return;
    reported.add(id);
    problems.push({ code, message });
  };
  const describe = (element) => {
    const id = element.id ? `#${element.id}` : "";
    return `<${element.localName}${id}>`;
  };
  const matcher = (selectors, name) => {
    const valid = (selectors ?? []).filter((selector) => {
      try {
        document.createDocumentFragment().querySelector(selector);
        return true;
      } catch {
        report("selector_invalid", `${name}: ${JSON.stringify(selector)} is not a valid CSS selector`);
        return false;
      }
    });
    return valid.length > 0 ? valid.join(",") : null;
  };
  const excluded = matcher(options.exclude, "exclude");
  const redacted = matcher(options.redact, "redact");

  // Resources. Files name them by token, because the type of a file is only known once it is
  // fetched, and so that no address ends up in the bundle.
  /** @type {CaptureResource[]} */
  const resources = [];
  const resourceTokens = new Map();
  const resourceToken = (raw, base, kind) => {
    let url;
    try {
      url = new URL(raw, base);
    } catch {
      return "";
    }
    if (!/^(https?|data|blob|file|chrome-extension):$/.test(url.protocol)) return "";
    url.hash = "";
    const id = `${kind} ${url.href}`;
    let token = resourceTokens.get(id);
    if (!token) {
      token = `hl-asset-${resources.length + 1}`;
      resourceTokens.set(id, token);
      resources.push({ url: url.href, token, kind });
    }
    return token;
  };

  // --- CSS ---------------------------------------------------------------------------------

  const isNameChar = (char) => char !== undefined && (/[\w-]/.test(char) || char >= "\u0080");
  const readEscape = (css, start) => {
    const hex = /^[0-9a-f]{1,6}/i.exec(css.slice(start + 1, start + 7))?.[0];
    if (hex) {
      let end = start + 1 + hex.length;
      if (css.startsWith("\r\n", end)) end += 2;
      else if (/\s/.test(css[end] ?? "")) end += 1;
      const code = Number.parseInt(hex, 16);
      const valid = code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff);
      return { value: valid ? String.fromCodePoint(code) : "\ufffd", end };
    }
    return { value: css[start + 1] ?? "", end: start + 2 };
  };
  const readString = (css, start) => {
    const quote = css[start];
    let value = "";
    let i = start + 1;
    while (i < css.length && css[i] !== quote && css[i] !== "\n") {
      if (css[i] !== "\\") {
        value += css[i];
        i += 1;
      } else if (css[i + 1] === "\n") {
        i += 2;
      } else {
        const escape = readEscape(css, i);
        value += escape.value;
        i = escape.end;
      }
    }
    return { value, end: css[i] === quote ? i + 1 : i };
  };
  const readName = (css, start) => {
    let value = "";
    let i = start;
    while (i < css.length) {
      if (css[i] === "\\" && css[i + 1] !== undefined && css[i + 1] !== "\n") {
        const escape = readEscape(css, i);
        value += escape.value;
        i = escape.end;
      } else if (isNameChar(css[i])) {
        value += css[i];
        i += 1;
      } else {
        break;
      }
    }
    return { value: value.toLowerCase(), end: Math.max(i, start + 1) };
  };
  const skipSpace = (css, start) => {
    let i = start;
    for (;;) {
      if (/\s/.test(css[i] ?? "")) {
        i += 1;
      } else if (css.startsWith("/*", i)) {
        const close = css.indexOf("*/", i + 2);
        i = close < 0 ? css.length : close + 2;
      } else {
        return i;
      }
    }
  };
  /** Reads what follows `url(`. */
  const readUrl = (css, start) => {
    let i = start;
    while (/\s/.test(css[i] ?? "")) i += 1;
    if (css[i] === '"' || css[i] === "'") {
      const string = readString(css, i);
      const close = css.indexOf(")", string.end);
      return { value: string.value, end: close < 0 ? css.length : close + 1 };
    }
    let value = "";
    while (i < css.length && css[i] !== ")") {
      if (css[i] === "\\") {
        const escape = readEscape(css, i);
        value += escape.value;
        i = escape.end;
      } else {
        value += css[i];
        i += 1;
      }
    }
    return { value: value.trim(), end: Math.min(i + 1, css.length) };
  };
  const cssUrl = (value) => `url("${value.replace(/["\\<>\n\r\f]/g, (char) => `\\${char.charCodeAt(0).toString(16)} `)}")`;
  /** Where the block or statement that starts at `start` ends. */
  const statementEnd = (css, start) => {
    let depth = 0;
    let i = start;
    while (i < css.length) {
      const char = css[i];
      if (css.startsWith("/*", i)) {
        i = skipSpace(css, i);
        continue;
      }
      if (char === '"' || char === "'") {
        i = readString(css, i).end;
        continue;
      }
      if (char === "\\") {
        i += 2;
        continue;
      }
      if (char === "(") {
        const name = css.slice(Math.max(0, i - 3), i).toLowerCase();
        if (name === "url") {
          i = readUrl(css, i + 1).end;
          continue;
        }
      }
      if (char === ";" && depth === 0) return i + 1;
      if (char === "{") depth += 1;
      if (char === "}") {
        depth -= 1;
        if (depth <= 0) return depth < 0 ? i : i + 1;
      }
      i += 1;
    }
    return css.length;
  };

  const familyName = (value) => value.trim().replace(/^(["'])(.*)\1$/, "$2").replace(/\\(.)/g, "$1").toLowerCase();
  // Every file of a font the page uses is kept, also those for letters this page does not
  // show: a translation can need them. Fonts the page declares but never uses are left out.
  const usedFamilies = new Set();
  for (const face of document.fonts ?? []) {
    if (face.status !== "unloaded") usedFamilies.add(familyName(face.family));
  }

  // The reviewer's own settings must not change the page, so these are answered now.
  const settleMedia = (text) =>
    text.replace(/\(\s*(prefers-[a-z-]+|forced-colors|inverted-colors)\s*(?::\s*([a-z-]+)\s*)?\)/gi, (query) =>
      window.matchMedia(query).matches ? "(min-width: 0px)" : "(max-width: 0px)",
    );

  /** Points a stylesheet's addresses at resources, and drops the font rules nothing uses. */
  const rewriteCss = (css, base, importFile) => {
    let out = "";
    let i = 0;
    /** Names of the open functions, so a string in image-set() is read as an address. */
    const open = [];
    let kind = "image";
    let fontEnd = -1;
    while (i < css.length) {
      if (fontEnd >= 0 && i >= fontEnd) {
        kind = "image";
        fontEnd = -1;
      }
      const char = css[i];
      if (css.startsWith("/*", i)) {
        const close = css.indexOf("*/", i + 2);
        // A comment can hold anything, such as a source map with file paths.
        i = close < 0 ? css.length : close + 2;
        out += " ";
        continue;
      }
      if (char === '"' || char === "'") {
        const string = readString(css, i);
        const inImageSet = /^(-webkit-)?image-set$/.test(open.at(-1) ?? "");
        out += inImageSet ? cssUrl(resourceToken(string.value, base, "image")) : css.slice(i, string.end);
        i = string.end;
        continue;
      }
      if (char === "@") {
        const name = readName(css, i + 1);
        if (name.value === "import") {
          const end = statementEnd(css, i);
          const start = skipSpace(css, name.end);
          let target = null;
          if (css[start] === '"' || css[start] === "'") {
            target = readString(css, start);
          } else if (/^url\(/i.test(css.slice(start, start + 4))) {
            target = readUrl(css, start + 4);
          }
          const file = target ? importFile(target.value, base) : null;
          if (file) out += `@import ${cssUrl(file)}${settleMedia(css.slice(target.end, end))}`;
          i = end;
          continue;
        }
        if (name.value === "charset" || name.value === "namespace") {
          i = statementEnd(css, i);
          continue;
        }
        if (name.value === "font-face") {
          const end = statementEnd(css, i);
          const block = css.slice(i, end);
          const family = /font-family\s*:\s*("[^"]*"|'[^']*'|[^;}]+)/i.exec(block)?.[1];
          if (!family || !usedFamilies.has(familyName(family))) {
            i = end;
            continue;
          }
          kind = "font";
          fontEnd = end;
        }
        if (name.value === "media") {
          const block = css.indexOf("{", name.end);
          const end = block < 0 ? css.length : block;
          out += css.slice(i, name.end) + settleMedia(css.slice(name.end, end));
          i = end;
          continue;
        }
        out += css.slice(i, name.end);
        i = name.end;
        continue;
      }
      if (char === "\\" || /[a-z_-]/i.test(char) || char >= "\u0080") {
        const name = readName(css, i);
        if (css[name.end] === "(") {
          if (name.value === "url") {
            const url = readUrl(css, name.end + 1);
            if (url.value.startsWith("#")) {
              out += cssUrl(url.value);
            } else if (url.value.includes("#") && !url.value.startsWith("data:") && kind === "image") {
              // One shape inside another SVG file, such as a mask. Bundles hold no SVG files.
              report("asset_unsupported", "A style uses a shape inside another SVG file, which is left out");
              out += cssUrl("");
            } else {
              out += cssUrl(url.value ? resourceToken(url.value, base, kind) : "");
            }
            i = url.end;
            continue;
          }
          open.push(name.value);
          out += `${css.slice(i, name.end)}(`;
          i = name.end + 1;
          continue;
        }
        out += css.slice(i, name.end);
        i = name.end;
        continue;
      }
      if (char === "(") open.push("");
      if (char === ")") open.pop();
      out += char;
      i += 1;
    }
    return out;
  };

  /** @type {Record<string, string>} */
  const files = {};
  const wanted = new Set();
  let stylesheetCount = 0;
  const sheetFiles = new Map();
  /** Stylesheets by address, imported ones too, so an @import finds the rules it loaded. */
  const sheetsByUrl = new Map();
  const readRules = (sheet) => {
    try {
      return Array.from(sheet.cssRules);
    } catch {
      return null;
    }
  };
  const indexSheet = (sheet) => {
    if (sheet.href && !sheetsByUrl.has(sheet.href)) sheetsByUrl.set(sheet.href, sheet);
    for (const rule of readRules(sheet) ?? []) {
      if (rule.styleSheet) indexSheet(rule.styleSheet);
    }
  };
  const rulesText = (rules) => {
    const text = rules.map((rule) => rule.cssText).join("\n");
    // The browser cannot write back a shorthand that holds a variable once a later
    // declaration overrides part of it.
    if (/[\w-]+:\s*;/.test(text)) {
      report("stylesheet_incomplete", "Some styles set by a script could not be read back in full");
    }
    return text;
  };
  /** The text of a <style> element, or its rules when a script changed them. */
  const styleElementText = (element, sheet) => {
    const text = element.textContent ?? "";
    const rules = readRules(sheet);
    if (!rules || /@import/i.test(text)) return text;
    try {
      const original = new CSSStyleSheet();
      original.replaceSync(text);
      const same =
        original.cssRules.length === rules.length &&
        rules.every((rule, index) => rule.cssText === original.cssRules[index].cssText);
      return same ? text : rulesText(rules);
    } catch {
      return rulesText(rules);
    }
  };
  const addStylesheet = (css, base) => {
    stylesheetCount += 1;
    const name = `style-${stylesheetCount}.css`;
    files[name] = "";
    files[name] = rewriteCss(css, base, importedFile);
    return name;
  };
  const linkedFile = (href, sheet) => {
    if (sheetFiles.has(href)) return sheetFiles.get(href);
    let css = Object.hasOwn(stylesheets, href) ? stylesheets[href] : null;
    if (css === null) {
      wanted.add(href);
      const rules = sheet ? readRules(sheet) : null;
      css = rules ? rulesText(rules) : null;
    }
    sheetFiles.set(href, null);
    const name = css === null ? null : addStylesheet(css, href);
    sheetFiles.set(href, name);
    return name;
  };
  const importedFile = (raw, base) => {
    let href;
    try {
      href = new URL(raw, base).href;
    } catch {
      return null;
    }
    return linkedFile(href, sheetsByUrl.get(href));
  };

  for (const sheet of document.styleSheets) indexSheet(sheet);
  /** Files that take the place of <link> and <style> elements. */
  const elementFiles = new Map();
  for (const sheet of document.styleSheets) {
    const owner = sheet.ownerNode;
    if (!owner || sheet.disabled) continue;
    const media = settleMedia(sheet.media?.mediaText ?? "");
    let name;
    if (sheet.href) {
      name = linkedFile(sheet.href, sheet);
    } else {
      const css = styleElementText(owner, sheet);
      name = css.trim() ? addStylesheet(css, document.baseURI) : null;
    }
    if (name) elementFiles.set(owner, { name, media });
  }
  const adoptedFiles = [];
  for (const sheet of document.adoptedStyleSheets ?? []) {
    const rules = readRules(sheet) ?? [];
    if (sheet.disabled || rules.length === 0) continue;
    adoptedFiles.push({
      name: addStylesheet(rulesText(rules), document.baseURI),
      media: settleMedia(sheet.media?.mediaText ?? ""),
    });
  }
  // Other data attributes can hold anything, such as account numbers.
  const styledAttributes = new Set();
  for (const css of Object.values(files)) {
    for (const [name] of css.matchAll(/data-[\w-]+/g)) styledAttributes.add(name.toLowerCase());
  }

  // --- Strings -----------------------------------------------------------------------------

  /** @type {Map<Element, { key: string, sourcePath: string | null, explicit: boolean }>} */
  const mapped = new Map();
  for (const element of document.querySelectorAll(`[${keyAttribute}]`)) {
    const key = element.getAttribute(keyAttribute)?.trim();
    if (!key) {
      report("mapping_invalid", `${describe(element)} has an empty ${keyAttribute}`);
      continue;
    }
    const sourcePath = element.getAttribute(sourcePathAttribute)?.trim() || options.sourcePath || null;
    mapped.set(element, { key, sourcePath, explicit: false });
  }
  const bindings = options.bindings ?? [];
  const bindingElements = new Map();
  for (const binding of bindings) {
    let elements;
    try {
      elements = Array.from(document.querySelectorAll(binding.selector));
    } catch {
      report("selector_invalid", `${JSON.stringify(binding.selector)} for ${binding.key} is not a valid CSS selector`);
      continue;
    }
    bindingElements.set(binding, elements);
    for (const element of elements) {
      const existing = mapped.get(element);
      const sourcePath = binding.sourcePath || options.sourcePath || null;
      if (existing && (existing.key !== binding.key || (existing.explicit && existing.sourcePath !== sourcePath))) {
        const kept = existing.explicit ? existing.key : binding.key;
        report("mapping_conflict", `${describe(element)} is mapped to both ${existing.key} and ${binding.key}; ${kept} is used`);
        if (existing.explicit) continue;
      }
      mapped.set(element, { key: binding.key, sourcePath, explicit: true });
    }
  }
  // IDs do not depend on what else is on the page, so a choice a person made for a node still
  // finds it after the next capture.
  const hash = (text) => {
    let a = 0xdeadbeef;
    let b = 0x41c6ce57;
    for (let i = 0; i < text.length; i += 1) {
      const code = text.charCodeAt(i);
      a = Math.imul(a ^ code, 2654435761);
      b = Math.imul(b ^ code, 1597334677);
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
  };
  const occurrences = new Map();
  /** @type {CaptureNode[]} */
  const nodes = [];
  const captured = new Set();
  const addNode = (element, clone) => {
    const string = mapped.get(element);
    if (!string) return;
    const name = hash(JSON.stringify([string.sourcePath ?? "", string.key]));
    const count = (occurrences.get(name) ?? 0) + 1;
    occurrences.set(name, count);
    const id = `${name}-${count}`;
    clone.setAttribute(NODE_ATTRIBUTE, id);
    const box = element.getBoundingClientRect();
    nodes.push({
      id,
      key: string.key,
      sourcePath: string.sourcePath,
      box: { left: box.left + scrollX, top: box.top + scrollY, width: box.width, height: box.height },
    });
    captured.add(element);
  };

  // --- Page --------------------------------------------------------------------------------

  // Elements are copied into a document that is not shown, so nothing in it runs or loads.
  const copy = document.implementation.createHTMLDocument("");
  const REMOVED = new Set([
    "script", "noscript", "template", "base", "object", "embed", "applet", "frame", "frameset",
    "param", "source", "track", "datalist", "title", "portal", "fencedframe", "animate",
    "animatemotion", "animatetransform", "set", "discard",
  ]);
  const REMOVED_ATTRIBUTES = new Set([
    "action", "alt", "aria-description", "aria-label", "aria-roledescription", "aria-valuetext",
    "attributionsrc", "autofocus", "background", "checked", "cite", "contenteditable",
    "crossorigin", "download", "enterkeyhint", "form", "formaction", "href", "imagesrcset",
    "integrity", "itemid", "itemprop", "itemtype", "loading", "longdesc", "name", "nonce",
    "ping", "popover", "poster", "selected", "sizes", "src", "srcdoc", "srcset", "style",
    "target", "title", "value", NODE_ATTRIBUTE,
  ]);
  const BUTTON_TYPES = new Set(["button", "submit", "reset"]);
  const px = (value) => `${Math.round(value * 1000) / 1000}px`;
  const styles = (element) => element.ownerDocument.defaultView.getComputedStyle(element);

  /** An empty box the size of an element that cannot be copied. */
  const placeholder = (element) => {
    const box = copy.createElement("div");
    const style = styles(element);
    const { width, height } = element.getBoundingClientRect();
    const kept = [
      "position", "top", "right", "bottom", "left", "margin", "float", "vertical-align",
      "align-self", "justify-self", "grid-area", "order", "border-radius", "z-index",
    ];
    box.setAttribute(
      "style",
      [
        `display:${style.display === "inline" ? "inline-block" : style.display}`,
        "box-sizing:border-box",
        `width:${px(width)}`,
        `height:${px(height)}`,
        "flex:none",
        "background:rgb(128 128 128 / 0.15)",
        ...kept.map((name) => `${name}:${style.getPropertyValue(name)}`),
      ].join(";"),
    );
    return box;
  };

  /** Pixel density of the picture a responsive image chose, so it keeps its size. */
  const imageDensity = (image) => {
    const candidates = [image.getAttribute("srcset") ?? ""];
    for (const source of image.closest("picture")?.querySelectorAll("source[srcset]") ?? []) {
      candidates.push(source.getAttribute("srcset"));
    }
    for (const candidate of candidates.join(",").matchAll(/(\S*[^,\s])(?:\s+([\d.]+)([wx]))?\s*(?:,|$)/g)) {
      let url;
      try {
        url = new URL(candidate[1], document.baseURI).href;
      } catch {
        continue;
      }
      if (url !== image.currentSrc || !candidate[2]) continue;
      const size = Number.parseFloat(candidate[2]);
      const density = candidate[3] === "x" ? size : size / image.naturalWidth;
      if (Number.isFinite(density) && density > 0) return Math.round(density * 10000) / 10000;
    }
    return 1;
  };

  const copyAttributes = (element, clone, redact) => {
    for (const attribute of element.attributes) {
      const name = attribute.localName.toLowerCase();
      if (attribute.name.includes(":") || name.startsWith("on") || REMOVED_ATTRIBUTES.has(name)) continue;
      if (name.startsWith("data-") && !styledAttributes.has(name)) continue;
      if (name === "placeholder" && redact) continue;
      try {
        clone.setAttribute(attribute.name, attribute.value);
      } catch {
        // A name the parser accepts but the DOM does not, such as `@click`.
      }
    }
    const style = element.getAttribute("style");
    if (style) clone.setAttribute("style", rewriteCss(style, document.baseURI, () => null));
    const href = element.getAttribute("href") ?? element.getAttribute("xlink:href");
    if (href?.startsWith("#")) clone.setAttribute("href", href);
    // Without any href the browser does not style it as a link.
    else if (href !== null && element.localName === "a") clone.setAttribute("href", "#");
  };

  /** Writes where a finished animation left the element, because the copy does not animate. */
  const settleAnimations = (element, clone) => {
    if (typeof element.getAnimations !== "function") return;
    const properties = new Set();
    for (const animation of element.getAnimations()) {
      const effect = animation.effect;
      if (!effect || effect.pseudoElement || typeof effect.getKeyframes !== "function") continue;
      if (effect.getComputedTiming().progress === null) continue;
      if (effect.getComputedTiming().iterations === Infinity) continue;
      for (const frame of effect.getKeyframes()) {
        for (const name of Object.keys(frame)) properties.add(name);
      }
    }
    const style = styles(element);
    for (const property of properties) {
      if (/^(offset|computedOffset|easing|composite)$/.test(property)) continue;
      const name = property.startsWith("--")
        ? property
        : property.replace(/^cssFloat$|^cssOffset$/, (value) => value.slice(3).toLowerCase()).replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
      clone.style.setProperty(name, style.getPropertyValue(name), "important");
    }
  };

  const isRedacted = (element, parentRedacted) => parentRedacted || (redacted !== null && element.matches(redacted));
  const blocks = (text) => text.replace(/\S/gu, "\u2588");

  /** Puts a bar in place of each word, as wide as the word, so that the layout stays. */
  const redactText = (node, clone) => {
    if (clone.namespaceURI === SVG_NAMESPACE || clone.localName === "option") {
      clone.append(copy.createTextNode(blocks(node.data)));
      return;
    }
    const range = document.createRange();
    for (const [part] of node.data.matchAll(/\s+|\S+/gu)) {
      const start = range.endContainer === node ? range.endOffset : 0;
      range.setStart(node, start);
      range.setEnd(node, start + part.length);
      if (part.trim() === "") {
        clone.append(copy.createTextNode(part));
        continue;
      }
      // A long word can be on several lines.
      for (const { width } of range.getClientRects()) {
        const bar = copy.createElement("span");
        bar.setAttribute("style", `display:inline-block!important;width:${px(width)}!important;height:.7em!important;background:currentColor!important`);
        clone.append(bar);
      }
    }
  };

  const copyChildren = (element, clone, redact) => {
    for (const child of element.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        if (redact) redactText(child, clone);
        else clone.append(copy.createTextNode(child.data));
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        const copied = copyElement(child, redact);
        if (copied) clone.append(copied);
      }
    }
  };

  const stylesheetLink = ({ name, media }) => {
    const link = copy.createElement("link");
    link.setAttribute("rel", "stylesheet");
    link.setAttribute("href", name);
    if (media) link.setAttribute("media", media);
    return link;
  };

  const copyImage = (element, clone, redact) => {
    const url = element.currentSrc || element.src;
    if (redact) {
      const box = element.getBoundingClientRect();
      clone.style.setProperty("width", px(box.width), "important");
      clone.style.setProperty("height", px(box.height), "important");
      return;
    }
    if (!url) return;
    if (element.complete && element.naturalWidth === 0) {
      report("asset_missing", `An image did not load (${describe(element)})`);
      return;
    }
    const token = resourceToken(url, document.baseURI, "image");
    const density = imageDensity(element);
    if (density === 1) clone.setAttribute("src", token);
    else clone.setAttribute("srcset", `${token} ${density}x`);
  };

  /** Whether fixed content inside the element is placed relative to it, not to the screen. */
  const movesFixedContent = (style) =>
    [style.transform, style.translate, style.scale, style.rotate, style.perspective, style.filter, style.backdropFilter].some(
      (value) => value && value !== "none",
    ) || /paint|layout|strict|content/.test(style.contain);

  /** The dimmed area behind a dialog, or null when it has none. */
  const copyBackdrop = (element) => {
    const style = getComputedStyle(element, "::backdrop");
    if (style.display === "none" || /^(transparent|rgba\(0, 0, 0, 0\))$/.test(style.backgroundColor)) return null;
    const backdrop = copy.createElement("div");
    backdrop.setAttribute(
      "style",
      `position:fixed!important;inset:0!important;z-index:2147483647!important;background:${style.backgroundColor}!important;opacity:${style.opacity}!important`,
    );
    return backdrop;
  };

  const copyElement = (element, parentRedacted) => {
    const name = element.localName.toLowerCase();
    const isSvg = element.namespaceURI === SVG_NAMESPACE;
    if (REMOVED.has(name) || (excluded !== null && element.matches(excluded))) return null;
    if (elementFiles.has(element)) return stylesheetLink(elementFiles.get(element));
    if (name === "style" || name === "link" || name === "meta") return null;
    const redact = isRedacted(element, parentRedacted);
    const style = styles(element);
    const hidden = style.display === "none";

    if (hidden && isSvg === false) {
      if (element.querySelector("symbol, linearGradient, radialGradient, clipPath, mask, filter, pattern") === null) {
        // Nobody sees its content. The empty element stays, so selectors that count do not shift.
        const shell = copy.createElement(name);
        if (name === "input" || name.includes("-")) return null;
        copyAttributes(element, shell, true);
        shell.removeAttribute("id");
        shell.setAttribute("hidden", "");
        shell.style.setProperty("display", "none", "important");
        return shell;
      }
    }

    if (["iframe", "canvas", "video", "audio"].includes(name)) {
      if (hidden || (name === "audio" && !element.controls)) return null;
      report(`${name}_unsupported`, `${describe(element)} is shown as an empty box`);
      const box = placeholder(element);
      addNode(element, box);
      options.onElement?.(element, box);
      return box;
    }

    const shadow = globalThis.chrome?.dom?.openOrClosedShadowRoot
      ? element instanceof HTMLElement && globalThis.chrome.dom.openOrClosedShadowRoot(element)
      : element.shadowRoot;
    if (shadow) {
      report("shadow_dom_unsupported", `${describe(element)} draws its content in a shadow root, which is shown as an empty box`);
      const box = placeholder(element);
      addNode(element, box);
      options.onElement?.(element, box);
      return box;
    }

    const clone = isSvg
      ? copy.createElementNS(SVG_NAMESPACE, element.localName)
      : copy.importNode(element, false);
    if (!isSvg) for (const attribute of Array.from(clone.attributes)) clone.removeAttributeNode(attribute);
    copyAttributes(element, clone, redact);

    let children = true;
    if (name === "input") {
      if (element.type === "hidden") return null;
      children = false;
      if (BUTTON_TYPES.has(element.type) && element.hasAttribute("value")) {
        clone.setAttribute("value", redact ? blocks(element.value) : element.value);
      }
      if (options.keepChoices && element.checked) clone.setAttribute("checked", "");
      if (element.type === "image") clone.setAttribute("type", "button");
    } else if (name === "textarea") {
      children = false;
    } else if (name === "option") {
      if (options.keepChoices && element.selected) clone.setAttribute("selected", "");
    } else if (name === "img") {
      copyImage(element, clone, redact);
    } else if (isSvg && (name === "image" || name === "feimage")) {
      const href = element.getAttribute("href") ?? element.getAttribute("xlink:href");
      if (href && !href.startsWith("#") && !redact) {
        clone.setAttribute("href", resourceToken(href, document.baseURI, "image"));
      }
    } else if (isSvg && name === "use") {
      const href = element.getAttribute("href") ?? element.getAttribute("xlink:href") ?? "";
      if (!href.startsWith("#")) report("asset_unsupported", "An icon comes from another SVG file, which is left out");
    }
    if (element.isContentEditable && !element.parentElement?.isContentEditable) {
      // What someone typed. The box keeps its size.
      children = false;
      clone.style.setProperty("min-height", px(element.getBoundingClientRect().height));
    }
    settleAnimations(element, clone);

    // The copy has no top layer, so what was in it gets the position the browser gave it.
    const isModal = name === "dialog" && element.matches(":modal");
    const isPopover = element.hasAttribute("popover") && element.matches(":popover-open");
    if (isModal || isPopover) {
      let parent = element.parentElement;
      while (parent && !movesFixedContent(styles(parent))) parent = parent.parentElement;
      // Toast libraries keep an empty popover open, which shows nothing.
      if (parent && [element, ...element.querySelectorAll("*")].some((child) => child.getBoundingClientRect().width > 0)) {
        report("top_layer_unsupported", `${describe(element)} is drawn above the page by the browser, but is inside ${describe(parent)}, which moves it in the copy`);
      }
      const box = element.getBoundingClientRect();
      for (const [property, value] of Object.entries({
        position: "fixed", inset: "auto", left: px(box.left), top: px(box.top), margin: "0",
        "max-width": "none", "max-height": "none", "z-index": "2147483647",
      })) {
        clone.style.setProperty(property, value, "important");
      }
      clone.style.setProperty("width", style.width, "important");
      clone.style.setProperty("height", style.height, "important");
    }

    addNode(element, clone);
    options.onElement?.(element, clone);
    if (children) copyChildren(element, clone, redact);
    const backdrop = isModal || isPopover ? copyBackdrop(element) : null;
    if (!backdrop) return clone;
    const layers = copy.createDocumentFragment();
    layers.append(backdrop, clone);
    return layers;
  };

  const root = copy.documentElement;
  copyAttributes(document.documentElement, root, false);
  root.setAttribute("lang", document.documentElement.lang);
  copy.head.replaceChildren();
  const charset = copy.createElement("meta");
  charset.setAttribute("charset", "utf-8");
  copy.head.append(charset);
  const viewport = document.querySelector('meta[name="viewport"]')?.getAttribute("content");
  if (viewport) {
    const meta = copy.createElement("meta");
    meta.setAttribute("name", "viewport");
    meta.setAttribute("content", viewport);
    copy.head.append(meta);
  }
  for (const element of document.head?.querySelectorAll("*") ?? []) {
    if (elementFiles.has(element)) copy.head.append(stylesheetLink(elementFiles.get(element)));
  }
  if (document.body) {
    copyAttributes(document.body, copy.body, false);
    settleAnimations(document.body, copy.body);
    addNode(document.body, copy.body);
    options.onElement?.(document.body, copy.body);
    copyChildren(document.body, copy.body, isRedacted(document.body, false));
  }
  // Constructed stylesheets win over those in the document.
  for (const file of adoptedFiles) copy.body.append(stylesheetLink(file));

  // The copy shows the page once it has settled.
  const freeze = copy.createElement("style");
  freeze.textContent =
    "*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}";
  copy.head.append(freeze);

  for (const [binding, elements] of bindingElements) {
    if (elements.length === 0) {
      report("mapping_missing", `${JSON.stringify(binding.selector)} for ${binding.key} matches no element`);
    } else if (!elements.some((element) => captured.has(element))) {
      report("mapping_missing", `${JSON.stringify(binding.selector)} for ${binding.key} matches only hidden elements`);
    }
  }

  const html = root.outerHTML;
  try {
    // A script can build markup a parser would not, such as a <div> inside a <p>.
    const parsed = new DOMParser().parseFromString(`<!DOCTYPE html>${html}`, "text/html");
    if (parsed.querySelectorAll("*").length !== copy.querySelectorAll("*").length) {
      report("html_nesting", "Some elements are nested in a way HTML does not allow, so the preview can look different");
    }
  } catch {
    // The page forbids parsing HTML. The bundle is still checked when it is validated.
  }

  files["index.html"] = `<!DOCTYPE html>\n${html}\n`;
  return {
    files,
    resources,
    wantedStylesheets: Array.from(wanted),
    nodes,
    locale: document.documentElement.lang.trim(),
    direction: styles(document.documentElement).direction === "rtl" ? "rtl" : "ltr",
    problems,
  };
}

/**
 * Writes the final names of a captured page's images and fonts into its files.
 *
 * @param {Record<string, string>} files `files` of a captured page.
 * @param {Record<string, { path: string, density?: number } | null>} placed Where each token's
 *   file is in the bundle, or null when there is none. `density` is how many of the file's
 *   pixels one CSS pixel of the original held, for a picture drawn from an SVG.
 * @returns {Record<string, string>}
 */
export function placeResources(files, placed) {
  const find = (token) => (Object.hasOwn(placed, token) ? placed[token] : null);
  /** @type {Record<string, string>} */
  const result = {};
  for (const [name, text] of Object.entries(files)) {
    result[name] = text
      .replace(/ src="(hl-asset-\d+)"/g, (_, token) => {
        const file = find(token);
        if (!file) return "";
        return (file.density ?? 1) === 1 ? ` src="${file.path}"` : ` srcset="${file.path} ${file.density}x"`;
      })
      .replace(/ srcset="(hl-asset-\d+) ([\d.]+)x"/g, (_, token, density) => {
        const file = find(token);
        return file ? ` srcset="${file.path} ${Number(density) * (file.density ?? 1)}x"` : "";
      })
      .replace(/ href="(hl-asset-\d+)"/g, (_, token) => {
        const file = find(token);
        return file ? ` href="${file.path}"` : "";
      })
      // In a style attribute the quotes are written as &quot;.
      .replace(/url\(("|&quot;)(hl-asset-\d+)\1\)/g, (_, quote, token) => {
        const file = find(token);
        const url = `url(${quote}${file?.path ?? ""}${quote})`;
        return !file || (file.density ?? 1) === 1 ? url : `image-set(${url} ${file.density}x)`;
      });
  }
  return result;
}
