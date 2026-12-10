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

import { inferSupportedTranslationFileFormat } from "@/lib/translation/file-formats";
import { sandboxCliFoldsHtmlSentences } from "@/lib/translation/sandbox-cli-version";

import type { HlEntriesPayload } from "./hl-entries";
import { hasHtmlInlinePlaceholders, isHtmlCopySourceText, unescapeHtml } from "./html-copy-source";

const HEX_UPPER = "0123456789ABCDEF";
const HASHED_HTML_KEY = /^html\.([0-9a-f]{16})(?:\.(\d+))?(#srx\.\d+)?$/;
/** One HTML tag, quoted attributes included; inline tags in a segment become placeholders. */
export const HTML_TAG_PATTERN = /<(?:[^>"']*(?:"[^"]*"|'[^']*'))*[^>]*>/g;
// oxlint-disable-next-line no-control-regex
const HTML_PLACEHOLDER_TOKEN = /\x1eHLHTPH_[0-9A-F]{12}_\d+\x1f/g;
/** Quoted-attribute patterns for translated attributes: `img alt` and `meta content`. */
const VOID_ATTR_PATTERNS: Record<string, { double: RegExp; single: RegExp }> = {
  alt: { double: /[\s]alt\s*=\s*"([^"]*)"/i, single: /[\s]alt\s*=\s*'([^']*)'/i },
  content: {
    double: /[\s]content\s*=\s*"([^"]*)"/i,
    single: /[\s]content\s*=\s*'([^']*)'/i,
  },
};
/** `<meta name="...">` values whose content is translated in sentence layout. */
const HTML_HEAD_META_NAMES = new Set(["description"]);

const HTML_SKIP_ELEMENTS = new Set(["head", "script", "style", "pre"]);
const HTML_RAW_TEXT_ELEMENTS = new Set(["script", "style", "pre", "textarea", "title"]);
const HTML_BLOCK_ELEMENTS = new Set([
  "address",
  "article",
  "aside",
  "blockquote",
  "caption",
  "dd",
  "details",
  "dialog",
  "div",
  "dl",
  "dt",
  "fieldset",
  "figcaption",
  "figure",
  "footer",
  "form",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "header",
  "hgroup",
  "li",
  "main",
  "nav",
  "ol",
  "p",
  "section",
  "summary",
  "table",
  "tbody",
  "td",
  "tfoot",
  "th",
  "thead",
  "tr",
  "ul",
  "label",
  "button",
  "legend",
  "option",
]);
const HTML_STRUCTURAL_ELEMENTS = new Set(["html", "body", "template", "colgroup"]);
const HTML_VOID_ELEMENTS = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr",
]);
const HTML_VOID_TRANSLATABLE_ATTRS: Record<string, string> = { img: "alt" };

function htmlSkipElements(extra?: readonly string[]): Set<string> {
  const skip = new Set(HTML_SKIP_ELEMENTS);
  for (const raw of extra ?? []) {
    const tag =
      raw
        .trim()
        .toLowerCase()
        .split(/[.#[ >:+~]/, 1)[0] ?? "";
    if (tag) {
      skip.add(tag);
    }
  }
  return skip;
}

function htmlPushesPath(tag: string, skip: ReadonlySet<string> = HTML_SKIP_ELEMENTS): boolean {
  return !skip.has(tag) && !HTML_VOID_ELEMENTS.has(tag);
}

export type HtmlIngestEntry = {
  key: string;
  text: string;
};

/**
 * Which HTML key layout to read. Sentence layout (`sentences: true`) keeps each block-level
 * sentence as one string with inline tags as placeholders, and reads the head title and meta
 * description. Split layout starts a new string at every inline tag. Left out, the layout
 * follows the pinned sandbox CLI so ingest and collect expect the keys `hl run` writes.
 */
export type HtmlKeyLayoutOptions = { sentences?: boolean };

function usesHtmlSentences(options?: HtmlKeyLayoutOptions): boolean {
  return options?.sentences ?? sandboxCliFoldsHtmlSentences();
}

export function utf8FromStoredFileContent(content: unknown): string {
  if (typeof content === "string") {
    return content;
  }
  if (content instanceof Uint8Array) {
    return new TextDecoder().decode(content);
  }
  if (ArrayBuffer.isView(content)) {
    const view = content as ArrayBufferView;
    return new TextDecoder().decode(new Uint8Array(view.buffer, view.byteOffset, view.byteLength));
  }
  if (content instanceof ArrayBuffer) {
    return new TextDecoder().decode(content);
  }
  if (
    content &&
    typeof content === "object" &&
    "data" in content &&
    Array.isArray((content as { data: unknown }).data)
  ) {
    return new TextDecoder().decode(Uint8Array.from((content as { data: number[] }).data));
  }
  return "";
}

export function isHtmlTranslationSourcePath(sourcePath: string): boolean {
  return inferSupportedTranslationFileFormat(sourcePath) === "html";
}

export function isHashedHtmlEntryKey(key: string): boolean {
  return HASHED_HTML_KEY.test(key);
}

export function extractHtmlIngestEntries(
  html: string,
  options?: HtmlKeyLayoutOptions & { foldInline?: boolean; excludedElements?: readonly string[] },
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const entry of extractHtmlIngestEntriesInOrder(html, options)) {
    out[entry.key] = entry.text;
  }
  return out;
}

const ICU_ARGUMENT = /\{[A-Za-z_]\w*(?:\s*,\s*(?:plural|select|selectordinal|number|date|time)\b)?/;

export function applyHtmlIngestEntryKeys(
  sourcePath: string,
  sourceText: string,
  payload: HlEntriesPayload,
  options?: HtmlKeyLayoutOptions & { excludedElements?: readonly string[]; icuSubfilter?: boolean },
): HlEntriesPayload {
  if (!isHtmlTranslationSourcePath(sourcePath) || sourceText.length === 0) {
    return payload;
  }

  const extracted = extractHtmlIngestEntries(sourceText, {
    excludedElements: options?.excludedElements,
    sentences: options?.sentences,
  });
  if (Object.keys(extracted).length === 0) {
    return payload;
  }

  if (Object.keys(payload).some((key) => key.includes("#srx."))) {
    return remapHashedHtmlPayload(sourceText, payload);
  }

  if (!options?.icuSubfilter) {
    return extracted;
  }

  const out: HlEntriesPayload = {};
  for (const [key, text] of Object.entries(extracted)) {
    out[key] = ICU_ARGUMENT.test(text) ? { text, format: "icu" } : text;
  }
  return out;
}

export function rewriteHashedHtmlSegmentKey(html: string, key: string, sourceText: string): string {
  const mapping = legacyHtmlKeyToPathKey(html);
  return mapping.get(key) ?? mapping.get(legacyHtmlSegmentKey(sourceText, new Map())) ?? key;
}

export function rewriteHashedHtmlSegmentKeys(
  html: string,
  segments: Array<{ key: string; sourceText: string }>,
): string[] {
  const mapping = legacyHtmlKeyToPathKey(html);
  const used = new Set<string>();
  return segments.map((segment) => {
    const mapped = mapping.get(segment.key);
    if (mapped && !used.has(mapped)) {
      used.add(mapped);
      return mapped;
    }
    const legacy = legacyHtmlSegmentKey(segment.sourceText, new Map());
    const byText = mapping.get(legacy);
    if (byText && !used.has(byText)) {
      used.add(byText);
      return byText;
    }
    return segment.key;
  });
}

export function legacyHtmlHashToPathKeys(
  html: string,
  options?: HtmlKeyLayoutOptions,
): Map<string, string[]> {
  const mapping = new Map<string, string[]>();
  const occurrences = new Map<string, number>();
  for (const unit of extractFoldedHtmlUnits(html, options)) {
    // CLI 1.13.3 never hashed head segments.
    if (unit.blockKey.startsWith("html.head.")) {
      continue;
    }
    const legacy = legacyHtmlSegmentKey(unit.text, occurrences);
    mapping.set(legacy, unit.pathKeys);
  }
  return mapping;
}

export function htmlCompletedPathKeysFromLock(
  html: string,
  completedLegacyKeys: readonly string[],
  options?: HtmlKeyLayoutOptions,
): string[] {
  const hashToPaths = legacyHtmlHashToPathKeys(html, options);
  const out = new Set<string>();
  for (const key of completedLegacyKeys) {
    const match = HASHED_HTML_KEY.exec(key);
    const base = match ? `html.${match[1]}${match[2] ? `.${match[2]}` : ""}` : key;
    const mapped = hashToPaths.get(base);
    if (mapped && mapped.length > 0) {
      for (const pathKey of mapped) {
        out.add(pathKey);
      }
      continue;
    }
    // CLI 1.13.4+ writes tag-path lock keys: split (html.p, html.p.strong) up to
    // 1.15.x, sentence keys (html.p) after. Hashed 1.13.3 keys expand above.
    if (!match && base.startsWith("html.")) {
      out.add(base.replace(/#srx\.\d+$/, ""));
    }
  }
  return [...out];
}

/** The CLI renderer writes source text for a whole folded unit when a translation
 * drops placeholders or adds raw HTML, yet the lock still lists the unit as
 * completed. Treat units whose every path key still reads as source as fallbacks.
 *
 * Some units translate to themselves, so identical output is not a fallback:
 * - nothing to translate (`2026`, `©`, `—`): source is the only answer;
 * - one token with no inline tags (`BTC/USDT`, brand names): no placeholder
 *   can be dropped, and a code or ticker usually stays as it is.
 * Without this, those units never count as translated and the job stalls. */
export function htmlSourceFallbackPathKeys(
  sourceHtml: string,
  extracted: Record<string, string>,
  options?: HtmlKeyLayoutOptions,
): Set<string> {
  const sourceTexts = new Map(
    extractHtmlIngestEntriesInOrder(sourceHtml, options).map((entry) => [entry.key, entry.text]),
  );
  const out = new Set<string>();
  for (const unit of extractFoldedHtmlUnits(sourceHtml, options)) {
    if (unit.pathKeys.length === 0 || isHtmlIdentityTranslatable(unit.text)) {
      continue;
    }
    const allSource = unit.pathKeys.every(
      (key) => extracted[key]?.trim() === sourceTexts.get(key)?.trim(),
    );
    if (allSource) {
      for (const key of unit.pathKeys) {
        out.add(key);
      }
    }
  }
  return out;
}

function isHtmlIdentityTranslatable(unitText: string): boolean {
  if (isHtmlCopySourceText(unitText)) {
    return true;
  }
  return !hasHtmlInlinePlaceholders(unitText) && !/\s/.test(unescapeHtml(unitText).trim());
}

/**
 * Prefills for `hl run --prefilled-entries`, keyed the way the pinned CLI names its tasks.
 * Sentence-layout CLIs name tasks by sentence key, so stored translations (split keys from
 * earlier uploads included) are remapped onto sentence keys. Older CLIs get the folded unit
 * under its CLI 1.13.3 hash.
 */
export function htmlCliPrefillsFromPathEntries(
  html: string,
  pathEntries: Record<string, string>,
  options?: HtmlKeyLayoutOptions,
): Record<string, string> {
  if (Object.keys(pathEntries).length === 0) {
    return {};
  }
  if (usesHtmlSentences(options)) {
    const sentenceKeys = new Set(
      extractHtmlIngestEntriesInOrder(html, { sentences: true }).map((entry) => entry.key),
    );
    const out: Record<string, string> = {};
    for (const [key, value] of Object.entries(remapHtmlEntriesToSentenceKeys(html, pathEntries))) {
      if (sentenceKeys.has(key) && value.trim()) {
        out[key] = value;
      }
    }
    return out;
  }
  const rewritten = rewriteHtmlIngestTexts(html, pathEntries, false);
  const sourceUnits = extractFoldedHtmlUnits(html, { sentences: false });
  const targetUnits = extractFoldedHtmlUnits(rewritten, { sentences: false });
  if (sourceUnits.length !== targetUnits.length) {
    return {};
  }
  const occurrences = new Map<string, number>();
  const out: Record<string, string> = {};
  for (let index = 0; index < sourceUnits.length; index += 1) {
    const source = sourceUnits[index];
    const target = targetUnits[index];
    if (!source || !target) {
      continue;
    }
    const legacy = legacyHtmlSegmentKey(source.text, occurrences);
    if (!source.pathKeys.every((key) => pathEntries[key]?.trim())) {
      continue;
    }
    out[legacy] = target.text;
  }
  return out;
}

/**
 * Moves translations stored under split keys (CLI 1.13.4–1.15.x: `html.p`, `html.p.strong`,
 * `html.p.2`) onto sentence keys (`html.p`). The two layouts share key names with different
 * meanings, so the layout is chosen by which one more of the entries fit, as the Go marshaller
 * does. Entries that already fit sentence layout come back unchanged. Otherwise each sentence
 * whose every split piece has a value is rebuilt from those pieces, and split-only keys are
 * dropped. A sentence missing a piece is left out rather than half translated.
 */
export function remapHtmlEntriesToSentenceKeys(
  html: string,
  entries: Record<string, string>,
): Record<string, string> {
  const sentenceEntries = extractHtmlIngestEntriesInOrder(html, { sentences: true });
  const splitEntries = extractHtmlIngestEntriesInOrder(html, { sentences: false });
  const sentenceFit = sentenceEntries.filter(
    (entry) =>
      entries[entry.key] !== undefined && htmlPlaceholdersMatch(entry.text, entries[entry.key]!),
  ).length;
  const splitFit = splitEntries.filter(
    (entry) =>
      entries[entry.key] !== undefined && htmlPlaceholdersMatch(entry.text, entries[entry.key]!),
  ).length;
  if (splitFit <= sentenceFit) {
    return entries;
  }

  const sentenceKeys = new Set(sentenceEntries.map((entry) => entry.key));
  const splitKeys = new Set(splitEntries.map((entry) => entry.key));
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(entries)) {
    // Head segments and Mailchimp metadata have no split counterpart.
    if (sentenceKeys.has(key) && !splitKeys.has(key)) {
      out[key] = value;
    }
  }

  const piecesByBlock = htmlSplitPiecesBySentenceKey(html);
  const rewritten = new Map(
    extractHtmlIngestEntriesInOrder(rewriteHtmlIngestTexts(html, entries, false), {
      sentences: true,
    }).map((entry) => [entry.key, entry.text]),
  );
  for (const entry of sentenceEntries) {
    const pieces = piecesByBlock.get(entry.key);
    if (!pieces || pieces.length === 0 || !pieces.every((key) => entries[key]?.trim())) {
      continue;
    }
    const composed = rewritten.get(entry.key);
    if (composed !== undefined && htmlPlaceholdersMatch(entry.text, composed)) {
      out[entry.key] = composed;
    }
  }
  return out;
}

/** Split-layout keys (`html.p`, `html.p.strong`, `html.p.2`) that make up each sentence key. */
export function htmlSplitPiecesBySentenceKey(html: string): Map<string, string[]> {
  return new Map(
    extractFoldedHtmlUnits(html, { sentences: false }).map((unit) => [
      unit.blockKey,
      unit.pathKeys,
    ]),
  );
}

/** Whether `value` carries exactly the inline-tag placeholders of `sourceText`. */
export function htmlPlaceholdersMatch(sourceText: string, value: string): boolean {
  const expected = new Set(sourceText.match(HTML_PLACEHOLDER_TOKEN) ?? []);
  const seen = new Set<string>();
  for (const token of value.match(HTML_PLACEHOLDER_TOKEN) ?? []) {
    if (!expected.has(token)) {
      return false;
    }
    seen.add(token);
  }
  return seen.size === expected.size;
}

function remapHashedHtmlPayload(html: string, payload: HlEntriesPayload): HlEntriesPayload {
  const legacyToPath = legacyHtmlKeyToPathKey(html);

  const out: HlEntriesPayload = {};
  for (const [key, value] of Object.entries(payload)) {
    const match = HASHED_HTML_KEY.exec(key);
    if (!match) {
      out[key] = value;
      continue;
    }
    const base = `html.${match[1]}${match[2] ? `.${match[2]}` : ""}`;
    const pathKey = legacyToPath.get(base);
    if (!pathKey) {
      out[key] = value;
      continue;
    }
    out[`${pathKey}${match[3] ?? ""}`] = value;
  }
  return out;
}

type FoldedHtmlUnit = {
  text: string;
  blockKey: string;
  pathKeys: string[];
};

export function extractHtmlIngestEntriesInOrder(
  html: string,
  options?: HtmlKeyLayoutOptions & { foldInline?: boolean; excludedElements?: readonly string[] },
): HtmlIngestEntry[] {
  const sentences = usesHtmlSentences(options);
  const entries: HtmlIngestEntry[] = [];
  walkHtmlDocument(html, {
    foldInline: options?.foldInline === true,
    sentences,
    excludedElements: options?.excludedElements,
    onText(key, text) {
      entries.push({ key, text });
    },
  });
  const walked = new Set(entries.map((entry) => entry.key));
  // Sentence layout reads the head title and meta description itself; Mailchimp-marked
  // metadata adds only the keys the walker did not produce.
  const marked = extractMarkedHeadEntries(html).filter(
    (entry) => !(sentences && (walked.has(entry.key) || entry.key === "html.head.title")),
  );
  return [...marked, ...entries];
}

const MAILCHIMP_HEAD_TITLE =
  /<title\b[^>]*data-hl-mailchimp-field="[^"]+"[^>]*>([\s\S]*?)<\/title>/i;
const MAILCHIMP_HEAD_META = /<meta\b[^>]*data-hl-mailchimp-field="[^"]+"[^>]*>/gi;

function extractMarkedHeadEntries(html: string): HtmlIngestEntry[] {
  const entries: HtmlIngestEntry[] = [];
  const title = MAILCHIMP_HEAD_TITLE.exec(html);
  if (title?.[1] != null) {
    const text = unescapeHtml(title[1]);
    if (isTranslatableChunk(text)) {
      entries.push({ key: "html.head.title", text });
    }
  }
  for (const match of html.matchAll(MAILCHIMP_HEAD_META)) {
    const tag = match[0] ?? "";
    const name = /(?:\sname|\sproperty)\s*=\s*"([^"]+)"/i.exec(tag)?.[1]?.trim();
    const content = /\scontent\s*=\s*"([^"]*)"/i.exec(tag)?.[1] ?? "";
    const text = unescapeHtml(content);
    if (name && isTranslatableChunk(text)) {
      entries.push({ key: `html.head.meta.${name}`, text });
    }
  }
  return entries;
}

function applyMarkedHeadTranslations(
  html: string,
  translations: Record<string, string>,
  sentences: boolean,
): string {
  let out = html;
  const titleNext = translations["html.head.title"];
  // Sentence layout already wrote the title and meta description through the walker.
  if (titleNext !== undefined && !sentences) {
    out = out.replace(
      /(<title\b[^>]*data-hl-mailchimp-field="[^"]+"[^>]*>)[\s\S]*?(<\/title>)/i,
      (_, open: string, close: string) => `${open}${escapeHtmlText(titleNext)}${close}`,
    );
  }
  return out.replace(/<meta\b[^>]*data-hl-mailchimp-field="[^"]+"[^>]*>/gi, (tag) => {
    const name = /(?:\sname|\sproperty)\s*=\s*"([^"]+)"/i.exec(tag)?.[1]?.trim();
    if (!name || (sentences && HTML_HEAD_META_NAMES.has(name.toLowerCase()))) {
      return tag;
    }
    const next = translations[`html.head.meta.${name}`];
    if (next === undefined) {
      return tag;
    }
    if (/\scontent\s*=\s*"/i.test(tag)) {
      return tag.replace(/\scontent\s*=\s*"[^"]*"/i, ` content="${escapeHtmlText(next)}"`);
    }
    if (/\scontent\s*=\s*'/i.test(tag)) {
      return tag.replace(/\scontent\s*=\s*'[^']*'/i, ` content='${escapeHtmlText(next)}'`);
    }
    return tag;
  });
}

function escapeHtmlText(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function extractFoldedHtmlUnits(html: string, options?: HtmlKeyLayoutOptions): FoldedHtmlUnit[] {
  if (usesHtmlSentences(options)) {
    // A sentence key is its own unit.
    return extractHtmlIngestEntriesInOrder(html, { sentences: true }).map((entry) => ({
      text: entry.text,
      blockKey: entry.key,
      pathKeys: [entry.key],
    }));
  }
  const splitEntries = extractHtmlIngestEntriesInOrder(html, { sentences: false });
  const units: FoldedHtmlUnit[] = [];
  let splitIndex = 0;

  const takeSplitKeys = (pieceCount: number, expectedTexts: readonly string[]): string[] => {
    const slice = splitEntries.slice(splitIndex, splitIndex + pieceCount);
    splitIndex += slice.length;
    if (
      slice.length !== pieceCount ||
      expectedTexts.some((text, index) => slice[index]?.text !== text)
    ) {
      return [];
    }
    return slice.map((entry) => entry.key);
  };

  walkHtmlDocument(html, {
    foldInline: true,
    onText(key, text, raw, stack) {
      const pieces = splitEntriesForFoldedRaw(stack, raw);
      units.push({
        text,
        blockKey: key,
        pathKeys: takeSplitKeys(
          pieces.length,
          pieces.map((piece) => piece.text),
        ),
      });
    },
    onVoidAttr(key, text) {
      units.push({
        text,
        blockKey: key,
        pathKeys: takeSplitKeys(1, [text]),
      });
    },
  });
  return units;
}

/**
 * Writes translations into `html`. In sentence layout, translations stored under split keys
 * are remapped first, and a sentence whose translation drops or invents inline-tag
 * placeholders, or adds raw markup, keeps its source text.
 */
export function applyHtmlIngestTranslations(
  html: string,
  translations: Record<string, string>,
  options?: HtmlKeyLayoutOptions,
): string {
  const sentences = usesHtmlSentences(options);
  const values = sentences ? remapHtmlEntriesToSentenceKeys(html, translations) : translations;
  return applyMarkedHeadTranslations(
    rewriteHtmlIngestTexts(html, values, sentences),
    values,
    sentences,
  );
}

function rewriteHtmlIngestTexts(
  html: string,
  translations: Record<string, string>,
  sentences: boolean,
): string {
  let out = "";
  walkHtmlDocument(html, {
    sentences,
    onLiteral(raw) {
      out += raw;
    },
    onText(key, text, raw, _stack, placeholders) {
      const next = translations[key];
      if (next === undefined) {
        out += raw;
      } else if (sentences) {
        out += renderHtmlSentence(text, next, placeholders) ?? raw;
      } else {
        out += next;
      }
    },
    onVoidAttr(key, _text, raw, attrName) {
      const next = translations[key];
      out += next === undefined ? raw : replaceVoidAttrValue(raw, attrName, next);
    },
  });
  return out;
}

/**
 * Restores inline tags in a sentence translation. Returns null, so the caller keeps the
 * source, when a placeholder is dropped or invented or raw markup is added: the same checks
 * the Go marshaller makes before it writes a sentence.
 */
function renderHtmlSentence(
  sourceText: string,
  translated: string,
  placeholders: ReadonlyMap<string, string>,
): string | null {
  if (!htmlPlaceholdersMatch(sourceText, translated)) {
    return null;
  }
  if (rawHtmlSyntaxStartCount(translated) > rawHtmlSyntaxStartCount(sourceText)) {
    return null;
  }
  const rendered = translated.replace(
    HTML_PLACEHOLDER_TOKEN,
    (token) => placeholders.get(token) ?? token,
  );
  // oxlint-disable-next-line no-control-regex
  return /[\x1e\x1f]/.test(rendered) ? null : rendered;
}

/** Counts tag-shaped `<` starts, as `rawHTMLSyntaxStartCount` does in Go. */
function rawHtmlSyntaxStartCount(value: string): number {
  let count = 0;
  for (let index = value.indexOf("<"); index >= 0; index = value.indexOf("<", index + 1)) {
    const next = value[index + 1];
    if (next !== undefined && /[>/!?A-Za-z]/.test(next)) {
      count += 1;
    }
  }
  return count;
}

function legacyHtmlKeyToPathKey(html: string): Map<string, string> {
  const mapping = new Map<string, string>();
  const occurrences = new Map<string, number>();
  for (const unit of extractFoldedHtmlUnits(html, { sentences: false })) {
    mapping.set(legacyHtmlSegmentKey(unit.text, occurrences), unit.blockKey);
  }
  return mapping;
}

function splitEntriesForFoldedRaw(stack: readonly string[], raw: string): HtmlIngestEntry[] {
  const open = stack.map((tag) => `<${tag}>`).join("");
  const close = [...stack]
    .reverse()
    .map((tag) => `</${tag}>`)
    .join("");
  return extractHtmlIngestEntriesInOrder(`${open}${raw}${close}`, { sentences: false });
}

const NO_PLACEHOLDERS: ReadonlyMap<string, string> = new Map();

/**
 * Walks `html` the way the Go parser does. `foldInline` keeps inline tags inside the block's
 * text as placeholders. `sentences` is native HTML in sentence layout: it folds inline tags and
 * also reads `<title>` and `<meta name="description">` directly inside `head`.
 */
function walkHtmlDocument(
  html: string,
  handlers: {
    foldInline?: boolean;
    sentences?: boolean;
    excludedElements?: readonly string[];
    onLiteral?: (raw: string) => void;
    onText?: (
      key: string,
      text: string,
      raw: string,
      stack: readonly string[],
      placeholders: ReadonlyMap<string, string>,
    ) => void;
    onVoidAttr?: (key: string, text: string, raw: string, attrName: string) => void;
  },
) {
  const sentences = handlers.sentences === true;
  const foldInline = handlers.foldInline === true || sentences;
  const skip = htmlSkipElements(handlers.excludedElements);
  const occurrences = new Map<string, number>();
  const stack: string[] = [];
  let buffer = "";
  let skipDepth = 0;
  let skipRoot = "";
  let inHeadTitle = false;

  const emitLiteral = (raw: string) => {
    handlers.onLiteral?.(raw);
  };

  const flushBuffer = () => {
    const raw = buffer;
    buffer = "";
    if (raw === "") {
      return;
    }
    if (isAllHTMLWhitespace(raw)) {
      emitLiteral(raw);
      return;
    }
    const { placeholdered, plainText, placeholders } = protectHTMLInlineSyntax(raw);
    if (!isHtmlTranslatableText(plainText)) {
      emitLiteral(raw);
      return;
    }
    const key = htmlSlotKey(htmlPathFromStack(stack), occurrences);
    handlers.onText?.(key, placeholdered, raw, stack, placeholders);
  };

  const emitAttr = (key: string, decoded: string, raw: string, attrName: string) => {
    handlers.onVoidAttr?.(key, decoded, raw, attrName);
    if (!handlers.onVoidAttr) {
      handlers.onText?.(key, decoded, decoded, stack, NO_PLACEHOLDERS);
    }
  };

  /** `<meta name="description" content="...">`; false leaves the tag as a literal. */
  const handleHeadMeta = (raw: string): boolean => {
    if (skip.has("meta")) {
      return false;
    }
    const nameMatch = /\sname\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>/]+))/i.exec(raw);
    const name = (nameMatch?.[1] ?? nameMatch?.[2] ?? nameMatch?.[3] ?? "").trim().toLowerCase();
    if (!HTML_HEAD_META_NAMES.has(name)) {
      return false;
    }
    const split = splitVoidAttrTag(raw, "content");
    const decoded = split ? unescapeHtml(split.rawVal) : "";
    if (!split || !isTranslatableChunk(decoded)) {
      return false;
    }
    emitAttr(htmlSlotKey(`head.meta.${name}`, occurrences), decoded, raw, "content");
    return true;
  };

  const handleVoidTranslatable = (raw: string, tag: string, attrName: string) => {
    const split = splitVoidAttrTag(raw, attrName);
    const decoded = split ? unescapeHtml(split.rawVal) : "";
    if (split && isTranslatableChunk(decoded)) {
      flushBuffer();
      emitAttr(
        htmlSlotKey(htmlPathFromStack(stack, [tag, attrName]), occurrences),
        decoded,
        raw,
        attrName,
      );
      return;
    }
    buffer += raw;
  };

  const isFoldBoundary = (tag: string) =>
    HTML_BLOCK_ELEMENTS.has(tag) ||
    HTML_STRUCTURAL_ELEMENTS.has(tag) ||
    // Customer.io Design Studio component markup (`<x-paragraph>`,
    // `<x-heading-1>`, `<x-cta>`, …): each component is its own translatable
    // unit, while inline markup (`<a>`) and Liquid stay folded inside it.
    tag.startsWith("x-");

  for (const token of tokenizeHtml(html)) {
    if (skipDepth > 0) {
      const inHead = sentences && skipDepth === 1 && skipRoot === "head";
      if (token.kind === "text" && inHeadTitle) {
        // `<title>` is raw text, so its content arrives as one token.
        if (!isAllHTMLWhitespace(token.raw) && isHtmlTranslatableText(token.raw)) {
          const key = htmlSlotKey("head.title", occurrences);
          handlers.onText?.(key, token.raw, token.raw, stack, NO_PLACEHOLDERS);
          continue;
        }
      } else if (
        inHead &&
        (token.kind === "start" || token.kind === "selfClosing") &&
        token.name === "meta" &&
        handleHeadMeta(token.raw)
      ) {
        continue;
      }
      emitLiteral(token.raw);
      if (token.kind === "end" && token.name === "title") {
        inHeadTitle = false;
      }
      if (token.kind === "start" && inHead && token.name === "title" && !skip.has("title")) {
        inHeadTitle = true;
      }
      if (token.kind === "end" && skip.has(token.name)) {
        skipDepth -= 1;
      } else if (
        token.kind === "start" &&
        skip.has(token.name) &&
        !HTML_VOID_ELEMENTS.has(token.name)
      ) {
        skipDepth += 1;
      }
      continue;
    }

    switch (token.kind) {
      case "text":
        buffer += token.raw;
        break;
      case "comment":
      case "doctype":
        flushBuffer();
        emitLiteral(token.raw);
        break;
      case "start":
        if (skip.has(token.name) && !HTML_VOID_ELEMENTS.has(token.name)) {
          flushBuffer();
          skipDepth += 1;
          skipRoot = token.name;
          emitLiteral(token.raw);
        } else if (skip.has(token.name)) {
          // An excluded void element (`<meta>`, `<img>`) has no close tag to wait for.
          flushBuffer();
          emitLiteral(token.raw);
        } else if (foldInline && isFoldBoundary(token.name)) {
          flushBuffer();
          emitLiteral(token.raw);
          stack.push(token.name);
        } else if (HTML_VOID_TRANSLATABLE_ATTRS[token.name]) {
          handleVoidTranslatable(token.raw, token.name, HTML_VOID_TRANSLATABLE_ATTRS[token.name]);
        } else if (foldInline) {
          buffer += token.raw;
        } else {
          flushBuffer();
          emitLiteral(token.raw);
          if (htmlPushesPath(token.name, skip)) {
            stack.push(token.name);
          }
        }
        break;
      case "end":
        if (foldInline && !isFoldBoundary(token.name)) {
          buffer += token.raw;
          break;
        }
        flushBuffer();
        if (stack.at(-1) === token.name) {
          stack.pop();
        }
        emitLiteral(token.raw);
        break;
      case "selfClosing":
        if (foldInline && isFoldBoundary(token.name)) {
          flushBuffer();
          emitLiteral(token.raw);
        } else if (HTML_VOID_TRANSLATABLE_ATTRS[token.name]) {
          handleVoidTranslatable(token.raw, token.name, HTML_VOID_TRANSLATABLE_ATTRS[token.name]);
        } else if (foldInline) {
          buffer += token.raw;
        } else {
          flushBuffer();
          emitLiteral(token.raw);
        }
        break;
    }
  }
  flushBuffer();
}

export function legacyHtmlSegmentKey(segment: string, occurrences: Map<string, number>): string {
  const hash = createHash("sha256").update(segment).digest("hex").slice(0, 16);
  const count = occurrences.get(hash) ?? 0;
  occurrences.set(hash, count + 1);
  if (count === 0) {
    return `html.${hash}`;
  }
  return `html.${hash}.${count + 1}`;
}

function htmlPathFromStack(stack: string[], extra: string[] = []): string {
  const tags = stack[0] === "html" ? stack.slice(1) : stack;
  const path = extra.length > 0 ? [...tags, ...extra] : tags;
  return path.length === 0 ? "text" : path.join(".");
}

function htmlSlotKey(path: string, occurrences: Map<string, number>): string {
  const slot = path || "text";
  const count = occurrences.get(slot) ?? 0;
  occurrences.set(slot, count + 1);
  if (count === 0) {
    return `html.${slot}`;
  }
  return `html.${slot}.${count + 1}`;
}

function isAllHTMLWhitespace(value: string): boolean {
  return value.trim().length === 0;
}

/** Decode entities before the letter/digit check so `&nbsp;` is not a segment. */
function isHtmlTranslatableText(value: string): boolean {
  const decoded = unescapeHtml(value);
  if (decoded === "" || isAllHTMLWhitespace(decoded)) {
    return false;
  }
  return isTranslatableChunk(decoded);
}

function isTranslatableChunk(chunk: string): boolean {
  for (const char of chunk) {
    if (/[0-9A-Za-z]/.test(char) || /\p{L}|\p{N}/u.test(char)) {
      return true;
    }
  }
  return false;
}

function protectHTMLInlineSyntax(segment: string): {
  placeholdered: string;
  plainText: string;
  placeholders: Map<string, string>;
} {
  let rendered = "";
  let plain = "";
  let placeholderCount = 0;
  const placeholders = new Map<string, string>();
  let pos = 0;
  HTML_TAG_PATTERN.lastIndex = 0;
  for (const match of segment.matchAll(HTML_TAG_PATTERN)) {
    const index = match.index ?? 0;
    const text = segment.slice(pos, index);
    rendered += text;
    plain += text;
    const literal = match[0];
    const digest = createHash("sha256").update(`${placeholderCount}:${literal}`).digest();
    let hex = "";
    for (let i = 0; i < 6; i += 1) {
      const byte = digest[i] ?? 0;
      hex += HEX_UPPER[(byte >> 4) & 0xf];
      hex += HEX_UPPER[byte & 0xf];
    }
    const token = `\x1eHLHTPH_${hex}_${placeholderCount}\x1f`;
    rendered += token;
    placeholders.set(token, literal);
    placeholderCount += 1;
    pos = index + literal.length;
  }
  const tail = segment.slice(pos);
  rendered += tail;
  plain += tail;
  return { placeholdered: rendered, plainText: plain, placeholders };
}

function replaceVoidAttrValue(raw: string, attrName: string, value: string): string {
  const patterns = VOID_ATTR_PATTERNS[attrName];
  if (!patterns) {
    return raw;
  }
  const escaped = value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
  if (patterns.double.test(raw)) {
    return raw.replace(patterns.double, ` ${attrName}="${escaped}"`);
  }
  if (patterns.single.test(raw)) {
    return raw.replace(patterns.single, ` ${attrName}='${escaped.replaceAll("'", "&#39;")}'`);
  }
  return raw;
}

function splitVoidAttrTag(raw: string, attrName: string): { rawVal: string } | null {
  const patterns = VOID_ATTR_PATTERNS[attrName];
  if (!patterns) {
    return null;
  }
  const double = patterns.double.exec(raw);
  if (double?.[1] !== undefined) {
    return { rawVal: double[1] };
  }
  const single = patterns.single.exec(raw);
  if (single?.[1] !== undefined) {
    return { rawVal: single[1] };
  }
  return null;
}

type HtmlToken =
  | { kind: "text"; raw: string }
  | { kind: "comment" | "doctype"; raw: string }
  | { kind: "start" | "end" | "selfClosing"; name: string; raw: string };

function tokenizeHtml(html: string): HtmlToken[] {
  const tokens: HtmlToken[] = [];
  let index = 0;
  while (index < html.length) {
    const lt = html.indexOf("<", index);
    if (lt < 0) {
      tokens.push({ kind: "text", raw: html.slice(index) });
      break;
    }
    if (lt > index) {
      tokens.push({ kind: "text", raw: html.slice(index, lt) });
    }
    if (html.startsWith("<!--", lt)) {
      const end = html.indexOf("-->", lt + 4);
      const close = end < 0 ? html.length : end + 3;
      tokens.push({ kind: "comment", raw: html.slice(lt, close) });
      index = close;
      continue;
    }
    if (html.startsWith("<!", lt) || html.startsWith("<?", lt)) {
      const end = html.indexOf(">", lt + 2);
      const close = end < 0 ? html.length : end + 1;
      tokens.push({ kind: "doctype", raw: html.slice(lt, close) });
      index = close;
      continue;
    }

    HTML_TAG_PATTERN.lastIndex = lt;
    const match = HTML_TAG_PATTERN.exec(html);
    const raw =
      match && match.index === lt
        ? match[0]
        : html.slice(
            lt,
            (() => {
              const end = html.indexOf(">", lt + 1);
              return end < 0 ? html.length : end + 1;
            })(),
          );
    index = pushHtmlTagToken(tokens, html, raw, lt);
  }
  return tokens;
}

function pushHtmlTagToken(tokens: HtmlToken[], html: string, raw: string, lt: number): number {
  const token = tagTokenFromRaw(raw);
  if (token) {
    tokens.push(token);
  } else {
    tokens.push({ kind: "text", raw });
  }
  let index = lt + raw.length;
  if (token?.kind === "start" && HTML_RAW_TEXT_ELEMENTS.has(token.name)) {
    const close = findRawTextClose(html, index, token.name);
    if (close.start > index) {
      tokens.push({ kind: "text", raw: html.slice(index, close.start) });
    }
    if (close.end > close.start) {
      tokens.push({ kind: "end", name: token.name, raw: html.slice(close.start, close.end) });
    }
    index = close.end;
  }
  return index;
}

function findRawTextClose(html: string, from: number, tag: string): { start: number; end: number } {
  const match = new RegExp(`</${tag}\\s*>`, "i").exec(html.slice(from));
  if (!match) {
    return { start: html.length, end: html.length };
  }
  return { start: from + match.index, end: from + match.index + match[0].length };
}

function tagTokenFromRaw(raw: string): HtmlToken | null {
  const endMatch = /^<\/([A-Za-z][\w:-]*)/.exec(raw);
  if (endMatch?.[1]) {
    return { kind: "end", name: endMatch[1].toLowerCase(), raw };
  }
  const startMatch = /^<([A-Za-z][\w:-]*)/.exec(raw);
  if (!startMatch?.[1]) {
    return null;
  }
  const name = startMatch[1].toLowerCase();
  const selfClosing = /\/\s*>$/.test(raw);
  return { kind: selfClosing ? "selfClosing" : "start", name, raw };
}
