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

import type { Page } from "playwright";
import { expect } from "vite-plus/test";

import type { WorkspaceAutomationToolConfig } from "@/lib/agents/workspace-automation-types";
import { db, schema } from "@/lib/database/client";
import { INTERCOM_PIPES_SLUG } from "@/lib/intercom/constants";

import { e2eUrl } from "../constants";
import { readAutomationRuns, waitForAutomationRuns } from "./automation-fixture";
import { createEmulatorWorkosClient, getEmulatorBaseUrl } from "./emulator-client";
import type { EmulatorIdentity } from "./emulator-identity";
import type { NativeProjectFixture } from "./issue-sheet-fixture";
import { requestAs } from "./person-task-fixture";

/** The test controls of docker/intercom-mock-e2e/server.mjs, published on the host. */
const INTERCOM_MOCK_URL = process.env.E2E_INTERCOM_MOCK_URL ?? "http://localhost:4270";

/** The one Help Center there. What it holds depends on the token, so tests share nothing. */
export const INTERCOM_HELP_CENTER = { id: "77", name: "Harbour Help" };
export const INTERCOM_COLLECTIONS = [
  { id: "11", name: "Visits" },
  { id: "12", name: "Boats" },
];

/** An article's text in one language. `body_markdown` comes back with a line break at its end. */
export type IntercomText = {
  title: string;
  description?: string;
  body_markdown: string;
  state?: "published" | "draft";
  /** What an editor sees next to the published text. */
  draft?: { title: string; description: string; body_markdown: string };
  /** Seconds since 1970. */
  updated_at?: number;
};

export type IntercomArticle = {
  id: string;
  parent_ids: number[];
  contents: Record<string, IntercomText>;
};

async function control(method: string, path: string, body?: unknown) {
  const response = await fetch(new URL(path, INTERCOM_MOCK_URL), {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  expect(response.ok, `${method} ${path}: ${response.status}`).toBe(true);
  return response;
}

/** Fills the workspace that a token reaches. The first language is the Help Center's default. */
export async function loadIntercomWorkspace(
  token: string,
  articles: IntercomArticle[],
  { locales = ["en", "fr"], region = "us" }: { locales?: string[]; region?: "us" | "eu" } = {},
) {
  await control("PUT", `/workspaces/${token}`, {
    region,
    locales,
    collections: INTERCOM_COLLECTIONS,
    articles,
  });
}

/**
 * "expired": Intercom refuses the token. "busy": it refuses the next `times` calls. "failing": after
 * `after` more saves, the next `times` saves fail. The app tries a call three times.
 */
export async function setIntercomMode(
  token: string,
  mode: "normal" | "expired" | "busy" | "failing",
  options: { times?: number; after?: number } = {},
) {
  await control("PUT", `/workspaces/${token}/mode`, { mode, ...options });
}

/** Every article as Intercom has it, by id. */
export async function readIntercomArticles(token: string) {
  const response = await control("GET", `/workspaces/${token}/articles`);
  return (await response.json()) as Record<string, IntercomArticle>;
}

/** An editor saves an article's text in one language. */
export async function editIntercomArticle(
  token: string,
  articleId: string,
  locale: string,
  text: Partial<IntercomText>,
) {
  await control("PATCH", `/workspaces/${token}/articles/${articleId}/${locale}`, text);
}

/** An editor publishes an article's draft in one language. */
export async function publishIntercomArticle(token: string, articleId: string, locale: string) {
  await control("POST", `/workspaces/${token}/articles/${articleId}/${locale}/publish`);
}

export async function deleteIntercomArticle(token: string, articleId: string) {
  await control("DELETE", `/workspaces/${token}/articles/${articleId}`);
}

/** The file that an article is imported to. */
export const intercomPath = (slug: string) => `intercom/harbour-help/${slug}.md`;

/** What the app gets when it asks WorkOS for this person's Intercom token. */
export async function readIntercomToken(identity: EmulatorIdentity) {
  const access = await createEmulatorWorkosClient().pipes.getAccessToken({
    provider: INTERCOM_PIPES_SLUG,
    userId: identity.workosUserId,
    organizationId: identity.workosOrganizationId,
  });
  if (!access.active) {
    throw new Error("This person is not connected to Intercom");
  }
  return access.accessToken.accessToken;
}

/** Connects this person to Intercom with a token of the test's, without the sign-in window. */
export async function connectIntercom(identity: EmulatorIdentity) {
  const token = `ic${randomUUID()}`;
  const response = await fetch(
    new URL(`/data-integrations/${INTERCOM_PIPES_SLUG}/api-key`, getEmulatorBaseUrl()),
    {
      method: "PUT",
      headers: {
        authorization: `Bearer ${process.env.WORKOS_API_KEY?.trim() || "sk_test_default"}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        user_id: identity.workosUserId,
        organization_id: identity.workosOrganizationId,
        secret: token,
      }),
    },
  );
  expect(response.ok, await response.text()).toBe(true);
  return token;
}

/** Asks for the Help Centers as this person, as the Integrations page does. */
export function requestHelpCenters(person: { identity: EmulatorIdentity }) {
  return requestAs(person, "GET", "/intercom/help-centers");
}

export type IntercomSettings = Partial<NonNullable<WorkspaceAutomationToolConfig["intercom"]>>;

/**
 * Adds an active automation, started by hand, that imports articles with the account `owner` connected,
 * and the settings the form gives the "Intercom Help Center" tool.
 */
export async function seedIntercomAutomation(
  project: NativeProjectFixture,
  owner: EmulatorIdentity,
  settings: IntercomSettings = {},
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
        intercom: {
          enabled: true,
          workosUserId: owner.workosUserId,
          restEndpoint: "us",
          helpCenterId: INTERCOM_HELP_CENTER.id,
          helpCenterLocales: ["en", "fr"],
          collectionIds: [],
          sourceLocale: "en",
          targetLocales: [],
          includeDrafts: true,
          overwriteIntercomDrafts: true,
          existingTranslationPolicy: "seed_empty",
          ...settings,
        },
      },
    })
    .returning({ id: schema.workspaceAutomations.id });
  return automation!.id;
}

/**
 * Starts a run as the signed-in person and waits until it is over. "push" is what the editor's
 * **Push to Intercom** starts, for these files.
 */
export async function runIntercomAutomation(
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
