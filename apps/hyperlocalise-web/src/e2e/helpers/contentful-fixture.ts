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

import { asc, eq } from "drizzle-orm";
import type { Page } from "playwright";
import { expect } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";

import { e2eUrl } from "../constants";
import type { NativeProjectFixture } from "./issue-sheet-fixture";

/** The test controls of docker/contentful-mock-e2e/server.mjs, published on the host. */
const CONTENTFUL_MOCK_URL = process.env.E2E_CONTENTFUL_MOCK_URL ?? "http://localhost:4170";

export const ARTICLE = "article";
/** A content type that a test does not connect. */
export const BANNER = "banner";
/** The languages a space has unless a test asks for others. */
const SPACE_LOCALES = ["en-US", "fr-FR"];

/** A field's values by language. */
export type FieldValues = Record<string, unknown>;

type Metadata = { tags: unknown[]; concepts?: unknown[] };

type ContentfulEntry = {
  sys: { version: number; publishedVersion?: number };
  fields: Record<string, FieldValues>;
  metadata: Metadata;
};

type ContentfulSpaceState = {
  entries: Record<string, ContentfulEntry>;
  /** Each file with its bytes, by language. */
  assets: Record<string, { fields: { file: Record<string, { base64: string }> } }>;
  webhooks: { url: string; filters: unknown[] }[];
};

/** What the app answered to a webhook. */
type Delivery = { url: string; status: number; body: Record<string, unknown> };

export type ContentfulSpace = { spaceId: string; token: string };

export type SeedEntry = {
  id: string;
  contentType?: string;
  fields: Record<string, FieldValues>;
  metadata?: Metadata;
};

async function control(method: string, path: string, body?: unknown) {
  const response = await fetch(new URL(path, CONTENTFUL_MOCK_URL), {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  expect(response.ok, `${method} ${path}: ${response.status}`).toBe(true);
  return response;
}

const text = (id: string, type: string, localized = true) => ({ id, name: id, type, localized });

/** A new space in Contentful with articles and banners, and a token that reaches it. */
export async function createSpace(
  entries: SeedEntry[],
  options: { locales?: string[]; images?: Record<string, Uint8Array> } = {},
): Promise<ContentfulSpace> {
  const space = { spaceId: `space${randomUUID().slice(0, 8)}`, token: `CFPAT-${randomUUID()}` };
  await control("PUT", `/tokens/${space.token}`, {
    spaceId: space.spaceId,
    locales: (options.locales ?? SPACE_LOCALES).map((code, index) => ({
      code,
      name: code,
      default: index === 0,
    })),
    contentTypes: [
      {
        id: ARTICLE,
        name: "Article",
        displayField: "title",
        fields: [
          text("title", "Symbol"),
          text("summary", "Text"),
          text("body", "RichText"),
          { ...text("keywords", "Array"), items: { type: "Symbol" } },
          { ...text("hero", "Link"), linkType: "Asset" },
          text("slug", "Symbol", false),
        ],
      },
      { id: BANNER, name: "Banner", fields: [text("title", "Symbol")] },
    ],
    entries: entries.map((entry) => ({ contentType: ARTICLE, ...entry })),
    assets: Object.entries(options.images ?? {}).map(([id, image]) => ({
      id,
      title: { "en-US": id },
      files: {
        "en-US": {
          fileName: `${id}.png`,
          contentType: "image/png",
          base64: Buffer.from(image).toString("base64"),
        },
      },
    })),
  });
  return space;
}

/** "expired": Contentful refuses the token. "busy": it refuses the next `times` calls. */
export async function setContentfulMode(
  space: ContentfulSpace,
  mode: "normal" | "expired" | "busy",
  times?: number,
) {
  await control("PUT", `/tokens/${space.token}/mode`, { mode, times });
}

export async function readSpace(space: ContentfulSpace) {
  const response = await control("GET", `/spaces/${space.spaceId}`);
  return (await response.json()) as ContentfulSpaceState;
}

/** The values of an entry's fields in one language. A field without one is left out. */
export async function readEntryIn(space: ContentfulSpace, entryId: string, locale: string) {
  const { fields } = (await readSpace(space)).entries[entryId]!;
  return Object.fromEntries(
    Object.entries(fields)
      .filter(([, values]) => locale in values)
      .map(([field, values]) => [field, values[locale]]),
  );
}

/** An editor saves these values in Contentful, without publishing them. */
export async function editEntry(
  space: ContentfulSpace,
  entryId: string,
  fields: Record<string, FieldValues>,
) {
  await control("PATCH", `/spaces/${space.spaceId}/entries/${entryId}`, { fields });
}

export async function deleteEntry(space: ContentfulSpace, entryId: string) {
  await control("DELETE", `/spaces/${space.spaceId}/entries/${entryId}`);
}

/** An editor publishes an entry. Returns what the app answered to each webhook that was sent. */
export async function publishEntry(
  space: ContentfulSpace,
  entryId: string,
  environmentId?: string,
): Promise<Delivery[]> {
  const path = `/spaces/${space.spaceId}/entries/${entryId}/publish`;
  const response = await control("POST", path, { environmentId });
  return ((await response.json()) as { deliveries: Delivery[] }).deliveries;
}

/** Contentful sends its last event again. */
export async function redeliver(space: ContentfulSpace): Promise<Delivery[]> {
  const response = await control("POST", `/spaces/${space.spaceId}/redeliver`);
  return ((await response.json()) as { deliveries: Delivery[] }).deliveries;
}

export const connectionsUrl = (organizationSlug: string, path = "") =>
  e2eUrl(`/api/orgs/${organizationSlug}/contentful-connections${path}`);

export const connectionPayload = (space: ContentfulSpace) => ({
  displayName: "Help articles",
  spaceId: space.spaceId,
  environmentId: "master",
  contentTypeIds: [ARTICLE],
  accessToken: space.token,
});

/** Connects a space as the signed-in person, and returns the connection's id. */
export async function connectSpace(page: Page, organizationSlug: string, space: ContentfulSpace) {
  const response = await page.request.post(connectionsUrl(organizationSlug), {
    data: connectionPayload(space),
  });
  expect(response.status(), await response.text()).toBe(201);
  const { contentfulConnection } = (await response.json()) as {
    contentfulConnection: { id: string };
  };
  return contentfulConnection.id;
}

export function readConnections(organizationId: string) {
  return db
    .select()
    .from(schema.contentfulConnections)
    .where(eq(schema.contentfulConnections.organizationId, organizationId));
}

type ContentfulToolConfig = NonNullable<
  (typeof schema.workspaceAutomations.$inferInsert)["toolConfig"]
>["contentful"];

/**
 * Adds an active automation that translates each published entry, with the settings the form gives
 * the "Contentful translate" tool.
 */
export async function seedContentfulAutomation(
  project: NativeProjectFixture,
  connectionId: string,
  settings: Partial<NonNullable<ContentfulToolConfig>> = {},
) {
  const [automation] = await db
    .insert(schema.workspaceAutomations)
    .values({
      organizationId: project.organizationId,
      authorUserId: project.userId,
      projectId: project.projectId,
      name: "Translate articles",
      instructions: "Translate the published entry.",
      triggerConfig: { mode: "contentful" },
      repositoryTarget: { kind: "none" },
      toolConfig: {
        contentful: {
          enabled: true,
          connectionId,
          sourceLocale: "en-US",
          targetLocales: ["fr-FR"],
          contentTypeIds: [ARTICLE],
          fieldMode: "auto",
          overwriteDraftLocales: false,
          runQa: true,
          writeDrafts: true,
          ...settings,
        },
      },
    })
    .returning({ id: schema.workspaceAutomations.id });
  return automation!.id;
}

/** The translations of a run by field and language, with their state. */
export async function readTranslatedFields(automationRunId: string) {
  const items = schema.contentfulTranslationRunItems;
  const runs = schema.contentfulTranslationRuns;
  const rows = await db
    .select({ field: items.fieldId, locale: items.locale, status: items.status })
    .from(items)
    .innerJoin(runs, eq(items.runId, runs.id))
    .where(eq(runs.workspaceAutomationRunId, automationRunId))
    .orderBy(asc(items.fieldId), asc(items.locale));
  return rows.map(({ field, locale, status }) => `${field} ${locale} ${status}`);
}

/** What a run of the automation did in Contentful. */
export async function readContentfulRun(automationRunId: string) {
  const [run] = await db
    .select()
    .from(schema.contentfulTranslationRuns)
    .where(eq(schema.contentfulTranslationRuns.workspaceAutomationRunId, automationRunId));
  return run;
}
