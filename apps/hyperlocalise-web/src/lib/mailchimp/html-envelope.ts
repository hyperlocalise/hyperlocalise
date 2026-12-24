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

import {
  applyHtmlIngestTranslations,
  extractHtmlIngestEntries,
  htmlPlaceholdersMatch,
} from "@/lib/projects/files/html-ingest-entries";

import type { MailchimpResourceKind } from "./constants";
import { protectMailchimpMergeTags, restoreMailchimpMergeTags } from "./variables";

export const MAILCHIMP_FIELD_ATTR = "data-hl-mailchimp-field";
/** The end of every envelope, after the email's own HTML. */
const ENVELOPE_END = "</div></body></html>";
/** The string keys of what an envelope has in its head. */
const HEAD_KEYS = {
  subject: "html.head.title",
  previewText: "html.head.meta.description",
  fromName: "html.head.meta.author",
} as const;
const BODY_KEY_PREFIX = "html.body.";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function decodeHtml(value: string): string {
  return value
    .replaceAll("&quot;", '"')
    .replaceAll("&gt;", ">")
    .replaceAll("&lt;", "<")
    .replaceAll("&amp;", "&");
}

function fieldBlock(name: string, value: string): string {
  return `<div ${MAILCHIMP_FIELD_ATTR}="${name}">${value}</div>`;
}

function readTitleField(html: string): string {
  const marked = new RegExp(
    `<title[^>]*${MAILCHIMP_FIELD_ATTR}="subject"[^>]*>([\\s\\S]*?)</title>`,
    "i",
  ).exec(html);
  if (marked?.[1] != null) {
    return marked[1];
  }
  return "";
}

function readMetaField(html: string, field: string): string {
  const tag = new RegExp(`<meta[^>]*${MAILCHIMP_FIELD_ATTR}="${field}"[^>]*>`, "i").exec(html)?.[0];
  if (!tag) {
    return "";
  }
  const content = /\scontent\s*=\s*"([^"]*)"/i.exec(tag) ?? /\scontent\s*=\s*'([^']*)'/i.exec(tag);
  return content?.[1] ?? "";
}

function readFieldInnerHtml(html: string, field: string): string {
  const open = new RegExp(`<div[^>]*${MAILCHIMP_FIELD_ATTR}="${field}"[^>]*>`, "i");
  const match = open.exec(html);
  if (!match) {
    return "";
  }
  const start = match.index + match[0].length;
  // The email comes last, and its own tags may not be balanced.
  if (field === "htmlBody" && html.endsWith(ENVELOPE_END)) {
    return html.slice(start, -ENVELOPE_END.length);
  }
  const tag = /<\/?div\b[^>]*>/gi;
  tag.lastIndex = start;
  let depth = 1;
  let found = tag.exec(html);
  while (found) {
    const isClose = found[0].startsWith("</");
    depth += isClose ? -1 : 1;
    if (depth === 0) {
      return html.slice(start, found.index);
    }
    found = tag.exec(html);
  }
  return html.slice(start);
}

export function hashMailchimpContent(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export type MailchimpContentEnvelope = {
  subject: string;
  previewText: string;
  fromName: string;
  htmlBody: string;
};

export function serializeMailchimpEnvelope(input: {
  subject?: string;
  previewText?: string;
  fromName?: string;
  html: string;
}): { html: string; htmlTokens: string[] } {
  const htmlProtected = protectMailchimpMergeTags(input.html);

  const document = [
    "<!doctype html>",
    "<html><head>",
    `<title ${MAILCHIMP_FIELD_ATTR}="subject">${escapeHtml(input.subject ?? "")}</title>`,
    `<meta ${MAILCHIMP_FIELD_ATTR}="previewText" name="description" content="${escapeHtml(input.previewText ?? "")}">`,
    `<meta ${MAILCHIMP_FIELD_ATTR}="fromName" name="author" content="${escapeHtml(input.fromName ?? "")}">`,
    "</head><body>",
    // Raw HTML (like Braze/Customer.io) so ingest walks the email markup instead of one escaped blob.
    fieldBlock("htmlBody", htmlProtected.text),
    "</body></html>",
  ].join("");

  return { html: document, htmlTokens: htmlProtected.tokens };
}

export function parseMailchimpEnvelope(html: string): MailchimpContentEnvelope {
  return {
    subject: decodeHtml(readFieldInnerHtml(html, "subject") || readTitleField(html)),
    previewText: decodeHtml(
      readFieldInnerHtml(html, "previewText") || readMetaField(html, "previewText"),
    ),
    fromName: decodeHtml(readFieldInnerHtml(html, "fromName") || readMetaField(html, "fromName")),
    htmlBody: readFieldInnerHtml(html, "htmlBody"),
  };
}

/** Restore Mailchimp merge tags on push using tokens captured at import. */
export function restoreMailchimpEnvelopeForPush(
  envelope: MailchimpContentEnvelope,
  htmlMergeTokens: readonly string[],
): MailchimpContentEnvelope {
  const tokens = [...htmlMergeTokens];
  return {
    subject: restoreMailchimpMergeTags(envelope.subject, tokens),
    previewText: restoreMailchimpMergeTags(envelope.previewText, tokens),
    fromName: restoreMailchimpMergeTags(envelope.fromName, tokens),
    htmlBody: restoreMailchimpMergeTags(envelope.htmlBody, tokens),
  };
}

/** What Mailchimp has of a locale copy now. */
export type MailchimpRemoteCopyFields = {
  subject?: string;
  previewText?: string;
  fromName?: string;
  html?: string;
};

function restoreApprovedMailchimpTranslations(
  approved: Record<string, string>,
  sourceMergeTokens: readonly string[],
): Record<string, string> {
  if (sourceMergeTokens.length === 0) {
    return approved;
  }
  const tokens = [...sourceMergeTokens];
  return Object.fromEntries(
    Object.entries(approved).map(([key, value]) => [key, restoreMailchimpMergeTags(value, tokens)]),
  );
}

function bodyEntries(html: string): Record<string, string> {
  return Object.fromEntries(
    Object.entries(extractHtmlIngestEntries(html)).filter(([key]) =>
      key.startsWith(BODY_KEY_PREFIX),
    ),
  );
}

/**
 * Whether two emails have the same strings in the same places. String keys are positions, so with one
 * block more, the keys of all that follow mean other strings.
 */
function hasSameStrings(left: Record<string, string>, right: Record<string, string>): boolean {
  return Object.keys(left).join("\n") === Object.keys(right).join("\n");
}

/**
 * Puts approved translations into an email.
 *
 * With `remoteEnvelope`, the text of the locale copy as Mailchimp has it, a string that is not approved
 * keeps the copy's text instead of going back to the source language. The body comes from the source when
 * the copy has other blocks, or other links in an approved sentence: the source has changed since.
 */
export function buildMailchimpPushEnvelope(input: {
  storedEnvelopeHtml: string;
  remoteEnvelope?: { html: string; htmlTokens: string[] } | null;
  approved: Record<string, string>;
  sourceMergeTokens: readonly string[];
}): MailchimpContentEnvelope {
  const fromSource = restoreMailchimpEnvelopeForPush(
    parseMailchimpEnvelope(applyHtmlIngestTranslations(input.storedEnvelopeHtml, input.approved)),
    input.sourceMergeTokens,
  );
  if (!input.remoteEnvelope) {
    return fromSource;
  }
  const { html: remoteHtml, htmlTokens } = input.remoteEnvelope;
  const remote = restoreMailchimpEnvelopeForPush(parseMailchimpEnvelope(remoteHtml), htmlTokens);
  const head = (field: keyof typeof HEAD_KEYS) =>
    input.approved[HEAD_KEYS[field]]?.trim() ? fromSource[field] : remote[field];

  const approved = restoreApprovedMailchimpTranslations(input.approved, input.sourceMergeTokens);
  const remoteStrings = bodyEntries(remoteHtml);
  const fitsRemote =
    hasSameStrings(remoteStrings, bodyEntries(input.storedEnvelopeHtml)) &&
    Object.entries(remoteStrings).every(
      ([key, text]) => approved[key] === undefined || htmlPlaceholdersMatch(text, approved[key]),
    );
  return {
    subject: head("subject"),
    previewText: head("previewText"),
    fromName: head("fromName"),
    htmlBody: fitsRemote
      ? restoreMailchimpEnvelopeForPush(
          parseMailchimpEnvelope(applyHtmlIngestTranslations(remoteHtml, approved)),
          htmlTokens,
        ).htmlBody
      : fromSource.htmlBody,
  };
}

// oxlint-disable-next-line no-control-regex
const INLINE_TAG_PLACEHOLDER = /\x1eHLHTPH_[0-9A-F]{12}_(\d+)\x1f/g;

/** A copy's link often leads to another address. The string gets the source's tags, in its own order. */
function withSourceTags(source: string, text: string): string {
  const tags = new Map(
    [...source.matchAll(INLINE_TAG_PLACEHOLDER)].map(([tag, index]) => [index, tag]),
  );
  return text.replace(INLINE_TAG_PLACEHOLDER, (tag, index: string) => tags.get(index) ?? tag);
}

/**
 * The translations that a locale copy holds, under the keys of the source file. A string that is still in
 * the source language is left out, and so is the body when it has other blocks than the source.
 */
export function mailchimpCopyTranslations(
  sourceEnvelopeHtml: string,
  copyEnvelopeHtml: string,
): Record<string, string> {
  const copy = extractHtmlIngestEntries(copyEnvelopeHtml);
  const sameBody = hasSameStrings(bodyEntries(sourceEnvelopeHtml), bodyEntries(copyEnvelopeHtml));
  const translations: Record<string, string> = {};
  for (const [key, source] of Object.entries(extractHtmlIngestEntries(sourceEnvelopeHtml))) {
    if (copy[key] === undefined || (key.startsWith(BODY_KEY_PREFIX) && !sameBody)) {
      continue;
    }
    const text = withSourceTags(source, copy[key]);
    if (text.trim() && text !== source && htmlPlaceholdersMatch(source, text)) {
      translations[key] = text;
    }
  }
  return translations;
}

/** Tells whether the text of a locale copy changed in Mailchimp since it was imported or pushed. */
export function hashMailchimpCopyText(copyEnvelopeHtml: string): string {
  return hashMailchimpContent(JSON.stringify(extractHtmlIngestEntries(copyEnvelopeHtml)));
}

export function slugifyMailchimpPathSegment(value: string, fallback: string): string {
  const slug = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || fallback.trim() || "item";
}

export function buildMailchimpSourcePath(input: {
  kind: MailchimpResourceKind;
  id: string;
  name: string;
}): string {
  const folder = input.kind === "campaign" ? "campaigns" : "templates";
  const slug = slugifyMailchimpPathSegment(input.name, input.id);
  return `mailchimp/${folder}/${input.id}/${slug}.html`;
}

export function isMailchimpSourcePath(sourcePath: string): boolean {
  return sourcePath === "mailchimp/" || sourcePath.startsWith("mailchimp/");
}
