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

import { normalizeSourcePath } from "@/lib/file-storage/records";
import { unescapeHtml } from "@/lib/projects/files/html-copy-source";

import { protectBrazeLiquid, protectBrazeLiquidLine, restoreBrazeLiquid } from "./liquid";
import { slugifyBrazePathSegment } from "./names";

export type BrazeTemplateKind = "email_template" | "content_block";
/** The texts of a template by the name that Braze's API gives them. */
export type BrazeTemplateFields = Record<string, string>;

type FieldFormat = "line" | "html" | "lines";

const FIELD_ATTR = "data-hl-braze-field";
const FIELDS: Record<BrazeTemplateKind, ReadonlyArray<{ name: string; format: FieldFormat }>> = {
  email_template: [
    { name: "subject", format: "line" },
    { name: "preheader", format: "line" },
    { name: "body", format: "html" },
    { name: "plaintext_body", format: "lines" },
  ],
  content_block: [{ name: "content", format: "html" }],
};
const PLAIN_LINE = /<p>([\s\S]*?)<\/p>/g;

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function fieldToHtml(value: string, format: FieldFormat): string {
  if (format === "html") {
    return protectBrazeLiquid(value);
  }
  if (format === "line" || !value) {
    return protectBrazeLiquidLine(value, escapeHtml);
  }
  return value
    .split(/\r?\n/)
    .map((line) => `<p>${protectBrazeLiquidLine(line, escapeHtml)}</p>`)
    .join("");
}

function fieldFromHtml(html: string, format: FieldFormat): string {
  if (format === "html") {
    return restoreBrazeLiquid(html);
  }
  const lines = format === "lines" ? [...html.matchAll(PLAIN_LINE)].map((line) => line[1]!) : [];
  return (lines.length > 0 ? lines : [html])
    .map((line) => restoreBrazeLiquid(unescapeHtml(line)))
    .join("\n");
}

function wrapFields(parts: ReadonlyArray<{ name: string; html: string }>): string {
  return [
    "<!doctype html>",
    "<html><body>",
    ...parts.map(({ name, html }) => `<div ${FIELD_ATTR}="${name}">${html}</div>`),
    "</body></html>",
  ].join("");
}

/** The file that people translate: every text of a template, one after the other. */
export function buildBrazeEnvelope(kind: BrazeTemplateKind, fields: BrazeTemplateFields): string {
  return wrapFields(
    FIELDS[kind].map(({ name, format }) => ({
      name,
      html: fieldToHtml(fields[name] ?? "", format),
    })),
  );
}

/** The HTML of each field in an envelope. A body may have tags that it never closes. */
function readFieldHtml(kind: BrazeTemplateKind, envelope: string): Record<string, string> {
  const end = envelope.lastIndexOf("</body></html>");
  const starts = FIELDS[kind].map(({ name }) => {
    const open = `<div ${FIELD_ATTR}="${name}">`;
    const at = envelope.indexOf(open);
    return { name, at, start: at + open.length };
  });
  return Object.fromEntries(
    starts.flatMap(({ name, at, start }, index) => {
      if (at < 0) {
        return [];
      }
      const next = starts.slice(index + 1).find((other) => other.at > at)?.at;
      const inner = envelope.slice(start, next ?? (end < start ? undefined : end));
      return [[name, inner.replace(/<\/div>$/, "")]];
    }),
  );
}

export function readBrazeEnvelope(kind: BrazeTemplateKind, envelope: string): BrazeTemplateFields {
  const html = readFieldHtml(kind, envelope);
  return Object.fromEntries(
    FIELDS[kind].map(({ name, format }) => [name, fieldFromHtml(html[name] ?? "", format)]),
  );
}

/** An envelope for each field by itself. */
export function splitBrazeEnvelope(
  kind: BrazeTemplateKind,
  envelope: string,
): Array<{ name: string; html: string }> {
  const html = readFieldHtml(kind, envelope);
  return FIELDS[kind].map(({ name }) => ({
    name,
    html: wrapFields([{ name, html: html[name] ?? "" }]),
  }));
}

export function hashBrazeContent(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function hashBrazeFields(kind: BrazeTemplateKind, fields: BrazeTemplateFields): string {
  return hashBrazeContent(FIELDS[kind].map(({ name }) => fields[name] ?? "").join("\n"));
}

function brazeSourcePathToken(id: string): string {
  return hashBrazeContent(id).slice(0, 8);
}

export function buildBrazeSourcePath(
  kind: BrazeTemplateKind,
  { id, name }: { id: string; name?: string | null },
): string {
  const folder = kind === "email_template" ? "templates" : "content-blocks";
  const slug = slugifyBrazePathSegment(name ?? "", id);
  return normalizeSourcePath(`braze/${folder}/${slug}-${brazeSourcePathToken(id)}.html`);
}
