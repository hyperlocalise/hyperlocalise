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
import { safeJsonParse } from "@/lib/primitives/safeJsonParse/safeJsonParse";
import { unescapeHtml } from "@/lib/projects/files/html-copy-source";
import {
  applyHtmlIngestTranslations,
  extractHtmlIngestEntries,
} from "@/lib/projects/files/html-ingest-entries";

import type { ZendeskItemKind } from "./constants";
import { ZENDESK_SOURCE_PATH_PREFIX } from "./zendesk-push-item";

/** The text of an article, section or category in one language. */
export type ZendeskItemText = { title: string; body: string };

function escapeHtmlText(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

/**
 * The source file of an item. An article is a web page with its title in the head and its own HTML
 * as the body. Sections and categories are plain text, so they are JSON.
 */
export function buildZendeskSourceFile(kind: ZendeskItemKind, text: ZendeskItemText): string {
  if (kind === "article") {
    return `<!doctype html>\n<html>\n<head>\n<meta charset="utf-8">\n<title>${escapeHtmlText(text.title)}</title>\n</head>\n<body>${text.body}</body>\n</html>\n`;
  }
  return `${JSON.stringify(
    { name: text.title, ...(text.body.trim() ? { description: text.body } : {}) },
    null,
    2,
  )}\n`;
}

function parseArticlePage(html: string): ZendeskItemText | null {
  const title = /<title>([\s\S]*?)<\/title>/.exec(html)?.[1];
  const bodyStart = html.indexOf("<body>");
  const bodyEnd = html.lastIndexOf("</body>");
  if (title === undefined || bodyStart < 0 || bodyEnd < bodyStart) {
    return null;
  }
  return {
    title: unescapeHtml(title).trim(),
    body: html.slice(bodyStart + "<body>".length, bodyEnd),
  };
}

function parseTextFile(content: string): Record<string, string> {
  const parsed = safeJsonParse(content);
  if (!parsed.ok || typeof parsed.value !== "object" || parsed.value === null) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(parsed.value).filter(
      (entry): entry is [string, string] =>
        typeof entry[1] === "string" && entry[1].trim().length > 0,
    ),
  );
}

/** The strings of a source file, under the keys the project stores them with. */
export function zendeskSourceEntries(
  kind: ZendeskItemKind,
  content: string,
): Record<string, string> {
  return kind === "article" ? extractHtmlIngestEntries(content) : parseTextFile(content);
}

/** Puts translations into the source file and reads the item's text from it. */
export function composeZendeskTranslation(input: {
  kind: ZendeskItemKind;
  sourceContent: string;
  translations: Record<string, string>;
}): ZendeskItemText | null {
  if (input.kind === "article") {
    return parseArticlePage(applyHtmlIngestTranslations(input.sourceContent, input.translations));
  }
  const source = parseTextFile(input.sourceContent);
  const name = input.translations.name ?? source.name;
  return name === undefined
    ? null
    : { title: name, body: input.translations.description ?? source.description ?? "" };
}

/**
 * What a translation in Zendesk says for each string of the source. Keys of an article are
 * positions, so a translation with other blocks than the source has no safe match: null. Text equal
 * to the source is left out, since it is not translated.
 */
export function existingZendeskEntries(input: {
  kind: ZendeskItemKind;
  sourceContent: string;
  translation: ZendeskItemText;
}): Record<string, string> | null {
  const source = zendeskSourceEntries(input.kind, input.sourceContent);
  const target = zendeskSourceEntries(
    input.kind,
    buildZendeskSourceFile(input.kind, input.translation),
  );
  if (
    input.kind === "article" &&
    Object.keys(source).toSorted().join("\n") !== Object.keys(target).toSorted().join("\n")
  ) {
    return null;
  }
  return Object.fromEntries(
    Object.entries(target).filter(
      ([key, value]) => source[key] !== undefined && source[key] !== value,
    ),
  );
}

export function hashZendeskText(text: ZendeskItemText): string {
  return createHash("sha256")
    .update(JSON.stringify([text.title, text.body]))
    .digest("hex");
}

const FOLDERS: Record<ZendeskItemKind, string> = {
  article: "articles",
  section: "sections",
  category: "categories",
};

const MAX_SLUG_LENGTH = 80;

/** `zendesk/acme/articles/123-reset-your-password.html`. The id keeps files of equal titles apart. */
export function buildZendeskSourcePath(input: {
  helpCenterSubdomain: string;
  kind: ZendeskItemKind;
  itemId: string;
  title: string;
}): string {
  const slug = input.title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/^-+|-+$/g, "");
  const name = slug ? `${input.itemId}-${slug}` : input.itemId;
  const extension = input.kind === "article" ? "html" : "json";
  return normalizeSourcePath(
    `${ZENDESK_SOURCE_PATH_PREFIX}${input.helpCenterSubdomain}/${FOLDERS[input.kind]}/${name}.${extension}`,
  );
}
