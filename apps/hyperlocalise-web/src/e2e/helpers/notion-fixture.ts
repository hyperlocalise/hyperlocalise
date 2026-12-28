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

import type { WorkspaceAutomationToolConfig } from "@/lib/agents/workspace-automation-types";
import { db, schema } from "@/lib/database/client";

import { runCron } from "./cron";
import { createEmulatorWorkosClient } from "./emulator-client";
import type { EmulatorIdentity } from "./emulator-identity";
import type { NativeProjectFixture } from "./issue-sheet-fixture";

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
  /** Set on a row of a database, with the text of each column by its name. */
  databaseId?: string;
  values?: Record<string, string>;
};

/** A database in Notion. `columns` holds the type of each by its name. */
export type NotionDatabase = {
  id: string;
  title: string;
  columns: Record<string, "title" | "rich_text" | "select">;
};

/** What one person shared with the app in Notion. */
export type NotionAccount = {
  id: string;
  pages: NotionPage[];
  databases?: NotionDatabase[];
  /** Files that Notion stores, by path below `NOTION_FILES_URL`. */
  files?: Record<string, string>;
};

/** Where Notion keeps the files that people upload to a page. */
export const NOTION_FILES_URL = "https://prod-files-secure.s3.us-west-2.amazonaws.com";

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
  await control("PUT", account, "", { ...account, token });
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

/** All pages of the account as they are in Notion now, also those that the app made. */
export async function readNotionPages(account: NotionAccount): Promise<NotionPage[]> {
  const response = await fetch(`${NOTION_MOCK_CONTROL_URL}/accounts/${account.id}/pages`);
  return ((await response.json()) as { pages: NotionPage[] }).pages;
}

/** The page with this title as it is in Notion now. */
export async function readNotionPage(account: NotionAccount, title: string) {
  const found = (await readNotionPages(account)).filter((page) => page.title === title);
  if (found.length !== 1) {
    throw new Error(`Notion has ${found.length} pages with the title "${title}"`);
  }
  return found[0]!;
}

/** The changes that the app asked Notion for, oldest first. */
export async function readNotionWrites(account: NotionAccount) {
  const response = await fetch(`${NOTION_MOCK_CONTROL_URL}/accounts/${account.id}/requests`);
  const { requests } = (await response.json()) as {
    requests: Array<{ method: string; path: string; body: Record<string, unknown> }>;
  };
  return requests.filter(({ method, path }) => method !== "GET" && !/(search|query)$/.test(path));
}

type NotionToolConfig = NonNullable<WorkspaceAutomationToolConfig["notion"]>;

/** An automation that translates pages into the languages of the project. */
export async function seedNotionAutomation(
  project: NativeProjectFixture,
  identity: EmulatorIdentity,
  sources: Array<{ kind: "page" | "database"; id: string; title: string }>,
  settings: Partial<NotionToolConfig> = {},
) {
  const [automation] = await db
    .insert(schema.workspaceAutomations)
    .values({
      organizationId: project.organizationId,
      authorUserId: project.userId,
      projectId: project.projectId,
      name: "Translate pages",
      instructions: "Import the pages.",
      triggerConfig: { mode: "manual" },
      repositoryTarget: { kind: "none" },
      toolConfig: {
        notion: {
          enabled: true,
          workosUserId: identity.workosUserId,
          sources,
          includeSubpages: false,
          targetLocales: [],
          overwriteRemoteChanges: false,
          ...settings,
        },
      },
    })
    .returning();
  return automation!;
}

/** Changes the Notion settings of an automation, as its form does. */
export async function changeNotionSettings(
  automation: Awaited<ReturnType<typeof seedNotionAutomation>>,
  settings: Partial<NotionToolConfig>,
) {
  await db
    .update(schema.workspaceAutomations)
    .set({ toolConfig: { notion: { ...automation.toolConfig.notion!, ...settings } } })
    .where(eq(schema.workspaceAutomations.id, automation.id));
}

/** The file that a page becomes in the project. A row is in the folder of its database. */
export function notionFilePath(page: NotionPage, folder = "") {
  const name = page.title.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-");
  return `notion/${folder}${name}-${page.id.replaceAll("-", "")}.html`;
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
