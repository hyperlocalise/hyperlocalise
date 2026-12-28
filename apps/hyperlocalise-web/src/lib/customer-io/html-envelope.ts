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
import { unescapeHtml } from "@/lib/projects/files/html-copy-source";

import { normalizeSourcePath } from "./source-path";
import type { CustomerIoTranslationMap } from "./translation-map";

/**
 * HTML envelope for Customer.io email actions (mirrors the Braze email
 * envelope convention). The body stays raw HTML; subject and preheader are
 * escaped text. Each field is a `<div data-hl-customer-io-field="…">` block in
 * `<body>` so the HTML ingest pipeline extracts it — `<head>` content is
 * skipped on ingest, so `<title>`/`<meta>` storage would never reach Jobs.
 *
 * Liquid (`{{ }}`, `{% %}`) is intentionally left inline, matching the
 * existing JSON translation-map behavior. Tokenized protection would need
 * sync state to restore on push, and this integration is stateless by design.
 */
export type CustomerIoEmailEnvelope = {
  subject: string;
  preheader_text?: string;
  body: string;
  /**
   * Linked Design Studio email UUID. Present when the action's content is
   * Design Studio component markup: push writes translations through the
   * Design Studio API for this email instead of the App API. Stored as a
   * `<body>` attribute so the HTML text extractor ignores it.
   */
  designStudioEmailId?: string;
};

/**
 * Action types stored as HTML envelopes (raw HTML body plus subject/preheader
 * field blocks for the HTML ingest pipeline). `in_app` carries an HTML body
 * like email; all other localizable types use the JSON translation map.
 */
export function isCustomerIoHtmlActionType(type: string): boolean {
  const normalized = type.trim().toLowerCase();
  return normalized === "email" || normalized === "in_app";
}

const FIELD_ATTR = "data-hl-customer-io-field";
const DESIGN_STUDIO_ATTR = "data-hl-customer-io-design-studio";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function fieldBlock(name: string, value: string): string {
  return `<div ${FIELD_ATTR}="${name}">${value}</div>`;
}

export function serializeCustomerIoEmailEnvelope(fields: CustomerIoEmailEnvelope): string {
  const emailId = fields.designStudioEmailId?.trim() ?? "";
  const bodyOpen = emailId ? `<body ${DESIGN_STUDIO_ATTR}="${escapeHtml(emailId)}">` : "<body>";
  return [
    "<!doctype html>",
    `<html>${bodyOpen}`,
    fieldBlock("subject", escapeHtml(fields.subject)),
    fieldBlock("preheader_text", escapeHtml(fields.preheader_text ?? "")),
    fieldBlock("body", fields.body),
    "</body></html>",
  ].join("");
}

function readFieldInnerHtml(html: string, field: string): string {
  const open = new RegExp(`<div[^>]*${FIELD_ATTR}="${field}"[^>]*>`, "i");
  const match = open.exec(html);
  if (!match) {
    return "";
  }
  const start = match.index + match[0].length;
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

export function parseCustomerIoEmailEnvelope(html: string): CustomerIoEmailEnvelope {
  const envelope: CustomerIoEmailEnvelope = {
    subject: unescapeHtml(readFieldInnerHtml(html, "subject")),
    preheader_text: unescapeHtml(readFieldInnerHtml(html, "preheader_text")) || undefined,
    body: readFieldInnerHtml(html, "body"),
  };
  const emailId = readBodyAttribute(html, DESIGN_STUDIO_ATTR);
  if (emailId) {
    envelope.designStudioEmailId = emailId;
  }
  return envelope;
}

/** Field map used by push merge. Empty strings are omitted so merge can keep remote. */
export function customerIoEmailEnvelopeToMap(
  envelope: CustomerIoEmailEnvelope,
): CustomerIoTranslationMap {
  const map: CustomerIoTranslationMap = {};
  if (envelope.subject) {
    map.subject = envelope.subject;
  }
  if (envelope.preheader_text) {
    map.preheader_text = envelope.preheader_text;
  }
  if (envelope.body) {
    map.body = envelope.body;
  }
  return map;
}

export type CustomerIoHtmlTranslation =
  | { ok: true; map: CustomerIoTranslationMap }
  /** The variant was built from another version of the message, and some texts are not approved. */
  | { ok: false; unapproved: number };

/**
 * The message in another language: the approved texts, written into the variant that Customer.io has.
 * Unapproved texts then keep what the variant says instead of going back to the source language.
 *
 * Texts are found by their position. When the message changed since the variant was written, a position
 * can hold another text, so the variant is written anew from the imported message. That needs every
 * text, because the old variant can't fill the gaps.
 */
export function translateCustomerIoHtml(input: {
  storedEnvelopeHtml: string;
  remote: CustomerIoTranslationMap;
  approved: Record<string, string>;
  /** Texts that nobody has to translate. */
  hiddenKeys?: ReadonlySet<string>;
}): CustomerIoHtmlTranslation {
  const stored = parseCustomerIoEmailEnvelope(input.storedEnvelopeHtml);
  const source = extractHtmlIngestEntries(input.storedEnvelopeHtml);
  const approved = Object.fromEntries(
    Object.entries(input.approved).filter(([key, text]) => key in source && text.trim()),
  );
  const missing = Object.keys(source).filter((key) => !(key in approved));

  const remoteHtml = serializeCustomerIoEmailEnvelope({
    subject: input.remote.subject || stored.subject,
    preheader_text: input.remote.preheader_text || stored.preheader_text,
    body: input.remote.body || stored.body,
    designStudioEmailId: stored.designStudioEmailId,
  });
  const remote = extractHtmlIngestEntries(remoteHtml);
  const approvedTexts = new Set(Object.values(approved));
  const fits =
    Object.keys(source).join() === Object.keys(remote).join() &&
    Object.entries(approved).every(([key, text]) => htmlPlaceholdersMatch(remote[key]!, text)) &&
    // A text that belongs somewhere else now would be there twice.
    missing.every((key) => !approvedTexts.has(remote[key]!));

  const unapproved = missing.filter((key) => !input.hiddenKeys?.has(key)).length;
  if (!fits && unapproved > 0) {
    return { ok: false, unapproved };
  }
  const translated = applyHtmlIngestTranslations(
    fits ? remoteHtml : input.storedEnvelopeHtml,
    approved,
  );
  return { ok: true, map: customerIoEmailEnvelopeToMap(parseCustomerIoEmailEnvelope(translated)) };
}

function readBodyAttribute(html: string, attribute: string): string | null {
  const match = new RegExp(`<body[^>]*${attribute}="([^"]*)"`, "i").exec(html);
  const value = match?.[1]?.trim() ?? "";
  return value ? unescapeHtml(value) : null;
}

export function hashCustomerIoEmailEnvelope(html: string): string {
  return createHash("sha256").update(html).digest("hex");
}

/**
 * Seedable email fields for approved-import. The body holds many HTML text
 * nodes that cannot be matched to a whole-body remote string, so only
 * single-text fields seed — and only on an exact, unique entry-text match
 * (SRX splits or duplicates safely yield nothing).
 */
const SEEDABLE_EMAIL_FIELDS = ["subject", "preheader_text"] as const;

export function seedEntriesForCustomerIoEmailFields(input: {
  sourceHtml: string;
  sourceMap: Record<string, string>;
  remoteMap: Record<string, string>;
}): Record<string, string> {
  const entries = extractHtmlIngestEntries(input.sourceHtml);
  const seeded: Record<string, string> = {};
  for (const field of SEEDABLE_EMAIL_FIELDS) {
    const sourceText = input.sourceMap[field]?.trim();
    const remoteText = input.remoteMap[field]?.trim();
    if (!sourceText || !remoteText) {
      continue;
    }
    const matches = Object.entries(entries).filter(([, text]) => text.trim() === sourceText);
    if (matches.length === 1 && matches[0]) {
      seeded[matches[0][0]] = remoteText;
    }
  }
  return seeded;
}

export function buildCustomerIoEmailSourcePath(input: {
  kind: "broadcasts" | "campaigns" | "newsletters" | "transactional";
  resourceId: string;
  actionId: string;
}): string {
  const resourceSegment = input.resourceId.trim() || input.kind.slice(0, -1);
  const actionSegment = input.actionId.trim() || "action";
  const container =
    input.kind === "broadcasts" || input.kind === "campaigns" ? "actions" : "contents";
  return normalizeSourcePath(
    `customer-io/${input.kind}/${resourceSegment}/${container}/${actionSegment}.html`,
  );
}
