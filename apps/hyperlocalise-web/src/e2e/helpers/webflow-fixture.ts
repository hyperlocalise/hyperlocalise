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

import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import { expect } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";

import { e2eUrl } from "../constants";
import { readAutomationRuns, waitForAutomationRuns } from "./automation-fixture";
import type { EmulatorIdentity } from "./emulator-identity";
import type { NativeProjectFixture } from "./issue-sheet-fixture";
import { requestAs } from "./person-task-fixture";

/** The test controls of docker/webflow-mock-e2e/server.mjs, published on the host. */
const WEBFLOW_MOCK_URL = process.env.E2E_WEBFLOW_MOCK_URL ?? "http://localhost:4220";

export const POSTS = "posts";
/** A collection that a test does not connect. */
export const AUTHORS = "authors";
/** The choices of a post's Topic field. Webflow keeps the id in the item. */
export const TOPIC_ID = "66f6e966c9e1dc700a857ca3";

export type FieldData = Record<string, unknown>;

export type SeedItem = {
  id: string;
  /** The item's fields by language. One without the site's first language is not an item. */
  fieldData: Record<string, FieldData>;
};

type WebflowVariant = {
  fieldData: FieldData;
  isDraft: boolean;
  lastPublished: string | null;
};

export type WebflowSite = { siteId: string; token: string };

async function control(method: string, path: string, body?: unknown) {
  const response = await fetch(new URL(path, WEBFLOW_MOCK_URL), {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  expect(response.ok, `${method} ${path}: ${response.status}`).toBe(true);
  return response;
}

const field = (slug: string, type: string) => ({ id: slug, slug, displayName: slug, type });

/** A new site in Webflow with posts and authors, and a token that reaches it. English comes first. */
export async function createSite(
  items: SeedItem[],
  locales: { tag: string; enabled?: boolean }[] = [{ tag: "en-US" }, { tag: "fr-FR" }],
): Promise<WebflowSite> {
  const site = { siteId: `site${randomUUID().slice(0, 8)}`, token: `ws-${randomUUID()}` };
  await control("PUT", `/tokens/${site.token}`, {
    siteId: site.siteId,
    displayName: "Harbour site",
    locales,
    collections: [
      {
        id: `${site.siteId}-${POSTS}`,
        displayName: "Blog posts",
        slug: POSTS,
        fields: [
          field("name", "PlainText"),
          field("slug", "PlainText"),
          field("summary", "PlainText"),
          field("body", "RichText"),
          {
            ...field("topic", "Option"),
            validations: { options: [{ id: TOPIC_ID, name: "Sailing" }] },
          },
          field("photo", "Image"),
        ],
        items,
      },
      {
        id: `${site.siteId}-${AUTHORS}`,
        displayName: "Authors",
        slug: AUTHORS,
        fields: [field("name", "PlainText"), field("slug", "PlainText")],
        items: [
          {
            id: `${site.siteId}-author`,
            fieldData: { [locales[0]!.tag]: { name: "Robin", slug: "robin" } },
          },
        ],
      },
    ],
  });
  return site;
}

export const collectionId = (site: WebflowSite, slug: string) => `${site.siteId}-${slug}`;

/** The file that an item is imported to. */
export const itemPath = (site: WebflowSite, slug: string) =>
  `webflow/${site.siteId}/${collectionId(site, POSTS)}/${slug}.json`;

/**
 * "expired": Webflow refuses the token. "busy": it refuses the next `times` calls. "failing": after
 * `after` more writes, the next `times` writes fail.
 */
export async function setWebflowMode(
  site: WebflowSite,
  mode: "normal" | "expired" | "busy" | "failing",
  options: { times?: number; after?: number } = {},
) {
  await control("PUT", `/tokens/${site.token}/mode`, { mode, ...options });
}

/** An item as Webflow has it, by language. */
export async function readItem(site: WebflowSite, itemId: string) {
  const response = await control("GET", `/sites/${site.siteId}`);
  const { items } = (await response.json()) as {
    items: Record<string, Record<string, WebflowVariant>>;
  };
  return items[itemId]!;
}

/** An editor saves these fields of an item in Webflow, in one language. */
export async function editItem(
  site: WebflowSite,
  itemId: string,
  locale: string,
  fieldData: FieldData,
) {
  await control("PATCH", `/sites/${site.siteId}/items/${itemId}`, { locale, fieldData });
}

export async function deleteItem(site: WebflowSite, itemId: string) {
  await control("DELETE", `/sites/${site.siteId}/items/${itemId}`);
}

/** The connections of a workspace, which go-svc serves. */
export function readConnections(organizationId: string) {
  return db
    .select()
    .from(schema.webflowConnections)
    .where(eq(schema.webflowConnections.organizationId, organizationId));
}

export const connectionPayload = (site: WebflowSite) => ({
  displayName: "Harbour site",
  siteId: site.siteId,
  collectionIds: [collectionId(site, POSTS)],
  siteToken: site.token,
});

/** Connects a site as this person, and returns the connection's id. */
export async function connectSite(person: EmulatorIdentity, site: WebflowSite) {
  const { status, body } = await requestAs(
    { identity: person },
    "POST",
    "/webflow-connections",
    connectionPayload(site),
  );
  expect(status, JSON.stringify(body)).toBe(201);
  return (body.webflowConnection as { id: string }).id;
}

type WebflowToolConfig = NonNullable<
  NonNullable<(typeof schema.workspaceAutomations.$inferInsert)["toolConfig"]>["webflow"]
>;

/**
 * Adds an active automation, started by hand, that imports a site's posts, with the settings the
 * form gives the "Webflow CMS items" tool.
 */
export async function seedWebflowAutomation(
  project: NativeProjectFixture,
  site: WebflowSite,
  connectionId: string,
  settings: Partial<WebflowToolConfig> = {},
) {
  const [automation] = await db
    .insert(schema.workspaceAutomations)
    .values({
      organizationId: project.organizationId,
      authorUserId: project.userId,
      projectId: project.projectId,
      name: "Translate posts",
      instructions: "Import the posts.",
      triggerConfig: { mode: "manual" },
      repositoryTarget: { kind: "none" },
      toolConfig: {
        webflow: {
          enabled: true,
          connectionId,
          siteId: site.siteId,
          collectionIds: [collectionId(site, POSTS)],
          sourceLocale: "en-US",
          targetLocales: [],
          existingTranslationPolicy: "seed_empty",
          runQa: true,
          publishOnPush: false,
          ...settings,
        },
      },
    })
    .returning({ id: schema.workspaceAutomations.id });
  return automation!.id;
}

/**
 * Starts a run as the signed-in person and waits until it is over. "push" is what the editor's
 * **Push to Webflow** starts, for these files.
 */
export async function runWebflowAutomation(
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
