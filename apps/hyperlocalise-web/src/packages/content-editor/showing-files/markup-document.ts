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

/** Text with one look. A placeholder stands for something the app or the page puts in. */
export type DocumentText = {
  text: string;
  isBold?: boolean;
  isItalic?: boolean;
  isUnderlined?: boolean;
  isCode?: boolean;
  isPlaceholder?: boolean;
};

/** One thing to read, from top to bottom. */
export type DocumentBlock = {
  content:
    | { kind: "heading"; level: number; text: DocumentText[] }
    | { kind: "paragraph"; text: DocumentText[] }
    | { kind: "item"; depth: number; marker: string; text: DocumentText[] }
    | { kind: "row"; isHeader: boolean; cells: DocumentText[][] }
    /** The name of a file inside the file. */
    | { kind: "file"; name: string };
  /** The name of the text in the file, when its tag does not say what it looks like. */
  label?: string;
  isUntranslated?: boolean;
};

type Look = Omit<DocumentText, "text" | "isPlaceholder">;

const BOLD: Look = { isBold: true };
const ITALIC: Look = { isItalic: true };
const UNDERLINED: Look = { isUnderlined: true };
const CODE: Look = { isCode: true };

/** Tags inside a line of text, in HTML, DITA and DocBook. */
const INLINE_LOOKS: Record<string, Look> = {
  b: BOLD,
  strong: BOLD,
  bold: BOLD,
  uicontrol: BOLD,
  guibutton: BOLD,
  guilabel: BOLD,
  i: ITALIC,
  em: ITALIC,
  italic: ITALIC,
  emphasis: ITALIC,
  cite: ITALIC,
  u: UNDERLINED,
  a: UNDERLINED,
  link: UNDERLINED,
  ulink: UNDERLINED,
  xref: UNDERLINED,
  code: CODE,
  codeph: CODE,
  kbd: CODE,
  literal: CODE,
  filepath: CODE,
  span: {},
  font: {},
  ph: {},
  sub: {},
  sup: {},
  small: {},
  mark: {},
};
const LINE_BREAKS = new Set(["br", "linebreak"]);
const PICTURES = new Set(["img", "image", "imagedata"]);
const LISTS = new Set(["ul", "ol", "sl", "steps", "itemizedlist", "orderedlist"]);
const NUMBERED_LISTS = new Set(["ol", "steps", "orderedlist"]);
const ITEMS = new Set(["li", "listitem", "step", "sli"]);
const ROWS = new Set(["tr", "row", "strow", "sthead"]);
const CELLS = new Set(["td", "th", "entry", "stentry"]);
const TITLES = new Set(["title", "heading", "headline"]);
/** Tags whose look is that of a plain paragraph, so their name says nothing to a reader. */
const PARAGRAPHS = new Set([
  "p",
  "para",
  "simpara",
  "paragraph",
  "shortdesc",
  "blockquote",
  "div",
  "body",
  "html",
  "cmd",
  "info",
  "note",
  "section",
  "article",
  "context",
  "conbody",
  "taskbody",
  "refbody",
]);
const PREFORMATTED = new Set(["pre", "codeblock", "programlisting", "screen"]);
/** Settings and notes for tools and translators. */
const HIDDEN = new Set(["script", "style", "resheader", "schema", "comment", "metadata"]);

/** Tags typed as text, as a CMS exports them. */
const HTML_TAG =
  /<\/?(?:p|br|b|i|u|a|em|strong|span|div|ul|ol|li|h[1-6]|code|table|tr|td|th|img|sup|sub|small)(?:\s[^<>]*)?\/?>/i;

const nameOf = (element: Element) => element.localName.toLowerCase();

function headingLevel(name: string) {
  return /^h[1-6]$/.test(name) ? Number(name[1]) : null;
}

function isText(node: Node): node is Text {
  // Text or CDATA.
  return node.nodeType === 3 || node.nodeType === 4;
}

const isElement = (node: Node): node is Element => node.nodeType === 1;

function hasOwnText(element: Element) {
  return Array.from(element.childNodes).some(
    (node) => isText(node) && (node.nodeValue ?? "").trim() !== "",
  );
}

/** Joins neighbours with the same look and drops the spaces that only lay out the file. */
function tidy(parts: DocumentText[], keepSpaces: boolean): DocumentText[] {
  const joined: DocumentText[] = [];
  for (const part of parts) {
    let text = part.text;
    if (!keepSpaces && !part.isPlaceholder) {
      const last = joined.at(-1);
      if (!last || (!last.isPlaceholder && /\s$/.test(last.text))) text = text.replace(/^\s+/, "");
    }
    if (text === "") continue;
    const last = joined.at(-1);
    if (
      last &&
      !last.isPlaceholder &&
      !part.isPlaceholder &&
      last.isBold === part.isBold &&
      last.isItalic === part.isItalic &&
      last.isUnderlined === part.isUnderlined &&
      last.isCode === part.isCode
    ) {
      last.text += text;
    } else {
      joined.push({ ...part, text });
    }
  }
  const last = joined.at(-1);
  if (last && !last.isPlaceholder) {
    last.text = last.text.trimEnd();
    if (last.text === "") joined.pop();
  }
  return joined;
}

const PLACEHOLDER_START = "\uE000";
const PLACEHOLDER_END = "\uE001";
const PLACEHOLDER_MARK = /\uE000(\d+)\uE001/;

type WalkState = {
  blocks: DocumentBlock[];
  /** Tags with no look of their own show their name above their text. */
  hasLabels: boolean;
  /** Text escaped as Android and iOS do. */
  isAndroid: boolean;
  placeholders: DocumentText[];
};

type WalkPlace = {
  level: number;
  listDepth: number;
  label?: string;
  /** Taken by the first text of a list item. */
  marker: { text: string } | null;
};

function pushText(
  state: WalkState,
  place: WalkPlace,
  parts: DocumentText[],
  heading: number | null,
  keepSpaces = false,
) {
  const text = tidy(parts, keepSpaces);
  if (text.length === 0) return;
  const label = place.label;
  if (heading !== null) {
    state.blocks.push({ content: { kind: "heading", level: heading, text }, label });
  } else if (place.listDepth > 0) {
    const marker = place.marker?.text ?? "";
    if (place.marker) place.marker.text = "";
    state.blocks.push({ content: { kind: "item", depth: place.listDepth, marker, text }, label });
  } else {
    state.blocks.push({ content: { kind: "paragraph", text }, label });
  }
}

/** Splits text at the marks that stand for placeholders. */
function textParts(value: string, look: Look, state: WalkState): DocumentText[] {
  return value.split(/(\uE000\d+\uE001)/).flatMap((piece): DocumentText[] => {
    const mark = PLACEHOLDER_MARK.exec(piece);
    if (mark) return [state.placeholders[Number(mark[1])]!];
    return piece === "" ? [] : [{ ...look, text: piece }];
  });
}

function isInline(element: Element, isInText: boolean): boolean {
  const name = nameOf(element);
  if (LINE_BREAKS.has(name) || PICTURES.has(name)) return true;
  if (name in INLINE_LOOKS) return true;
  if (LISTS.has(name) || ROWS.has(name) || PARAGRAPHS.has(name) || headingLevel(name)) return false;
  // An unknown tag in the middle of a sentence.
  return isInText && name !== "table" && name !== "tgroup";
}

function inlineParts(
  node: Node,
  look: Look,
  state: WalkState,
  keepSpaces: boolean,
): DocumentText[] {
  if (isText(node)) {
    let value = node.nodeValue ?? "";
    if (!keepSpaces) value = value.replace(/\s+/g, " ");
    if (state.isAndroid) value = unescapeAndroid(value);
    return textParts(value, look, state);
  }
  if (!isElement(node)) return [];
  const name = nameOf(node);
  if (HIDDEN.has(name)) return [];
  if (LINE_BREAKS.has(name)) return [{ ...look, text: "\n" }];
  if (PICTURES.has(name)) {
    const alt = node.getAttribute("alt");
    return alt ? [{ ...look, ...ITALIC, text: alt }] : [];
  }
  const ownLook = { ...look, ...INLINE_LOOKS[name] };
  return Array.from(node.childNodes).flatMap((child) =>
    inlineParts(child, ownLook, state, keepSpaces),
  );
}

function unescapeAndroid(value: string) {
  const isQuoted = value.length > 1 && value.startsWith('"') && value.endsWith('"');
  return (isQuoted ? value.slice(1, -1) : value).replace(
    /\\(?:u([0-9a-f]{4})|(.))/gi,
    (_, code: string | undefined, sign: string | undefined) => {
      if (code) return String.fromCharCode(Number.parseInt(code, 16));
      return sign === "n" ? "\n" : sign === "t" ? "\t" : (sign ?? "");
    },
  );
}

/** The name that the file gives this text. */
function ownLabel(element: Element): string {
  const name =
    element.getAttribute("name") ?? element.getAttribute("key") ?? element.getAttribute("id");
  const quantity = element.getAttribute("quantity");
  return name || quantity || element.localName;
}

function labelFor(element: Element, place: WalkPlace, state: WalkState): string | undefined {
  if (!state.hasLabels) return undefined;
  const name = nameOf(element);
  const isPlain =
    PARAGRAPHS.has(name) ||
    TITLES.has(name) ||
    PREFORMATTED.has(name) ||
    ITEMS.has(name) ||
    headingLevel(name) !== null;
  if (isPlain) return undefined;
  if (name === "value" || name === "item") {
    const quantity = element.getAttribute("quantity");
    return [place.label, quantity].filter(Boolean).join(" · ") || ownLabel(element);
  }
  return ownLabel(element);
}

function walk(element: Element, place: WalkPlace, state: WalkState) {
  const name = nameOf(element);
  if (HIDDEN.has(name)) return;

  if (ROWS.has(name)) {
    const cells = Array.from(element.children).filter((child) => CELLS.has(nameOf(child)));
    if (cells.length > 0) {
      const texts = cells.map((cell) => tidy(inlineParts(cell, {}, state, false), false));
      if (texts.some((text) => text.length > 0)) {
        const isHeader =
          name === "sthead" ||
          nameOf(element.parentElement ?? element) === "thead" ||
          cells.every((cell) => nameOf(cell) === "th");
        state.blocks.push({ content: { kind: "row", isHeader, cells: texts } });
      }
      return;
    }
  }

  const label = labelFor(element, place, state);
  const isTextElement = hasOwnText(element);

  // Text that holds HTML as text, such as a CDATA section.
  if (isTextElement && element.children.length === 0 && HTML_TAG.test(element.textContent ?? "")) {
    walkHtml(element.textContent ?? "", { ...place, label }, state);
    return;
  }

  const keepSpaces =
    PREFORMATTED.has(name) || element.getAttributeNS(XML_NAMESPACE, "space") === "preserve";
  const isTitle = TITLES.has(name) && element.children.length === 0;
  const heading = headingLevel(name) ?? (isTitle ? Math.min(place.level, 6) : null);
  const inside: WalkPlace = {
    ...place,
    label,
    level:
      !isTitle && Array.from(element.children).some((child) => TITLES.has(nameOf(child)))
        ? place.level + 1
        : place.level,
    listDepth: place.listDepth + (LISTS.has(name) ? 1 : 0),
  };
  // A container has no text of its own to put its name on, except where its parts have no names.
  if (!isTextElement && state.hasLabels) {
    const hasName = element.hasAttribute("name") || element.hasAttribute("key");
    inside.label = hasName ? ownLabel(element) : undefined;
  }

  let line: DocumentText[] = [];
  const endLine = () => {
    pushText(state, inside, line, heading, keepSpaces);
    line = [];
  };
  let itemNumber = 0;
  const look = PREFORMATTED.has(name) ? CODE : {};
  for (const child of element.childNodes) {
    if (isText(child)) {
      line.push(...inlineParts(child, look, state, keepSpaces));
    } else if (isElement(child)) {
      if (isInline(child, isTextElement)) {
        line.push(...inlineParts(child, look, state, keepSpaces));
        continue;
      }
      endLine();
      if (ITEMS.has(nameOf(child)) && inside.listDepth > 0) {
        itemNumber += 1;
        const marker = { text: NUMBERED_LISTS.has(name) ? `${itemNumber}.` : "•" };
        walk(child, { ...inside, label: undefined, marker }, state);
      } else {
        walk(child, inside, state);
      }
    }
  }
  endLine();
}

const XML_NAMESPACE = "http://www.w3.org/XML/1998/namespace";

function walkHtml(html: string, place: WalkPlace, state: WalkState) {
  // Nothing in a document made this way runs, loads or is shown.
  const body = new DOMParser().parseFromString(html, "text/html").body;
  const before = state.blocks.length;
  walk(body, place, { ...state, hasLabels: false, isAndroid: false });
  const first = state.blocks[before];
  if (first && place.label) first.label = place.label;
}

const newState = (options: Partial<WalkState> = {}): WalkState => ({
  blocks: [],
  hasLabels: false,
  isAndroid: false,
  placeholders: [],
  ...options,
});

const START: WalkPlace = { level: 1, listDepth: 0, marker: null };

function xmlBlocks(root: Element): DocumentBlock[] {
  const state = newState({ hasLabels: true, isAndroid: nameOf(root) === "resources" });
  walk(root, { ...START, level: 0 }, state);
  return state.blocks;
}

const childrenNamed = (element: Element, name: string) =>
  Array.from(element.children).filter((child) => child.localName === name);

/** What an XLIFF code stands for, by its own words or by the tag it holds. */
function codeLook(code: Element): Look | "break" | null {
  const type = [
    code.getAttribute("ctype"),
    code.getAttribute("subType"),
    code.getAttribute("type"),
    code.getAttribute("equiv-text"),
    code.textContent,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  if (/\b(?:lb|x-html-br|x-br)\b|<br\b/.test(type)) return "break";
  if (/\b(?:bold|xlf:b|x-html-(?:b|strong)|x-(?:b|strong))\b|<(?:b|strong)\b/.test(type))
    return BOLD;
  if (/\b(?:italics?|xlf:i|x-html-(?:i|em)|x-(?:i|em))\b|<(?:i|em)\b/.test(type)) return ITALIC;
  if (/\b(?:underlined?|xlf:u|link|x-html-[ua]|x-[ua])\b|<[ua]\b/.test(type)) return UNDERLINED;
  if (/\bx-html-code\b|<code\b/.test(type)) return CODE;
  return null;
}

/** The text of a `<source>` or `<target>`. */
function xliffParts(content: Element): DocumentText[] {
  const parts: DocumentText[] = [];
  const open = new Map<string, Look>();

  const visit = (node: Node, look: Look) => {
    if (isText(node)) {
      const current = Object.assign({}, look, ...open.values()) as Look;
      const text = node.nodeValue ?? "";
      if (text !== "") parts.push({ ...current, text });
      return;
    }
    if (!isElement(node)) return;
    const visitChildren = (childLook: Look) =>
      node.childNodes.forEach((child) => visit(child, childLook));
    const pair =
      node.getAttribute("startRef") ?? node.getAttribute("rid") ?? node.getAttribute("id") ?? "";
    switch (node.localName) {
      case "g":
      case "pc": {
        const own = codeLook(withoutText(node));
        visitChildren(own && own !== "break" ? { ...look, ...own } : look);
        return;
      }
      case "bpt":
      case "bx":
      case "sc": {
        const own = codeLook(node);
        if (own && own !== "break") open.set(pair, own);
        return;
      }
      case "ept":
      case "ex":
      case "ec":
        open.delete(pair);
        return;
      case "x":
      case "ph":
      case "it": {
        const own = codeLook(node);
        if (own === "break") {
          parts.push({ ...look, text: "\n" });
          return;
        }
        // A lone tag is formatting, not something that is put in.
        if (/^\s*<\/?[a-z][^<>]*>\s*$/i.test(node.textContent ?? "")) return;
        const text =
          node.getAttribute("equiv-text") ||
          node.getAttribute("disp") ||
          node.getAttribute("equiv") ||
          node.textContent?.trim() ||
          node.getAttribute("id");
        if (text) parts.push({ text, isPlaceholder: true });
        return;
      }
      default:
        visitChildren(look);
    }
  };
  content.childNodes.forEach((child) => visit(child, {}));
  return parts;
}

/** The words inside a pair of tags say nothing about the pair. */
const withoutText = (element: Element) => element.cloneNode(false) as Element;

/** Whether a unit is a heading or a list item, from the tag it came from. */
function unitTag(unit: Element): string | null {
  const type = /^x-(?:html-)?(h[1-6]|li)$/i.exec(unit.getAttribute("restype") ?? "");
  if (type) return type[1]!.toLowerCase();
  const name = unit.getAttribute("resname") ?? unit.getAttribute("name") ?? unit.getAttribute("id");
  return /(?:^|[./>])(h[1-6]|li)(?=$|[.:/[>\d])/i.exec(name ?? "")?.[1]!.toLowerCase() ?? null;
}

function pushUnit(unit: Element, role: "source" | "target", blocks: DocumentBlock[]) {
  const segments = Array.from(unit.children).filter((child) =>
    ["segment", "ignorable"].includes(child.localName),
  );
  // XLIFF 2 cuts a unit into segments; before that, the unit held its text itself.
  const holders = segments.length > 0 ? segments : [unit];
  let isUntranslated = false;
  const parts = holders.flatMap((holder) => {
    const source = childrenNamed(holder, "source")[0];
    const target = childrenNamed(holder, "target")[0];
    if (role === "source") return source ? xliffParts(source) : [];
    const translated = target ? xliffParts(target) : [];
    if (translated.length > 0) return translated;
    const original = source ? xliffParts(source) : [];
    if (holder.localName !== "ignorable" && original.some((part) => part.text.trim() !== "")) {
      isUntranslated = true;
    }
    return original;
  });
  if (parts.length === 0) return;

  const state = newState();
  const tag = unitTag(unit);
  const plain = parts.map((part) => (part.isPlaceholder ? "" : part.text)).join("");
  if (HTML_TAG.test(plain)) {
    const html = parts
      .map((part) => {
        if (!part.isPlaceholder) return part.text;
        state.placeholders.push(part);
        return `${PLACEHOLDER_START}${state.placeholders.length - 1}${PLACEHOLDER_END}`;
      })
      .join("");
    walkHtml(html, START, state);
  } else {
    pushText(
      state,
      tag === "li" ? { ...START, listDepth: 1, marker: { text: "•" } } : START,
      parts,
      tag === "li" || tag === null ? null : headingLevel(tag),
    );
  }
  if (isUntranslated && state.blocks[0]) state.blocks[0].isUntranslated = true;
  blocks.push(...state.blocks);
}

function xliffBlocks(root: Element, role: "source" | "target"): DocumentBlock[] {
  const blocks: DocumentBlock[] = [];
  const files = Array.from(root.getElementsByTagName("*")).filter(
    (element) => element.localName === "file",
  );
  for (const file of files) {
    const name = file.getAttribute("original") ?? file.getAttribute("id");
    const fileBlocks: DocumentBlock[] = [];
    for (const element of file.getElementsByTagName("*")) {
      if (element.localName === "trans-unit" || element.localName === "unit") {
        pushUnit(element, role, fileBlocks);
      }
    }
    if (fileBlocks.length === 0) continue;
    if (files.length > 1 && name) blocks.push({ content: { kind: "file", name } });
    blocks.push(...fileBlocks);
  }
  return blocks;
}

/**
 * What a reader sees of an XML or XLIFF file: headings, paragraphs, lists and tables instead of
 * tags. An XLIFF file holds both languages: `role` says which to read, and a text with no
 * translation shows its source. Answers null when the file can't be read, or holds no text.
 */
export function readMarkupDocument(
  text: string,
  role: "source" | "target",
): DocumentBlock[] | null {
  // The decoded text no longer has the encoding that the file names.
  const xml = text.replace(/^\uFEFF?\s*<\?xml[^>]*\?>/, "");
  const root = new DOMParser().parseFromString(xml, "application/xml").documentElement;
  if (!root || root.localName === "parsererror" || root.querySelector("parsererror")) return null;
  const blocks = root.localName === "xliff" ? xliffBlocks(root, role) : xmlBlocks(root);
  return blocks.length > 0 ? blocks : null;
}
