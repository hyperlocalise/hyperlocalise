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
import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";

import { runCron } from "./cron";
import { createEmulatorWorkosClient } from "./emulator-client";
import type { EmulatorIdentity } from "./emulator-identity";

/** The test controls of docker/notion-mock-e2e/server.mjs, published on the host. */
const NOTION_MOCK_CONTROL_URL = process.env.E2E_NOTION_MOCK_URL ?? "http://localhost:4490";
const NOTION_PIPES_SLUG = "notion";
/** Longer than go-svc waits before it reads a linked page again (`guidelineSourceCheckEvery`). */
const CHECK_IS_DUE_MS = 2 * 60 * 60 * 1000;

/** A page in Notion. One without `parentId` is at the top of the workspace. */
export type NotionPage = {
  id: string;
  title: string;
  /** In Notion's own flavor of Markdown. */
  markdown: string;
  icon?: string;
  parentId?: string;
  trashed?: boolean;
  /** Notion cut the page, and a part of it can't be read. */
  incomplete?: boolean;
};

/** What one person shared with the app in Notion. */
export type NotionAccount = { id: string; pages: NotionPage[] };

export function notionPage(title: string, markdown: string, parent?: NotionPage): NotionPage {
  return { id: randomUUID(), title, markdown, ...(parent ? { parentId: parent.id } : {}) };
}

/** A link to a page, as a person copies it in Notion. */
export function notionPageLink(page: NotionPage) {
  return `https://www.notion.so/${page.title.replaceAll(" ", "-")}-${page.id.replaceAll("-", "")}?pvs=4`;
}

async function control(
  method: "PUT" | "DELETE",
  account: NotionAccount,
  path: string,
  body?: unknown,
) {
  const response = await fetch(`${NOTION_MOCK_CONTROL_URL}/accounts/${account.id}${path}`, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(`notion-mock ${method} ${path} returned ${response.status}`);
  }
}

/**
 * Connects Notion for the person, and makes `account` what they shared. The row on the Integrations
 * page can't do this here: it shows the WorkOS widget, which the emulator does not serve.
 */
export async function connectNotion(identity: EmulatorIdentity, account: NotionAccount) {
  const token = `notion-token-${randomUUID()}`;
  await createEmulatorWorkosClient().pipes.createUserConnectedAccount({
    slug: NOTION_PIPES_SLUG,
    userId: identity.workosUserId,
    organizationId: identity.workosOrganizationId,
    accessToken: token,
  });
  await control("PUT", account, "", { token, pages: account.pages });
}

/** Changes the fields given of a page, as someone in Notion does. */
export async function changeNotionPage(
  account: NotionAccount,
  page: NotionPage,
  fields: Partial<Omit<NotionPage, "id">>,
) {
  await control("PUT", account, `/pages/${page.id}`, fields);
}

/** The person no longer shares the page with the app, or deleted it for good. */
export async function stopSharingNotionPage(account: NotionAccount, page: NotionPage) {
  await control("DELETE", account, `/pages/${page.id}`);
}

/** "fail": Notion has an outage. "revoked": the person took the app's access away in Notion. */
export async function setNotionMode(account: NotionAccount, mode: "normal" | "fail" | "revoked") {
  await control("PUT", account, "/mode", { mode });
}

/** Runs the scheduled check of linked guidelines, with those of this workspace due. */
export async function checkLinkedGuidelines(organizationId: string) {
  const sources = schema.guidelineDocumentSources;
  await db
    .update(sources)
    .set({ attemptedAt: new Date(Date.now() - CHECK_IS_DUE_MS) })
    .where(eq(sources.organizationId, organizationId));
  await runCron("guideline-ingest-sweep");
}

/** The guideline that follows a page, with what is stored about the page. */
export async function linkedGuideline(organizationId: string, title: string) {
  const { guidelineDocuments: documents, guidelineDocumentSources: sources } = schema;
  const [row] = await db
    .select({
      id: documents.id,
      content: documents.content,
      version: documents.version,
      errorCode: sources.errorCode,
      linkedTo: sources.externalId,
    })
    .from(documents)
    .leftJoin(sources, eq(sources.documentId, documents.id))
    .where(and(eq(documents.organizationId, organizationId), eq(documents.title, title)));
  return row ?? null;
}
