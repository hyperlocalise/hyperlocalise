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
import { unescapeHtml } from "@/lib/projects/files/html-copy-source";
import { HTML_TAG_PATTERN } from "@/lib/projects/files/html-ingest-entries";

import { notionPageIdFromUrl } from "./page-id";

/**
 * Reads Notion's flavor of Markdown (`markdown_version=v2`) into the pieces of text people
 * translate and everything around them. Translations go back into the same places, so the rest of a
 * page stays as Notion wrote it.
 */

export type NotionTextKind = "p" | "h1" | "h2" | "h3" | "h4" | "li" | "td" | "blockquote";

export type NotionTextPiece = { type: "text"; kind: NotionTextKind; start: number; end: number };

type NotionMediaPiece = {
  type: "media";
  media: NotionMediaKind;
  url: string;
  start: number;
  end: number;
  caption: { start: number; end: number };
};

type NotionPagePiece = {
  type: "page" | "database";
  url: string;
  title: string;
  start: number;
  end: number;
};

type NotionPiece =
  | NotionTextPiece
  | NotionMediaPiece
  | NotionPagePiece
  /** A block that the API can read but not write. */
  | { type: "unsupported"; name: string; start: number; end: number }
  /** A tag whose content is copied without the tag. */
  | { type: "wrapper"; start: number; end: number }
  | { type: "other"; mark: string; start: number; end: number };

export const NOTION_MEDIA_KINDS = ["image", "file", "pdf", "audio", "video"] as const;

export type NotionMediaKind = (typeof NOTION_MEDIA_KINDS)[number];

const TAG = /^<(\/?)([a-z][a-z0-9_-]*)((?:\s+[a-z][a-z0-9_-]*(?:="[^"]*")?)*)\s*(\/?)>/;
const ATTRIBUTE = /([a-z][a-z0-9_-]*)(?:="([^"]*)")?/g;
const FENCE = /^(`{3,}|~{3,})/;
const TABLE_RULE = /^\|(?:\s*:?-+:?\s*\|)+\s*$/;
const LINE_MARK = /^(?:(#{1,6})[ \t]+|([-*+]|\d+[.)])[ \t]+(?:\[[ xX]\][ \t]+)?|(>)[ \t]?)/;
const RULE = /^(?:-{3,}|\*{3,}|_{3,})[ \t]*$/;
const INLINE_MATH = /^\$(?![\s$])(?:\\.|[^$\\\n])*?(?<!\s)\$(?!\d)/;

const INLINE_TAGS = new Set([
  "b",
  "i",
  "s",
  "u",
  "span",
  "br",
  "mention",
  "mention-page",
  "mention-database",
  "mention-user",
  "mention-date",
  "date",
]);

/** Blocks that hold text of their own, and what that text is. */
const TEXT_TAGS: Record<string, NotionTextKind> = {
  h1: "h1",
  h2: "h2",
  h3: "h3",
  h4: "h4",
  li: "li",
  todo: "li",
  td: "td",
  th: "td",
  quote: "blockquote",
};

const CONTAINER_TAGS = new Set([
  ...Object.keys(TEXT_TAGS),
  "p",
  "ul",
  "ol",
  "toggle",
  "details",
  "summary",
  "callout",
  "columns",
  "column",
  "table",
  "thead",
  "tbody",
  "tr",
  "colgroup",
  "col",
  "bookmark",
  "embed",
  "table-of-contents",
  "table_of_contents",
]);

const WRAPPER_TAGS = new Set([
  "synced-block",
  "synced-block-reference",
  "synced_block",
  "synced_block_reference",
]);

const MEDIA_TAGS: ReadonlySet<string> = new Set(NOTION_MEDIA_KINDS);

function attributesOf(source: string): Record<string, string> {
  return Object.fromEntries(
    [...source.matchAll(ATTRIBUTE)].map(([, name, value]) => [name, unescapeHtml(value ?? "")]),
  );
}

/** Length of the code span that starts `source`, or 0. */
function codeSpanLength(source: string): number {
  const ticks = /^`+/.exec(source)?.[0] ?? "";
  if (!ticks) return 0;
  const end = source.indexOf(ticks, ticks.length);
  return end < 0 || source.slice(0, end).includes("\n\n") ? 0 : end + ticks.length;
}

/** The parts of `[text](address)` or `![text](address)` at the start of `source`. */
function readLink(source: string): { textEnd: number; address: string; length: number } | null {
  const open = source.startsWith("!") ? 2 : 1;
  let depth = 1;
  let index = open;
  for (; index < source.length && depth > 0; index += 1) {
    const char = source[index];
    if (char === "\\") index += 1;
    else if (char === "`") index += Math.max(codeSpanLength(source.slice(index)), 1) - 1;
    else if (char === "[") depth += 1;
    else if (char === "]") depth -= 1;
  }
  if (depth > 0 || source[index] !== "(") return null;
  const textEnd = index - 1;
  depth = 1;
  let end = index + 1;
  for (; end < source.length && depth > 0; end += 1) {
    const char = source[end];
    if (char === "\n") return null;
    if (char === "\\") end += 1;
    else if (char === "(") depth += 1;
    else if (char === ")") depth -= 1;
  }
  if (depth > 0) return null;
  return { textEnd, address: source.slice(index + 1, end - 1), length: end };
}

function readPieces(markdown: string): NotionPiece[] {
  const pieces: NotionPiece[] = [];
  let index = 0;
  let textStart = -1;
  let kind: NotionTextKind = "p";

  const mark = (name: string, start: number, end: number) =>
    pieces.push({ type: "other", mark: name, start, end });

  const endText = (end: number) => {
    if (textStart >= 0) {
      const raw = markdown.slice(textStart, end);
      const start = textStart + raw.length - raw.trimStart().length;
      const trimmed = raw.trim();
      if (trimmed) pieces.push({ type: "text", kind, start, end: start + trimmed.length });
    }
    textStart = -1;
  };

  const lineEnd = (from: number) => {
    const end = markdown.indexOf("\n", from);
    return end < 0 ? markdown.length : end;
  };

  /** Code and equations of their own are copied as they are. */
  const skipBlock = (closes: (line: string) => boolean, name: string) => {
    const start = index;
    index = lineEnd(index) + 1;
    while (index < markdown.length) {
      const end = lineEnd(index);
      const line = markdown.slice(index, end).trim();
      index = end + 1;
      if (closes(line)) break;
    }
    index = Math.min(index, markdown.length);
    mark(name, start, index);
  };

  const readTableRow = () => {
    const end = lineEnd(index);
    if (TABLE_RULE.test(markdown.slice(index, end))) {
      mark("table-rule", index, end);
      index = end;
      return;
    }
    mark("table-row", index, index + 1);
    kind = "td";
    index += 1;
    textStart = index;
    for (; index < end; index += 1) {
      if (markdown[index] === "\\") index += 1;
      else if (markdown[index] === "|") {
        endText(index);
        mark("cell", index, index + 1);
        textStart = index + 1;
      }
    }
    index = end;
    endText(end);
  };

  const startLine = () => {
    kind = "p";
    while (markdown[index] === " " || markdown[index] === "\t") index += 1;
    const line = markdown.slice(index, lineEnd(index));
    const fence = FENCE.exec(line)?.[1];
    if (fence) {
      skipBlock(
        (next) => next.length >= fence.length && next.split("").every((char) => char === fence[0]),
        "code",
      );
      return;
    }
    if (line.startsWith("$$")) {
      if (/\$\$\s*$/.test(line.slice(2))) {
        mark("equation", index, index + line.length);
        index += line.length;
      } else {
        skipBlock((next) => next.endsWith("$$"), "equation");
      }
      return;
    }
    if (RULE.test(line)) {
      mark("rule", index, index + line.length);
      index += line.length;
      return;
    }
    for (;;) {
      const [found, heading, , quote] = LINE_MARK.exec(markdown.slice(index, lineEnd(index))) ?? [];
      if (!found) break;
      kind = heading
        ? (`h${Math.min(heading.length, 4)}` as NotionTextKind)
        : quote
          ? "blockquote"
          : "li";
      mark(`${kind}${found.includes("[x]") ? "-done" : ""}`, index, index + found.length);
      index += found.length;
      if (heading) break;
    }
    if (markdown[index] === "|") readTableRow();
  };

  /** Skips to the end of a tag whose content is not read. Returns where that content ends. */
  const closeOf = (name: string, from: number) => {
    const closing = `</${name}>`;
    const end = markdown.indexOf(closing, from);
    return end < 0
      ? { contentEnd: from, end: from }
      : { contentEnd: end, end: end + closing.length };
  };

  const readTag = (match: RegExpExecArray): boolean => {
    const [raw, closing, name = "", attributeText = "", selfClosing] = match;
    if (INLINE_TAGS.has(name)) return false;
    const start = index;
    const after = index + raw.length;
    if (name === "page" || name === "database") {
      endText(start);
      const { contentEnd, end } =
        closing || selfClosing ? { contentEnd: after, end: after } : closeOf(name, after);
      const { url = "" } = attributesOf(attributeText);
      const title = plainText(inlineToHtml(markdown.slice(after, contentEnd).trim()));
      pieces.push({ type: name, url, title, start, end });
      index = end;
      return true;
    }
    if (MEDIA_TAGS.has(name)) {
      endText(start);
      const { contentEnd, end } =
        closing || selfClosing ? { contentEnd: after, end: after } : closeOf(name, after);
      const attributes = attributesOf(attributeText);
      pieces.push({
        type: "media",
        media: name as NotionMediaKind,
        url: attributes.source ?? attributes.src ?? "",
        start,
        end,
        caption: { start: after, end: contentEnd },
      });
      index = end;
      return true;
    }
    if (WRAPPER_TAGS.has(name)) {
      endText(start);
      pieces.push({ type: "wrapper", start, end: after });
      index = after;
      return true;
    }
    if (CONTAINER_TAGS.has(name)) {
      endText(start);
      const { checked } = attributesOf(attributeText);
      const done = checked !== undefined && checked !== "false" ? "-done" : "";
      mark(`${closing}${name}${done}`, start, after);
      kind = closing ? "p" : (TEXT_TAGS[name] ?? "p");
      index = after;
      return true;
    }
    // Anything else that Notion writes without an escape is a block that can't be written back.
    endText(start);
    const { end } = closing || selfClosing ? { end: after } : closeOf(name, after);
    pieces.push({ type: "unsupported", name: name.replaceAll("_", "-"), start, end });
    index = end;
    return true;
  };

  startLine();
  while (index < markdown.length) {
    const rest = markdown.slice(index);
    const char = rest[0];
    if (char === "\n") {
      endText(index);
      index += 1;
      startLine();
      continue;
    }
    if (char === "<") {
      const tag = TAG.exec(rest);
      if (tag && readTag(tag)) continue;
    }
    if (char === "!" && rest[1] === "[" && textStart < 0) {
      const image = readLink(rest);
      if (image) {
        const start = index;
        index += image.length;
        pieces.push({
          type: "media",
          media: "image",
          url: image.address,
          start,
          end: index,
          caption: { start: start + 2, end: start + image.textEnd },
        });
        continue;
      }
    }
    if (textStart < 0 && !/\s/.test(char!)) textStart = index;
    if (char === "\\") {
      // A backslash also ends a line without ending its paragraph.
      index += 2;
    } else if (char === "`") {
      index += Math.max(codeSpanLength(rest), 1);
    } else if (char === "$") {
      index += INLINE_MATH.exec(rest)?.[0].length ?? 1;
    } else {
      index += 1;
    }
  }
  endText(markdown.length);
  return pieces;
}

const EMPHASIS = {
  "**": "strong",
  "*": "em",
  "~~": "s",
} as const;

/** Notion's own inline tags, and the HTML that stands for them. */
const INLINE_ELEMENTS: Record<string, string> = { b: "strong", i: "em", s: "s", u: "u" };
const NOTION_ELEMENTS: Record<string, string> = { strong: "b", em: "i", s: "s", u: "u" };

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** Something that is copied as Notion wrote it. `text` is what people see of it. */
function copiedElement(source: string, text: string): string {
  return `<span data-notion="${escapeHtml(source)}">${escapeHtml(text)}</span>`;
}

function plainText(html: string): string {
  return unescapeHtml(html.replace(/<br[^>]*>/g, " ").replace(HTML_TAG_PATTERN, "")).trim();
}

/** The text of one piece as HTML, with everything that isn't text in tags. */
export function inlineToHtml(source: string): string {
  return convertInline(source, true) ?? convertInline(source, false) ?? escapeHtml(source);
}

/** Null when the emphasis marks don't close in order: `pairs` off then copies each as it is. */
function convertInline(source: string, pairs: boolean): string | null {
  const open: string[] = [];
  let out = "";
  let index = 0;

  const toggle = (element: string) => {
    if (open.at(-1) === element) {
      open.pop();
      out += `</${element}>`;
      return true;
    }
    if (open.includes(element)) return false;
    open.push(element);
    out += `<${element}>`;
    return true;
  };

  const emphasis = (): number | null => {
    const run = /^(\*{1,3}|~~|_)/.exec(source.slice(index))?.[0];
    if (!run) return null;
    const before = source[index - 1] ?? " ";
    const after = source[index + run.length] ?? " ";
    if (/\s/.test(before) && /\s/.test(after)) return null;
    // Between letters an underscore is part of a name.
    if (run === "_" && /[\p{L}\p{N}]/u.test(before) && /[\p{L}\p{N}]/u.test(after)) return null;
    if (!pairs) {
      out += copiedElement(run, "");
      return run.length;
    }
    let left = run.replaceAll("_", "*");
    while (left) {
      const top = open.at(-1);
      const mark =
        left === "~~"
          ? "~~"
          : left.length >= 2 && !(top === "em" && left.length === 3)
            ? "**"
            : "*";
      if (!toggle(EMPHASIS[mark])) return -1;
      left = left.slice(mark.length);
    }
    return run.length;
  };

  while (index < source.length) {
    const rest = source.slice(index);
    const char = rest[0]!;
    if (char === "\\") {
      const lineBreak = /^\\\n[ \t]*/.exec(rest);
      if (lineBreak) {
        out += "<br>";
        index += lineBreak[0].length;
      } else {
        out += escapeHtml(rest[1] ?? "\\");
        index += 2;
      }
      continue;
    }
    if (char === "`") {
      const length = codeSpanLength(rest);
      if (length > 0) {
        const ticks = /^`+/.exec(rest)![0].length;
        out += `<code>${escapeHtml(rest.slice(ticks, length - ticks).trim())}</code>`;
        index += length;
        continue;
      }
    }
    if (char === "$") {
      const math = INLINE_MATH.exec(rest)?.[0];
      if (math) {
        out += copiedElement(math, math.replaceAll(/^\$`?|`?\$$/g, ""));
        index += math.length;
        continue;
      }
    }
    if (char === "[" || (char === "!" && rest[1] === "[")) {
      const link = readLink(rest);
      if (link) {
        const image = char === "!";
        const text = rest.slice(image ? 2 : 1, link.textEnd);
        const inner = convertInline(text, pairs);
        if (inner === null) return null;
        out += image
          ? copiedElement(rest.slice(0, link.length), plainText(inner))
          : `<a href="${escapeHtml(link.address)}">${inner}</a>`;
        index += link.length;
        continue;
      }
    }
    if (char === "<") {
      const tag = TAG.exec(rest);
      const [raw = "", closing, name = "", , selfClosing] = tag ?? [];
      if (tag && INLINE_TAGS.has(name)) {
        if (name === "br") {
          out += "<br>";
          index += raw.length;
          continue;
        }
        const element = INLINE_ELEMENTS[name];
        if (element) {
          out += `<${closing}${element}>`;
          index += raw.length;
          continue;
        }
        if (name === "span") {
          out += closing ? "</span>" : `<span data-notion-style="${escapeHtml(raw)}">`;
          index += raw.length;
          continue;
        }
        const end = selfClosing ? -1 : rest.indexOf(`</${name}>`);
        const whole = end < 0 ? raw : rest.slice(0, end + name.length + 3);
        const label = end < 0 ? "" : unescapeHtml(rest.slice(raw.length, end));
        const { start = "" } = attributesOf(tag[3] ?? "");
        out += copiedElement(whole, label || start);
        index += whole.length;
        continue;
      }
      const address = /^<(https?:[^\s>]+|mailto:[^\s>]+)>/.exec(rest);
      if (address) {
        out += copiedElement(address[0], address[1]!);
        index += address[0].length;
        continue;
      }
    }
    if (char === "&") {
      const entity = /^&(?:[a-z][a-z0-9]*|#\d+|#x[0-9a-f]+);/i.exec(rest)?.[0];
      if (entity) {
        out += entity;
        index += entity.length;
        continue;
      }
    }
    const marks = emphasis();
    if (marks === -1) return null;
    if (marks !== null) {
      index += marks;
      continue;
    }
    out += char === "\n" ? " " : escapeHtml(char);
    index += 1;
  }
  return open.length > 0 ? null : out;
}

function escapeMarkdown(text: string): string {
  return text
    .replaceAll(/[\\`*_~$[\]<>|]/g, String.raw`\$&`)
    .replaceAll(/&(?=[a-z][a-z0-9]*;|#\d+;|#x[0-9a-f]+;)/gi, "&amp;");
}

function codeSpan(text: string, kind: NotionTextKind): string {
  const longest = Math.max(0, ...[...text.matchAll(/`+/g)].map(([run]) => run.length));
  const ticks = "`".repeat(longest + 1);
  const pad = text.startsWith("`") || text.endsWith("`") ? " " : "";
  const content = kind === "td" ? text.replaceAll("|", String.raw`\|`) : text;
  return `${ticks}${pad}${content}${pad}${ticks}`;
}

/** Points links and mentions of a page at another one. */
export type NotionLinkMap = (address: string) => string;

const keepLinks: NotionLinkMap = (address) => address;

/** A tag Notion wrote, with the page it points at replaced. */
function mapCopied(source: string, mapLink: NotionLinkMap): string {
  return source.replace(/(\surl=")([^"]*)(")/, (_, before: string, url: string, after: string) => {
    return `${before}${escapeHtml(mapLink(unescapeHtml(url)))}${after}`;
  });
}

/** Turns a translated piece back into Notion's Markdown. */
export function htmlToInline(
  html: string,
  kind: NotionTextKind,
  mapLink: NotionLinkMap = keepLinks,
): string {
  let out = "";
  let last = 0;
  let code: string | null = null;
  /** Set inside an element that is copied, whose text is only shown to people. */
  let copied = false;
  const links: string[] = [];
  const spans: boolean[] = [];

  const text = (raw: string) => {
    const value = unescapeHtml(raw).replaceAll(/\s*\n\s*/g, " ");
    if (code !== null) code += value;
    else if (!copied) out += escapeMarkdown(value);
  };

  for (const match of html.matchAll(HTML_TAG_PATTERN)) {
    text(html.slice(last, match.index));
    last = match.index + match[0].length;
    const [, closing, name = ""] = /^<(\/?)([a-z0-9]+)/i.exec(match[0]) ?? [];
    const attribute = (key: string) =>
      unescapeHtml(new RegExp(`\\s${key}="([^"]*)"`).exec(match[0])?.[1] ?? "");
    if (name === "span") {
      if (closing) {
        const wasCopied = spans.pop();
        if (wasCopied) copied = false;
        else out += "</span>";
        continue;
      }
      const source = attribute("data-notion");
      spans.push(Boolean(source));
      copied = Boolean(source);
      out += source ? mapCopied(source, mapLink) : attribute("data-notion-style");
    } else if (name === "code") {
      if (closing) out += codeSpan(code ?? "", kind);
      code = closing ? null : "";
    } else if (name === "a") {
      if (closing) out += `](${links.pop() ?? ""})`;
      else {
        links.push(mapLink(attribute("href")));
        out += "[";
      }
    } else if (name === "br") {
      out += kind === "td" ? "<br />" : "\\\n";
    } else if (NOTION_ELEMENTS[name]) {
      out += `<${closing}${NOTION_ELEMENTS[name]}>`;
    }
  }
  text(html.slice(last));
  const line = out.trim();
  // Text that looks like the mark of a list or heading stays text.
  return kind === "p"
    ? line.replace(/^(#{1,6}|[-+]|\d+(?=[.)]))(?=[\s.)])/, (mark) =>
        /\d/.test(mark) ? `${mark}\\` : `\\${mark}`,
      )
    : line;
}

export type NotionPageProperty = { name: string; text: string };

/** What people translate of a page. `properties` are the texts of a row in a database. */
export type NotionPageText = {
  title: string;
  properties: NotionPageProperty[];
  markdown: string;
};

/** The texts of a page in order: pieces of its content, with the captions of its media. */
function textPieces(pieces: readonly NotionPiece[], markdown: string) {
  return pieces.flatMap((piece): NotionTextPiece[] => {
    if (piece.type === "text") return [piece];
    if (piece.type !== "media") return [];
    const { start, end } = piece.caption;
    return markdown.slice(start, end).trim() ? [{ type: "text", kind: "p", start, end }] : [];
  });
}

const PROPERTY_ID = "property:";

/**
 * The page as a web page to translate. Every text has the number of its place in `data-notion-id`,
 * and code is shown for context only.
 */
export function buildNotionSourceFile(page: NotionPageText): string {
  const { markdown } = page;
  const pieces = readPieces(markdown);
  const numbers = new Map(textPieces(pieces, markdown).map((piece, n) => [piece.start, n]));
  const body: string[] = [];
  const open: string[] = [];
  const nest = (wanted: string[]) => {
    while (open.length > 0 && !open.every((tag, level) => wanted[level] === tag)) {
      body.push(`</${open.pop()}>`);
    }
    for (const tag of wanted.slice(open.length)) {
      open.push(tag);
      body.push(`<${tag}>`);
    }
  };
  const add = (tag: string, id: string | number, html: string) =>
    body.push(`<${tag} data-notion-id="${id}">${html}</${tag}>`);

  add("h1", "title", escapeHtml(page.title));
  for (const property of page.properties) {
    add("p", `${PROPERTY_ID}${escapeHtml(property.name)}`, escapeHtml(property.text));
  }
  for (const piece of pieces) {
    if (piece.type === "other") {
      if (piece.mark === "table-row" || piece.mark === "tr") {
        nest(["table"]);
        nest(["table", "tr"]);
      } else if (piece.mark === "code") {
        nest([]);
        body.push(`<pre>${escapeHtml(markdown.slice(piece.start, piece.end).trimEnd())}</pre>`);
      } else if (piece.mark === "/tr" || piece.mark === "table-rule") {
        nest(["table"]);
      }
      continue;
    }
    const text = piece.type === "media" ? piece.caption : piece;
    const number = numbers.get(text.start);
    if (number === undefined || (piece.type !== "text" && piece.type !== "media")) continue;
    const kind = piece.type === "text" ? piece.kind : "p";
    if (kind === "li") nest(["ul"]);
    else if (kind === "td" && open.length === 0) nest(["table", "tr"]);
    else if (kind !== "td") nest([]);
    add(kind, number, inlineToHtml(markdown.slice(text.start, text.end)));
  }
  nest([]);
  return `<!doctype html>\n<html>\n<head>\n<meta charset="utf-8">\n</head>\n<body>\n${body.join("\n")}\n</body>\n</html>\n`;
}

function readTexts(file: string): Map<string, string> {
  return new Map(
    [
      ...file.matchAll(/<(h[1-4]|p|li|td|blockquote) data-notion-id="([^"]*)">([\s\S]*?)<\/\1>/g),
    ].map(([, , id, html]) => [unescapeHtml(id!), html!]),
  );
}

export type NotionMedia = {
  /** Text that marks the place of the file while it is uploaded. */
  marker: string;
  kind: NotionMediaKind;
  url: string;
  caption: string;
};

export type NotionTranslatedPage = {
  title: string;
  properties: NotionPageProperty[];
  /** The content, with media at the addresses the source page has them. */
  markdown: string;
  /** The same content for a page without any: each file that Notion stores is a marker. */
  upload: { markdown: string; media: NotionMedia[] };
  /** Kinds of blocks that can't be copied to another page. */
  leftOut: string[];
};

/** Files that Notion stores have addresses that stop working after an hour. */
export function isNotionStoredFile(url: string): boolean {
  if (!URL.canParse(url)) return false;
  const { hostname, pathname } = new URL(url);
  return (
    /(?:^|\.)notion-static\.com$|(?:^|\.)notionusercontent\.com$/.test(hostname) ||
    /^prod-files-secure\.s3(?:[.-][a-z0-9-]+)?\.amazonaws\.com$/.test(hostname) ||
    (hostname === "s3.us-west-2.amazonaws.com" && pathname.startsWith("/secure.notion-static.com"))
  );
}

/** Puts the translated texts into the page. `file` is the translated web page. */
export function composeNotionTranslation(input: {
  source: NotionPageText;
  file: string;
  mapLink?: NotionLinkMap;
  /** Translations that sit inside the source page, which are no part of it. */
  ownPageIds?: ReadonlySet<string>;
}): NotionTranslatedPage {
  const { source, ownPageIds, mapLink = keepLinks } = input;
  const { markdown } = source;
  const texts = readTexts(input.file);
  const pieces = readPieces(markdown);
  const numbers = new Map(textPieces(pieces, markdown).map((piece, n) => [piece.start, n]));
  const media: NotionMedia[] = [];
  const leftOut = new Set<string>();

  const translated = (range: { start: number; end: number }, kind: NotionTextKind) => {
    const number = numbers.get(range.start);
    const html = number === undefined ? undefined : texts.get(String(number));
    return htmlToInline(
      html ?? inlineToHtml(markdown.slice(range.start, range.end)),
      kind,
      mapLink,
    );
  };

  const write = (piece: NotionPiece, forUpload: boolean): string => {
    switch (piece.type) {
      case "text":
        return translated(piece, piece.kind);
      case "wrapper":
        return "";
      case "unsupported":
        leftOut.add(piece.name);
        return "";
      case "page":
      case "database": {
        const id = notionPageIdFromUrl(piece.url);
        if (id && ownPageIds?.has(id)) return "";
        // A `<page>` tag would move the page here.
        const type = piece.type === "database" ? ' type="database"' : "";
        return `<mention url="${escapeHtml(mapLink(piece.url))}"${type}>${escapeHtml(piece.title)}</mention>`;
      }
      case "media": {
        const { caption } = piece;
        const text = markdown.slice(caption.start, caption.end).trim()
          ? translated(caption, "p")
          : "";
        if (forUpload && isNotionStoredFile(piece.url)) {
          const marker = `HLFILE${media.length + 1}HL`;
          media.push({
            marker,
            kind: piece.media,
            url: piece.url,
            caption: plainText(inlineToHtml(text)),
          });
          return marker;
        }
        const around = markdown.slice(piece.start, piece.end);
        return `${around.slice(0, caption.start - piece.start)}${text}${around.slice(caption.end - piece.start)}`;
      }
      case "other":
        return markdown.slice(piece.start, piece.end);
    }
  };

  const compose = (forUpload: boolean) => {
    let out = "";
    let last = 0;
    for (const piece of pieces) {
      out += markdown.slice(last, piece.start) + write(piece, forUpload);
      last = piece.end;
    }
    return (out + markdown.slice(last)).replaceAll(/\n[ \t]*\n(?:[ \t]*\n)+/g, "\n\n").trim();
  };

  return {
    title: plainText(texts.get("title") ?? escapeHtml(source.title)),
    properties: source.properties.map(({ name, text }) => ({
      name,
      text: plainText(texts.get(`${PROPERTY_ID}${name}`) ?? escapeHtml(text)),
    })),
    markdown: compose(false),
    upload: { markdown: compose(true), media },
    leftOut: [...leftOut],
  };
}

/** The pages inside a page, in order. */
export function notionSubpages(markdown: string): Array<{ id: string; title: string }> {
  return readPieces(markdown).flatMap((piece) => {
    const id = piece.type === "page" ? notionPageIdFromUrl(piece.url) : null;
    return id && piece.type === "page" ? [{ id, title: piece.title }] : [];
  });
}

/** Kinds of blocks on the page that a translated page can't have. */
export function notionBlocksLeftOut(markdown: string): string[] {
  return [
    ...new Set(
      readPieces(markdown).flatMap((piece) => (piece.type === "unsupported" ? [piece.name] : [])),
    ),
  ];
}

/** Content without what differs each time Notion is asked: the signatures of its file addresses. */
export function stableNotionMarkdown(markdown: string): string {
  return markdown.replaceAll(/https:\/\/[^\s"'()<>]+/g, (url) =>
    isNotionStoredFile(url) ? url.replace(/\?.*$/, "") : url,
  );
}

/** Everything but the texts: two pages of one shape differ in their texts only. */
function shapeOf(pieces: readonly NotionPiece[], markdown: string): string {
  return pieces
    .map((piece) => {
      if (piece.type === "text") return piece.kind;
      if (piece.type === "other") {
        return piece.mark === "code" || piece.mark === "equation"
          ? `${piece.mark}:${markdown.slice(piece.start, piece.end).trim()}`
          : piece.mark;
      }
      if (piece.type === "media") {
        const captioned = markdown.slice(piece.caption.start, piece.caption.end).trim() !== "";
        return `${piece.media}:${isNotionStoredFile(piece.url) ? "stored" : piece.url}:${captioned}`;
      }
      return piece.type;
    })
    .join("\n");
}

/**
 * What a page has beside its texts: icons, colors, addresses of pictures. Compared with what was
 * written before and not with the page in Notion, which gives copied files addresses of their own.
 */
export function notionFrame(markdown: string): string {
  let frame = "";
  let last = 0;
  for (const { start, end } of textPieces(readPieces(markdown), markdown)) {
    frame += `${markdown.slice(last, start)}\0`;
    last = end;
  }
  return stableNotionMarkdown(frame + markdown.slice(last)).trim();
}

export type NotionContentEdit = { old_str: string; new_str: string };

/**
 * The edits that turn the page in Notion into the new translation, one for each text that differs,
 * so that comments and files on the page stay. Null when more than its texts changed.
 */
export function planNotionEdits(live: string, next: string): NotionContentEdit[] | null {
  const livePieces = readPieces(live);
  const nextPieces = readPieces(next);
  if (shapeOf(livePieces, live) !== shapeOf(nextPieces, next)) return null;
  const nextTexts = textPieces(nextPieces, next);
  const edits: NotionContentEdit[] = [];
  let current = live;
  let shift = 0;
  for (const [number, piece] of textPieces(livePieces, live).entries()) {
    const wanted = next.slice(nextTexts[number]!.start, nextTexts[number]!.end);
    const existing = live.slice(piece.start, piece.end);
    if (inlineToHtml(existing) === inlineToHtml(wanted)) continue;
    const start = piece.start + shift;
    const end = piece.end + shift;
    const range = uniqueRange(current, start, end);
    if (!range) return null;
    const oldText = current.slice(range.start, range.end);
    const newText = current.slice(range.start, start) + wanted + current.slice(end, range.end);
    edits.push({ old_str: oldText, new_str: newText });
    current = current.slice(0, range.start) + newText + current.slice(range.end);
    shift += wanted.length - existing.length;
  }
  return edits;
}

/** Widens a range line by line until its text is on the page only once. */
function uniqueRange(text: string, start: number, end: number) {
  const range = { start, end };
  for (let step = 0; step < 20; step += 1) {
    const value = text.slice(range.start, range.end);
    if (/[?&]X-Amz-/i.test(value)) return null;
    if (text.indexOf(value) === range.start && text.indexOf(value, range.start + 1) < 0) {
      return range;
    }
    const before = text.lastIndexOf("\n", range.start - 2);
    const after = text.indexOf("\n", range.end + 1);
    range.start = range.start < 2 ? 0 : before + 1;
    range.end = after < 0 ? text.length : after;
  }
  return null;
}
