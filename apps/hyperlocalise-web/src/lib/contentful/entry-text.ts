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
import { createHash } from "node:crypto";

import { detectContentfulTranslatableFields } from "./field-detector";
import type {
  ContentfulConnectionFieldConfig,
  ContentfulContentType,
  ContentfulEntry,
} from "./types";

/**
 * A Contentful entry as strings to translate, and back.
 *
 * A text field is one string, and each item of a list and each paragraph of a rich text field is
 * one of its own. Formatting and links inside a paragraph stay in it as tags, such as
 * `Read <a>our guide</a>`, so a translator sees whole sentences and can move them.
 */

type RichNode = {
  nodeType: string;
  value?: string;
  marks?: { type: string }[];
  data?: Record<string, unknown>;
  content?: RichNode[];
};

type Paragraph = {
  text: string;
  /** The nodes that the tags of `text` stand for, by tag name. */
  tags: ReadonlyMap<string, RichNode>;
  /** What text outside every tag is made from. */
  plain: RichNode;
};

type Segment = { key: string; text: string };

/** A field of an entry that holds text to translate. */
export type ContentfulFieldText = {
  fieldId: string;
  kind: "string" | "list" | "rich_text";
  sourceValue: unknown;
  /** The strings of the field, in reading order. */
  segments: Segment[];
};

const INLINE_NODES = new Set([
  "text",
  "hyperlink",
  "entry-hyperlink",
  "asset-hyperlink",
  "resource-hyperlink",
  "embedded-entry-inline",
  "embedded-resource-inline",
]);

const MARK_TAGS: Record<string, string> = {
  bold: "b",
  italic: "i",
  underline: "u",
  code: "code",
  superscript: "sup",
  subscript: "sub",
  strikethrough: "s",
};

const TAG = /<(\/?)([a-z]+\d*)(\/?)>/g;

const PLAIN_TEXT: RichNode = { nodeType: "text", value: "", marks: [], data: {} };

function hash(text: string) {
  return createHash("sha256").update(text).digest("hex");
}

/**
 * Items and paragraphs are named after their text, not their place, so a paragraph added at the top
 * doesn't move every translation below it to another text.
 */
function segmentKey(fieldId: string, text: string) {
  return `${fieldId}.${hash(text).slice(0, 10)}`;
}

function isRichNode(value: unknown): value is RichNode {
  return typeof value === "object" && value !== null && "nodeType" in value;
}

function plainText(node: RichNode): string {
  return (node.value ?? "") + (node.content ?? []).map(plainText).join("");
}

function isParagraph(node: RichNode) {
  return (node.content ?? []).some((child) => INLINE_NODES.has(child.nodeType));
}

function readParagraph(block: RichNode): Paragraph {
  const literal = plainText(block);
  const tags = new Map<string, RichNode>();
  const addTag = (base: string, node: RichNode) => {
    let name = base;
    // Text can hold something that looks like a tag already, which must stay text.
    for (let index = 2; tags.has(name) || literal.includes(`${name}>`); index += 1) {
      name = `${base}${index}`;
    }
    tags.set(name, node);
    return name;
  };
  const read = (nodes: RichNode[]): string =>
    nodes
      .map((node) => {
        if (node.nodeType !== "text") {
          if (!node.content?.length) {
            return `<${addTag("x", node)}/>`;
          }
          const name = addTag("a", node);
          return `<${name}>${read(node.content)}</${name}>`;
        }
        const value = node.value ?? "";
        const [mark] = node.marks ?? [];
        if (!mark || !value.trim()) {
          return value;
        }
        const name = addTag(MARK_TAGS[mark.type] ?? "m", node);
        return `<${name}>${value}</${name}>`;
      })
      .join("");

  const children = (block.content ?? []).filter((node) => node.nodeType !== "text" || node.value);
  const [only] = children;
  // A paragraph that is all bold needs no tag to say so.
  return children.length === 1 && only?.nodeType === "text"
    ? { text: only.value ?? "", tags, plain: only }
    : { text: read(children), tags, plain: PLAIN_TEXT };
}

/** Puts the nodes back that the tags stand for, or null when the tags are not those of the source. */
function writeParagraph(paragraph: Paragraph, text: string): RichNode[] | null {
  const root: RichNode[] = [];
  const open: { name: string; node: RichNode; children: RichNode[] }[] = [];
  const used = new Set<string>();
  const add = (node: RichNode) => (open.at(-1)?.children ?? root).push(node);
  const addText = (value: string) => {
    if (!value) return;
    // Text inside formatting becomes the text of that node when its tag closes.
    add({ ...paragraph.plain, value });
  };
  let end = 0;
  for (const match of text.matchAll(TAG)) {
    const [token, isClosing, name = "", isVoid] = match;
    const node = paragraph.tags.get(name);
    if (!node) {
      continue;
    }
    addText(text.slice(end, match.index));
    end = match.index + token.length;
    if (isClosing) {
      const last = open.pop();
      if (last?.name !== name) {
        return null;
      }
      if (last.node.nodeType === "text") {
        if (last.children.some((child) => child.nodeType !== "text" || child.marks?.length)) {
          return null;
        }
        add({ ...last.node, value: last.children.map((child) => child.value).join("") });
      } else {
        add({ ...last.node, content: last.children });
      }
      continue;
    }
    if (used.has(name)) {
      return null;
    }
    used.add(name);
    const isEmbed = node.nodeType !== "text" && !node.content?.length;
    if (isEmbed !== Boolean(isVoid)) {
      return null;
    }
    if (isEmbed) add(node);
    else open.push({ name, node, children: [] });
  }
  addText(text.slice(end));
  if (open.length > 0 || used.size !== paragraph.tags.size) {
    return null;
  }
  // Contentful's editor keeps a text node, empty or not, on both sides of a link or an embed.
  return root.flatMap((node, index) => {
    if (node.nodeType === "text") return [node];
    const next = root[index + 1];
    return [
      ...(index === 0 ? [PLAIN_TEXT] : []),
      node,
      ...(next?.nodeType === "text" ? [] : [PLAIN_TEXT]),
    ];
  });
}

function hasText(paragraph: Paragraph) {
  const text = paragraph.text.replace(TAG, (token, _closing, name: string) =>
    paragraph.tags.has(name) ? "" : token,
  );
  return text.trim().length > 0;
}

function readParagraphs(value: unknown): Paragraph[] {
  if (!isRichNode(value)) {
    return [];
  }
  if (isParagraph(value)) {
    const paragraph = readParagraph(value);
    return hasText(paragraph) ? [paragraph] : [];
  }
  return (value.content ?? []).flatMap(readParagraphs);
}

function readTexts(kind: ContentfulFieldText["kind"], value: unknown): string[] {
  switch (kind) {
    case "string":
      return typeof value === "string" ? [value] : [];
    case "list":
      return Array.isArray(value)
        ? value.filter((item): item is string => typeof item === "string" && item.trim() !== "")
        : [];
    case "rich_text":
      return readParagraphs(value).map(({ text }) => text);
  }
}

const KINDS = { string: "string", array: "list", rich_text: "rich_text", json: null } as const;

/** The fields of an entry that hold text to translate, by the connection's field settings. */
export function readContentfulEntryText(input: {
  entry: ContentfulEntry;
  contentType: ContentfulContentType;
  sourceLocale: string;
  defaultLocale: string | null;
  fieldConfig: ContentfulConnectionFieldConfig;
}): ContentfulFieldText[] {
  const units = detectContentfulTranslatableFields({
    ...input,
    targetLocales: [],
    // Every field, whatever other languages hold.
    overwriteDraftLocales: true,
  });
  return units.flatMap((unit) => {
    const kind = unit.kind === "text" ? KINDS[unit.contentfulValueKind] : null;
    // A field with a list of allowed values takes no translation of them.
    const field = input.contentType.fields.find(({ id }) => id === unit.fieldId);
    if (!kind || field?.validations?.some((rule) => "in" in rule)) {
      return [];
    }
    const segments = readTexts(kind, unit.sourceValue).map((text) => ({
      key: kind === "string" ? unit.fieldId : segmentKey(unit.fieldId, text),
      text,
    }));
    return segments.length > 0
      ? [{ fieldId: unit.fieldId, kind, sourceValue: unit.sourceValue, segments }]
      : [];
  });
}

/** The file that stands for an entry in the project. */
export function contentfulEntryFile(fields: ContentfulFieldText[]): Buffer {
  const strings = fields.flatMap(({ segments }) => segments.map(({ key, text }) => [key, text]));
  return Buffer.from(`${JSON.stringify(Object.fromEntries(strings), null, 2)}\n`, "utf8");
}

/** The value a field gets in another language, or null when a text doesn't fit the source. */
export function writeContentfulFieldText(
  field: ContentfulFieldText,
  textOf: (segment: Segment) => string,
): unknown {
  const translate = (text: string) => textOf({ key: segmentKey(field.fieldId, text), text });
  switch (field.kind) {
    case "string":
      return field.segments[0] ? textOf(field.segments[0]) : null;
    case "list":
      return readTexts("list", field.sourceValue).map(translate);
    case "rich_text": {
      let fits = true;
      const write = (node: RichNode): RichNode => {
        if (!isParagraph(node)) {
          return node.content ? { ...node, content: node.content.map(write) } : node;
        }
        const paragraph = readParagraph(node);
        if (!hasText(paragraph)) {
          return node;
        }
        const content = writeParagraph(paragraph, translate(paragraph.text));
        fits &&= content !== null;
        return { ...node, content: content ?? [] };
      };
      const value = isRichNode(field.sourceValue) ? write(field.sourceValue) : null;
      return fits ? value : null;
    }
  }
}

/**
 * The strings of a field that another language already has, by the source's keys. Null when the
 * two can't be matched, such as a translation with a paragraph more.
 */
export function matchContentfulTranslation(
  field: ContentfulFieldText,
  value: unknown,
): Record<string, string> | null {
  const texts = readTexts(field.kind, value);
  if (texts.length !== field.segments.length) {
    return null;
  }
  const matched: Record<string, string> = {};
  for (const [index, { key }] of field.segments.entries()) {
    matched[key] ??= texts[index] ?? "";
  }
  // Its tags have to stand for the same nodes, so it must be possible to write it back.
  return writeContentfulFieldText(field, (segment) => matched[segment.key] ?? "") === null
    ? null
    : matched;
}

export function hasContentfulText(value: unknown): boolean {
  if (typeof value === "string") {
    return value.trim() !== "";
  }
  return Array.isArray(value) ? value.some(hasContentfulText) : readParagraphs(value).length > 0;
}

/** Tells whether a field still holds what was last seen in it, whatever order its keys come in. */
export function hashContentfulValue(value: unknown): string {
  const ordered = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(ordered);
    if (typeof node !== "object" || node === null) return node;
    return Object.fromEntries(
      Object.entries(node)
        .toSorted(([left], [right]) => (left < right ? -1 : 1))
        .map(([key, child]) => [key, ordered(child)]),
    );
  };
  return hash(JSON.stringify(ordered(value)) ?? "");
}

/** A file name for an entry from its title. Empty when the title has no letter or digit. */
export function contentfulEntrySlug(title: unknown): string {
  return typeof title === "string"
    ? title
        .toLowerCase()
        .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-")
        .slice(0, 60)
        .replace(/^-+|-+$/g, "")
    : "";
}
