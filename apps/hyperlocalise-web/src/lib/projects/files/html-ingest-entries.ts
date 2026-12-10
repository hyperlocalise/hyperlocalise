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
import {
  sandboxCliFoldsHtmlSentences,
  sandboxCliReadsHtmlHeadMeta,
} from "@/lib/translation/sandbox-cli-version";

import type { HlEntriesPayload } from "./hl-entries";
import { hasHtmlInlinePlaceholders, isHtmlCopySourceText, unescapeHtml } from "./html-copy-source";

const HEX_UPPER = "0123456789ABCDEF";
const HASHED_HTML_KEY = /^html\.([0-9a-f]{16})(?:\.(\d+))?(#srx\.\d+)?$/;
/**
 * One HTML tag, quoted attributes included; inline tags in a segment become placeholders. A tag
 * starts with a letter, `/`, `!` or `?` after `<`: in `fees <0.02%` the `<` is text.
 */
export const HTML_TAG_PATTERN = /<[A-Za-z/!?](?:[^>"']*(?:"[^"]*"|'[^']*'))*[^>]*>/g;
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
/**
 * `<meta name|property="...">` values whose content is translated in sentence layout, as
 * `htmlMetaKeyName` writes them. Matches `htmlHeadMetaNames` in the Go parser.
 */
const HTML_HEAD_META_NAMES: readonly string[] = [
  "description",
  "email-subject",
  "subject",
  "og:title",
  "og:description",
  "twitter:title",
  "twitter:description",
];
/** What CLIs before {@link sandboxCliReadsHtmlHeadMeta} read from the head. */
const LEGACY_HTML_HEAD_META_NAMES: readonly string[] = ["description"];
const HTML_META_VALUE_KEY = /^html\.head\.meta\.(.+?)(?:\.\d+)?$/;

/** Key segment for a `<meta>` name: lowercase, whitespace runs as one hyphen. */
export function htmlMetaKeyName(name: string): string {
  return name.trim().toLowerCase().split(/\s+/).filter(Boolean).join("-");
}

/** The meta names the pinned CLI reads, plus extra names from import settings. */
function htmlHeadMetaNames(extra?: readonly string[]): Set<string> {
  const names = new Set(
    sandboxCliReadsHtmlHeadMeta() ? HTML_HEAD_META_NAMES : LEGACY_HTML_HEAD_META_NAMES,
  );
  for (const raw of extra ?? []) {
    const name = htmlMetaKeyName(raw);
    if (name) {
      names.add(name);
    }
  }
  return names;
}

/** Meta names `translations` hold values for, so a meta an import setting added is written. */
function htmlMetaNamesInTranslations(translations: Record<string, string>): string[] {
  const names: string[] = [];
  for (const key of Object.keys(translations)) {
    const name = HTML_META_VALUE_KEY.exec(key)?.[1];
    if (name) {
      names.push(name);
    }
  }
  return names;
}

/**
 * Whitespace (as Go's `unicode.IsSpace` reads it) and the invisible entities email preheaders pad
 * with (`&nbsp;&zwnj;…`). Around a segment it is layout, not text. Matches `htmlLayoutRun` in Go.
 */
const LAYOUT_RUN =
  "(?:[\\t\\n\\v\\f\\r\\u0085\\p{Z}]|&(?:nbsp|zwnj|zwj|ensp|emsp|thinsp|shy|#0*160|#x0*a0|#0*173|#x0*ad|#0*847|#x0*34f|#0*8203|#x0*200b|#0*8204|#x0*200c|#0*8205|#x0*200d|#0*65279|#x0*feff);)+";
const LEADING_LAYOUT = new RegExp(`^${LAYOUT_RUN}`, "iu");
const TRAILING_LAYOUT = new RegExp(`${LAYOUT_RUN}$`, "iu");
/** Whitespace HTML renders as one space. */
const INNER_SPACE = /[\t\n\f\r ]+/g;

/** Splits off the layout around a segment, which stays in the page. */
function splitSurroundingSpace(value: string): { lead: string; core: string; trail: string } {
  const lead = LEADING_LAYOUT.exec(value)?.[0] ?? "";
  const rest = value.slice(lead.length);
  const trailMatch = TRAILING_LAYOUT.exec(rest);
  const trail = trailMatch?.[0] ?? "";
  return { lead, core: rest.slice(0, rest.length - trail.length), trail };
}

/**
 * A string's text without the layout around it. Translations stored before native HTML strings
 * were trimmed carry that layout, and the page already writes it around them.
 */
export function trimHtmlLayoutSpace(value: string): string {
  return splitSurroundingSpace(value).core;
}

/** Each run of whitespace inside a segment as one space, as the browser shows it. */
function collapseHtmlSpace(value: string): string {
  return value.replace(INNER_SPACE, " ");
}

const HTML_SKIP_ELEMENTS = new Set(["head", "script", "style", "pre"]);
/** Elements whose content Go's tokenizer reads as text, tags included. */
const HTML_RAW_TEXT_ELEMENTS = new Set([
  "script",
  "style",
  "pre",
  "textarea",
  "title",
  "noscript",
  "iframe",
  "noembed",
  "noframes",
  "xmp",
  "plaintext",
]);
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
  /** The text with its surrounding whitespace, as CLI 1.13.3 hashed it; set when it differs. */
  legacyText?: string;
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

type HtmlExtractOptions = HtmlKeyLayoutOptions & {
  foldInline?: boolean;
  excludedElements?: readonly string[];
  /** Extra `<meta name|property>` values whose content is translated (import settings). */
  metaNames?: readonly string[];
};

export function extractHtmlIngestEntries(
  html: string,
  options?: HtmlExtractOptions,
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
  options?: HtmlKeyLayoutOptions & {
    excludedElements?: readonly string[];
    metaNames?: readonly string[];
    icuSubfilter?: boolean;
  },
): HlEntriesPayload {
  if (!isHtmlTranslationSourcePath(sourcePath) || sourceText.length === 0) {
    return payload;
  }

  const extracted = extractHtmlIngestEntries(sourceText, {
    excludedElements: options?.excludedElements,
    metaNames: options?.metaNames,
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
    const legacy = legacyHtmlSegmentKey(unit.legacyText ?? unit.text, occurrences);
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
 * - no inline tags (`BTC/USDT`, `App Store`, alt text): no placeholder can be
 *   dropped, and brand names, codes and tickers often stay as they are. QA can
 *   still flag a translation that equals its source.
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
  return !hasHtmlInlinePlaceholders(unitText);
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
    const legacy = legacyHtmlSegmentKey(source.legacyText ?? source.text, occurrences);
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
  /** The untrimmed text CLI 1.13.3 hashed, when it differs from `text`. */
  legacyText?: string;
  blockKey: string;
  pathKeys: string[];
};

export function extractHtmlIngestEntriesInOrder(
  html: string,
  options?: HtmlExtractOptions,
): HtmlIngestEntry[] {
  const sentences = usesHtmlSentences(options);
  const entries: HtmlIngestEntry[] = [];
  walkHtmlDocument(html, {
    foldInline: options?.foldInline === true,
    sentences,
    excludedElements: options?.excludedElements,
    metaNames: options?.metaNames,
    onText(key, text, _raw, _stack, _placeholders, legacyText) {
      entries.push(legacyText === text ? { key, text } : { key, text, legacyText });
    },
    onAttr(key, text) {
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
  walkedMetaNames: ReadonlySet<string>,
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
    if (!name || (sentences && walkedMetaNames.has(htmlMetaKeyName(name)))) {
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
      ...(entry.legacyText === undefined ? {} : { legacyText: entry.legacyText }),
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
  const metaNames = htmlMetaNamesInTranslations(values);
  return applyMarkedHeadTranslations(
    rewriteHtmlIngestTexts(html, values, sentences, metaNames),
    values,
    sentences,
    htmlHeadMetaNames(metaNames),
  );
}

function rewriteHtmlIngestTexts(
  html: string,
  translations: Record<string, string>,
  sentences: boolean,
  metaNames?: readonly string[],
): string {
  let out = "";
  walkHtmlDocument(html, {
    sentences,
    metaNames,
    attrTranslation: (key) => translations[key],
    onLiteral(raw) {
      out += raw;
    },
    onText(key, text, raw, _stack, placeholders) {
      const next = translations[key];
      if (next === undefined || next === text) {
        // Untranslated, or the source itself: as the page wrote it.
        out += raw;
      } else if (sentences) {
        // Layout around the sentence is written by the page; translations stored before
        // segments were trimmed carry it too.
        out += renderHtmlSentence(text, trimHtmlLayoutSpace(next), placeholders) ?? raw;
      } else {
        out += trimHtmlLayoutSpace(next);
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
 * also reads `<title>` and translatable `<meta>` tags directly inside `head`. Native layouts
 * (sentence and split) leave whitespace around a segment in the page as literals; fold-inline
 * alone keeps it, because CLI 1.13.3 hashed the untrimmed text.
 */
function walkHtmlDocument(
  html: string,
  handlers: {
    foldInline?: boolean;
    sentences?: boolean;
    excludedElements?: readonly string[];
    metaNames?: readonly string[];
    onLiteral?: (raw: string) => void;
    onText?: (
      key: string,
      text: string,
      raw: string,
      stack: readonly string[],
      placeholders: ReadonlyMap<string, string>,
      legacyText: string,
    ) => void;
    onVoidAttr?: (key: string, text: string, raw: string, attrName: string) => void;
    /** A translatable attribute of a tag (sentence layout): `title`, `alt`, `aria-label`, … */
    onAttr?: (key: string, text: string) => void;
    /** The translation of an attribute key, written into its tag. */
    attrTranslation?: (key: string) => string | undefined;
  },
) {
  const sentences = handlers.sentences === true;
  const foldInline = handlers.foldInline === true || sentences;
  const skip = htmlSkipElements(handlers.excludedElements);
  const metaNames = htmlHeadMetaNames(handlers.metaNames);
  const trimsSpace = sentences || handlers.foldInline !== true;
  const occurrences = new Map<string, number>();
  let stack: string[] = [];
  let buffer = "";
  let skipDepth = 0;
  let skipRoot = "";
  let inHeadTitle = false;

  const emitLiteral = (raw: string) => {
    handlers.onLiteral?.(raw);
  };

  /** Keys the translatable attributes of `tag` under the current block and writes theirs. */
  const translateTag = (tag: string): string => {
    if (!sentences) return tag;
    const { name, attrs } = htmlTagAttrs(tag);
    let out = "";
    let pos = 0;
    for (const attr of attrs) {
      if (!htmlAttrTranslatable(name, attr.name, tag, attrs)) continue;
      const decoded = unescapeHtml(tag.slice(attr.start, attr.end));
      if (!isTranslatableChunk(decoded)) continue;
      const key = htmlSlotKey(htmlPathFromStack(stack, [name, attr.name]), occurrences);
      handlers.onAttr?.(key, decoded);
      const next = handlers.attrTranslation?.(key);
      if (next === undefined || next === decoded) continue;
      out += tag.slice(pos, attr.start);
      out += attr.quoted ? escapeHtmlAttr(next) : `"${escapeHtmlAttr(next)}"`;
      pos = attr.end;
    }
    return pos === 0 ? tag : out + tag.slice(pos);
  };

  /** Markup that holds no segment, with the attributes of its tags. */
  const emitMarkup = (raw: string) => {
    if (!sentences || !raw.includes("<")) {
      emitLiteral(raw);
      return;
    }
    emitLiteral(raw.replace(HTML_TAG_PATTERN, (tag) => translateTag(tag)));
  };

  /** Emits a segment, with the whitespace around it as literals in native layouts. */
  const emitText = (
    key: string,
    text: string,
    raw: string,
    placeholders: ReadonlyMap<string, string>,
  ) => {
    if (!trimsSpace) {
      handlers.onText?.(key, text, raw, stack, placeholders, text);
      return;
    }
    // The cut layout holds no tags, so it is the same in `text` and `raw`. Whitespace inside
    // the segment is collapsed in its text; `raw` keeps the page's.
    const { lead, core, trail } = splitSurroundingSpace(text);
    if (lead) emitLiteral(lead);
    handlers.onText?.(
      key,
      collapseHtmlSpace(core),
      raw.slice(lead.length, raw.length - trail.length),
      stack,
      placeholders,
      text,
    );
    if (trail) emitLiteral(trail);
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
      emitMarkup(raw);
      return;
    }
    const key = htmlSlotKey(htmlPathFromStack(stack), occurrences);
    if (!sentences || placeholders.size === 0) {
      emitText(key, placeholdered, raw, placeholders);
      return;
    }
    // Attribute translations go into the tags behind the placeholders, and into the page's
    // own text of the sentence.
    const tags = new Map<string, string>();
    for (const [token, tag] of placeholders) tags.set(token, translateTag(tag));
    const translatedTags = [...tags.values()];
    let index = 0;
    const pageRaw = raw.replace(HTML_TAG_PATTERN, (tag) => {
      const next = translatedTags[index] ?? tag;
      index += 1;
      return next;
    });
    emitText(key, placeholdered, pageRaw, tags);
  };

  const emitAttr = (key: string, decoded: string, raw: string, attrName: string) => {
    handlers.onVoidAttr?.(key, decoded, raw, attrName);
    if (!handlers.onVoidAttr) {
      handlers.onText?.(key, decoded, decoded, stack, NO_PLACEHOLDERS, decoded);
    }
  };

  /** A translatable `<meta name|property="..." content="...">`; false leaves the tag as a literal. */
  const handleHeadMeta = (raw: string): boolean => {
    if (skip.has("meta")) {
      return false;
    }
    let name = htmlMetaKeyName(metaAttrValue(raw, "name"));
    if (!metaNames.has(name)) {
      name = htmlMetaKeyName(metaAttrValue(raw, "property"));
    }
    if (!name || !metaNames.has(name)) {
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

  const walkTokens = (tokens: readonly HtmlToken[]) => {
    for (const token of tokens) {
      if (skipDepth > 0) {
        const inHead = sentences && skipDepth === 1 && skipRoot === "head";
        if (token.kind === "text" && inHeadTitle) {
          // `<title>` is raw text, so its content arrives as one token.
          if (!isAllHTMLWhitespace(token.raw) && isHtmlTranslatableText(token.raw)) {
            const key = htmlSlotKey("head.title", occurrences);
            emitText(key, token.raw, token.raw, NO_PLACEHOLDERS);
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
        case "doctype": {
          flushBuffer();
          const conditional =
            token.kind === "comment" && sentences ? CONDITIONAL_COMMENT.exec(token.raw) : null;
          if (!conditional?.[1]) {
            emitLiteral(token.raw);
            break;
          }
          // Outlook reads `<!--[if mso]>…<![endif]-->` as markup: VML buttons carry their own
          // copy. It is read under `html.<block>.if`, so the blocks beside it keep their keys.
          const open = token.raw.length - conditional[1].length - (conditional[2]?.length ?? 0);
          emitLiteral(token.raw.slice(0, open));
          const outer = { stack, skipDepth, skipRoot };
          stack = [...stack, "if"];
          skipDepth = 0;
          skipRoot = "";
          walkTokens(tokenizeHtml(conditional[1]));
          flushBuffer();
          ({ stack, skipDepth, skipRoot } = outer);
          emitLiteral(token.raw.slice(open + conditional[1].length));
          break;
        }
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
            emitMarkup(token.raw);
            stack.push(token.name);
          } else if (!sentences && HTML_VOID_TRANSLATABLE_ATTRS[token.name]) {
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
            emitMarkup(token.raw);
          } else if (!sentences && HTML_VOID_TRANSLATABLE_ATTRS[token.name]) {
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
  };
  walkTokens(tokenizeHtml(html));
  flushBuffer();
}

/** An Outlook conditional comment whose content is markup (group 1). */
const CONDITIONAL_COMMENT = /^<!--\[if [^\]]*\]>([\s\S]*)(<!\[endif\]\s*-->)$/i;

type HtmlTagAttr = { name: string; start: number; end: number; quoted: boolean };

const isHtmlSpace = (char: string | undefined) =>
  char === " " || char === "\t" || char === "\n" || char === "\r" || char === "\f";

/** The name and valued attributes of a start tag, as `htmlTagAttrs` reads them in Go. */
function htmlTagAttrs(tag: string): { name: string; attrs: HtmlTagAttr[] } {
  if (tag.length < 3 || tag[0] !== "<" || !/[A-Za-z]/.test(tag[1] ?? "")) {
    return { name: "", attrs: [] };
  }
  let i = 1;
  while (i < tag.length && !isHtmlSpace(tag[i]) && tag[i] !== "/" && tag[i] !== ">") i += 1;
  const name = tag.slice(1, i).toLowerCase();
  const attrs: HtmlTagAttr[] = [];
  while (i < tag.length) {
    while (i < tag.length && (isHtmlSpace(tag[i]) || tag[i] === "/")) i += 1;
    if (i >= tag.length || tag[i] === ">") break;
    const nameStart = i;
    while (
      i < tag.length &&
      !isHtmlSpace(tag[i]) &&
      tag[i] !== "=" &&
      tag[i] !== ">" &&
      tag[i] !== "/"
    ) {
      i += 1;
    }
    const attrName = tag.slice(nameStart, i).toLowerCase();
    while (i < tag.length && isHtmlSpace(tag[i])) i += 1;
    if (i >= tag.length || tag[i] !== "=") {
      if (i === nameStart) i += 1;
      continue;
    }
    i += 1;
    while (i < tag.length && isHtmlSpace(tag[i])) i += 1;
    const quote = tag[i];
    if (quote === '"' || quote === "'") {
      const end = tag.indexOf(quote, i + 1);
      if (end < 0) break;
      attrs.push({ name: attrName, start: i + 1, end, quoted: true });
      i = end + 1;
      continue;
    }
    const valueStart = i;
    while (i < tag.length && !isHtmlSpace(tag[i]) && tag[i] !== ">") i += 1;
    attrs.push({ name: attrName, start: valueStart, end: i, quoted: false });
  }
  return { name, attrs };
}

/**
 * Whether `attr` of a tag holds copy, as translation tools read HTML: `title` and `aria-label`
 * anywhere, `alt`, `placeholder`, and the label of a button input.
 */
function htmlAttrTranslatable(
  tagName: string,
  attr: string,
  tag: string,
  attrs: readonly HtmlTagAttr[],
): boolean {
  switch (attr) {
    case "title":
    case "aria-label":
    case "alt":
    case "placeholder":
      return tagName !== "meta";
    case "value":
      return (
        tagName === "input" &&
        attrs.some(
          (other) =>
            other.name === "type" &&
            ["button", "submit", "reset"].includes(
              tag.slice(other.start, other.end).trim().toLowerCase(),
            ),
        )
      );
    default:
      return false;
  }
}

/** Escapes an attribute value as Go's `html.EscapeString` does. */
function escapeHtmlAttr(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("'", "&#39;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&#34;");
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

function metaAttrValue(raw: string, attr: string): string {
  const match = new RegExp(`\\s${attr}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>/]+))`, "i").exec(
    raw,
  );
  return match?.[1] ?? match?.[2] ?? match?.[3] ?? "";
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
    if (!/[A-Za-z/!?]/.test(html[lt + 1] ?? "")) {
      // `fees <0.02%`: as Go's tokenizer, a `<` that starts no tag is text.
      tokens.push({ kind: "text", raw: "<" });
      index = lt + 1;
      continue;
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
