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
import type { Page } from "playwright";
import { expect } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";

import { e2eUrl } from "../constants";
import { readAutomationRuns, waitForAutomationRuns } from "./automation-fixture";
import type { NativeProjectFixture } from "./issue-sheet-fixture";

/** The test controls of docker/zendesk-mock-e2e/server.mjs, published on the host. */
const ZENDESK_MOCK_URL = process.env.E2E_ZENDESK_MOCK_URL ?? "http://localhost:4360";

/** The account that every OAuth client signs in to. */
export const ZENDESK_ACCOUNT = "harbour-e2e";
/** Another brand of the account, with its own help center. */
export const ZENDESK_BRAND = "harbour-shop-e2e";
/** A subdomain that nobody uses. */
export const ZENDESK_VACANT = "vacant-e2e";

export type ZendeskText = { title: string; body: string; draft: boolean; outdated: boolean };

export type ZendeskSeedItem = {
  /** A number, as Zendesk's ids are. */
  id: string;
  /** An article's section, or a section's category. */
  parentId?: string;
  parentSectionId?: string;
  sourceLocale: string;
  texts: Record<string, ZendeskText>;
};

export type ZendeskHelpCenter = { clientId: string; clientSecret: string; subdomain: string };

export const zendeskText = (
  title: string,
  body = "",
  state: Partial<Pick<ZendeskText, "draft" | "outdated">> = {},
): ZendeskText => ({ title, body, draft: false, outdated: false, ...state });

async function control(method: string, path: string, body?: unknown) {
  const response = await fetch(new URL(path, ZENDESK_MOCK_URL), {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  expect(response.ok, `${method} ${path}: ${response.status}`).toBe(true);
  return response;
}

/** The category and sections of every help center. Refunds is inside Orders. */
export const SHOPPING = "10";
export const ORDERS = "20";
export const REFUNDS = "21";
export const ACCOUNT = "30";

const named = (id: string, name: string, place: Partial<ZendeskSeedItem> = {}) => ({
  id,
  sourceLocale: "en-us",
  texts: { "en-us": zendeskText(name) },
  ...place,
});

/** A new help center in Zendesk with these articles, and an OAuth client that reaches it. */
export async function createHelpCenter(
  articles: ZendeskSeedItem[],
  {
    locales = ["en-us", "fr"],
    subdomain = ZENDESK_ACCOUNT,
  }: { locales?: string[]; subdomain?: string } = {},
): Promise<ZendeskHelpCenter> {
  const helpCenter = {
    clientId: `hyperlocalise-${randomUUID()}`,
    clientSecret: `secret-${randomUUID()}`,
    subdomain,
  };
  await control("PUT", `/clients/${helpCenter.clientId}`, {
    secret: helpCenter.clientSecret,
    brand: subdomain,
    locales,
    defaultLocale: "en-us",
    categories: [named(SHOPPING, "Shopping")],
    sections: [
      named(ORDERS, "Orders", { parentId: SHOPPING }),
      named(REFUNDS, "Refunds", { parentId: SHOPPING, parentSectionId: ORDERS }),
      named(ACCOUNT, "Account", { parentId: SHOPPING }),
    ],
    articles,
  });
  return helpCenter;
}

/**
 * "refused": Zendesk refuses the OAuth client. "expired": the token of the run stops working. "busy":
 * Zendesk refuses the next `times` calls. "failing": after `after` more writes, the next `times` fail.
 */
export async function setZendeskMode(
  { clientId }: ZendeskHelpCenter,
  mode: "normal" | "refused" | "expired" | "busy" | "failing",
  options: { times?: number; after?: number } = {},
) {
  await control("PUT", `/clients/${clientId}/mode`, { mode, ...options });
}

/** What Zendesk has of an article, section or category, by language. */
export async function readZendeskItem({ clientId }: ZendeskHelpCenter, id: string) {
  const response = await control("GET", `/clients/${clientId}`);
  const { items } = (await response.json()) as { items: Record<string, ZendeskSeedItem> };
  return items[id]!.texts;
}

/** The translations that the app wrote to Zendesk, in order. */
export async function readZendeskWrites({ clientId }: ZendeskHelpCenter) {
  const response = await control("GET", `/clients/${clientId}`);
  return ((await response.json()) as { writes: { method: string; id: string; locale: string }[] })
    .writes;
}

/** An editor saves these texts of an article in Zendesk, or publishes them. */
export async function editZendeskItem(
  { clientId }: ZendeskHelpCenter,
  id: string,
  texts: Record<string, Partial<ZendeskText>>,
) {
  await control("PATCH", `/clients/${clientId}/items/${id}`, texts);
}

export async function deleteZendeskItem({ clientId }: ZendeskHelpCenter, id: string) {
  await control("DELETE", `/clients/${clientId}/items/${id}`);
}

export const connectionsUrl = (organizationSlug: string, path = "") =>
  e2eUrl(`/api/orgs/${organizationSlug}/zendesk-connections${path}`);

export const connectionPayload = (helpCenter: ZendeskHelpCenter) => ({
  displayName: "Harbour Help",
  subdomain: ZENDESK_ACCOUNT,
  helpCenterSubdomain: helpCenter.subdomain,
  clientId: helpCenter.clientId,
  clientSecret: helpCenter.clientSecret,
});

/** Connects a help center as the signed-in person, and returns the connection's id. */
export async function connectHelpCenter(
  page: Page,
  organizationSlug: string,
  helpCenter: ZendeskHelpCenter,
) {
  const response = await page.request.post(connectionsUrl(organizationSlug), {
    data: connectionPayload(helpCenter),
  });
  expect(response.status(), await response.text()).toBe(201);
  const { zendeskConnection } = (await response.json()) as { zendeskConnection: { id: string } };
  return zendeskConnection.id;
}

export function readConnections(organizationId: string) {
  return db
    .select()
    .from(schema.zendeskConnections)
    .where(eq(schema.zendeskConnections.organizationId, organizationId));
}

type ZendeskToolConfig = NonNullable<
  NonNullable<(typeof schema.workspaceAutomations.$inferInsert)["toolConfig"]>["zendesk"]
>;

/**
 * Adds an active automation, started by hand, that imports a help center, with the settings the form
 * gives the "Zendesk articles" tool.
 */
export async function seedZendeskAutomation(
  project: NativeProjectFixture,
  connectionId: string,
  settings: Partial<ZendeskToolConfig> = {},
) {
  const [automation] = await db
    .insert(schema.workspaceAutomations)
    .values({
      organizationId: project.organizationId,
      authorUserId: project.userId,
      projectId: project.projectId,
      name: "Translate articles",
      instructions: "Import the articles.",
      triggerConfig: { mode: "manual" },
      repositoryTarget: { kind: "none" },
      toolConfig: {
        zendesk: {
          enabled: true,
          connectionId,
          sectionIds: [],
          targetLocales: [],
          includeDrafts: false,
          existingTranslationPolicy: "seed_empty",
          publishTranslations: false,
          overwriteRemoteChanges: false,
          ...settings,
        },
      },
    })
    .returning();
  return automation!;
}

/** Changes the Zendesk settings of an automation, as its form does. */
export async function changeZendeskSettings(
  automation: Awaited<ReturnType<typeof seedZendeskAutomation>>,
  settings: Partial<ZendeskToolConfig>,
) {
  await db
    .update(schema.workspaceAutomations)
    .set({ toolConfig: { zendesk: { ...automation.toolConfig.zendesk!, ...settings } } })
    .where(eq(schema.workspaceAutomations.id, automation.id));
}

/**
 * Starts a run as the signed-in person and waits until it is over. "push" is what the editor's
 * **Push to Zendesk** starts, for these files.
 */
export async function runZendeskAutomation(
  page: Page,
  project: NativeProjectFixture,
  automationId: string,
  push?: { sourcePaths: string[] },
) {
  const { length } = await readAutomationRuns(automationId);
  const response = await page.request.post(
    e2eUrl(`/api/orgs/${project.organizationSlug}/automations/${automationId}/runs`),
    {
      data: {
        idempotencyKey: `e2e:${randomUUID()}`,
        ...(push ? { inputSnapshot: { operation: "push_approved", ...push } } : {}),
      },
    },
  );
  expect(response.ok(), await response.text()).toBe(true);
  return waitForAutomationRuns(automationId, length + 1);
}

/** The strings of one imported file, by their source text. */
export async function readFileStrings(projectId: string, sourcePath: string) {
  const keys = schema.projectTranslationKeys;
  const files = schema.repositorySourceFiles;
  const rows = await db
    .select({ id: keys.id, sourceText: keys.sourceText })
    .from(keys)
    .innerJoin(files, eq(files.id, keys.repositorySourceFileId))
    .where(and(eq(files.projectId, projectId), eq(files.sourcePath, sourcePath)));
  return new Map(rows.map(({ id, sourceText }) => [sourceText, id]));
}

/** The translations of one file, by source text. French by default. */
export async function readFileTranslations(
  projectId: string,
  sourcePath: string,
  targetLocale = "fr-FR",
) {
  const translations = schema.projectTranslations;
  const rows = await db
    .select({
      keyId: translations.translationKeyId,
      text: translations.text,
      status: translations.status,
    })
    .from(translations)
    .where(
      and(eq(translations.projectId, projectId), eq(translations.targetLocale, targetLocale)),
    );
  const byKey = new Map(rows.map(({ keyId, ...translation }) => [keyId, translation]));
  return Object.fromEntries(
    [...(await readFileStrings(projectId, sourcePath))].flatMap(([sourceText, id]) => {
      const translation = byKey.get(id);
      return translation ? [[sourceText, translation]] : [];
    }),
  );
}

/** Adds approved translations to one file, by source text, in place of the ones it has. */
export async function approveFileTranslations(
  { organizationId, projectId }: NativeProjectFixture,
  sourcePath: string,
  targetLocale: string,
  texts: Record<string, string>,
) {
  const strings = await readFileStrings(projectId, sourcePath);
  for (const [sourceText, text] of Object.entries(texts)) {
    const translationKeyId = strings.get(sourceText);
    if (!translationKeyId) {
      throw new Error(`${sourcePath} has no string "${sourceText}"`);
    }
    const value = { text, status: "approved" as const };
    await db
      .delete(schema.projectTranslations)
      .where(
        and(
          eq(schema.projectTranslations.translationKeyId, translationKeyId),
          eq(schema.projectTranslations.targetLocale, targetLocale),
        ),
      );
    await db
      .insert(schema.projectTranslations)
      .values({ organizationId, projectId, translationKeyId, targetLocale, ...value });
  }
}
