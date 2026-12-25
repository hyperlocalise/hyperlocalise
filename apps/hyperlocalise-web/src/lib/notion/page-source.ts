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

import { eq } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { normalizeSourcePath } from "@/lib/file-storage/records";
import { extractHtmlIngestEntries } from "@/lib/projects/files/html-ingest-entries";

import type { NotionClient, NotionPage } from "./client";
import { NOTION_SOURCE_PATH_PREFIX } from "./constants";
import { stableNotionMarkdown, type NotionPageText } from "./page-markdown";
import { rowTexts } from "./row-properties";

const MAX_SLUG_LENGTH = 60;

function slugOf(title: string): string {
  return title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/^-+|-+$/g, "");
}

/**
 * `notion/prices-<id>.html`, or `notion/products/prices-<id>.html` for a row of a database. The id
 * keeps files of equal titles apart.
 */
export function buildNotionSourcePath(input: {
  pageId: string;
  title: string;
  databaseTitle?: string;
}): string {
  const name = [slugOf(input.title), input.pageId.replaceAll("-", "")].filter(Boolean).join("-");
  const folder =
    input.databaseTitle === undefined ? "" : `${slugOf(input.databaseTitle) || "database"}/`;
  return normalizeSourcePath(`${NOTION_SOURCE_PATH_PREFIX}${folder}${name}.html`);
}

export function hashNotionText(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/** A translated page has the title of its source beside other pages, so its language is added. */
export function titleWithLocale(title: string, locale: string): string {
  return `${title} (${locale})`;
}

/** Finds the pages of a push also after the automation that made them was deleted. */
export function hasTitleWithLocale(title: string, locales: readonly string[]): boolean {
  return locales.some((locale) => title.endsWith(titleWithLocale("", locale)));
}

/** Everything a push writes, or Notion has, on one page. */
export function hashNotionPage(text: NotionPageText): string {
  return hashNotionText(
    JSON.stringify([
      text.title,
      text.properties.map(({ name, text: value }) => [name, value]),
      stableNotionMarkdown(text.markdown).trim(),
    ]),
  );
}

/** The strings of a source file, under the keys the project stores them with. */
export function notionSourceEntries(content: string): Record<string, string> {
  return extractHtmlIngestEntries(content);
}

export async function readNotionPageText(
  client: NotionClient,
  page: NotionPage,
): Promise<{ text: NotionPageText; complete: boolean }> {
  const { markdown, complete } = await client.getMarkdown(page.id);
  return {
    text: {
      title: page.title,
      properties: page.dataSourceId ? rowTexts(page) : [],
      markdown,
    },
    complete,
  };
}

/** The pages in Notion that hold translations of this workspace. They are never a source. */
export async function loadNotionTranslationPageIds(organizationId: string): Promise<Set<string>> {
  const states = await db
    .select({ pushRecords: schema.notionPageSyncStates.pushRecords })
    .from(schema.notionPageSyncStates)
    .where(eq(schema.notionPageSyncStates.organizationId, organizationId));
  return new Set(
    states.flatMap(({ pushRecords }) => Object.values(pushRecords).map(({ pageId }) => pageId)),
  );
}
