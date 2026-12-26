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
import { randomInt, randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import { expect } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";

import { e2eUrl } from "../constants";
import { readAutomationRuns, waitForAutomationRuns } from "./automation-fixture";
import type { EmulatorIdentity } from "./emulator-identity";
import type { NativeProjectFixture } from "./issue-sheet-fixture";
import { requestAs } from "./person-task-fixture";

/** The test controls of docker/storyblok-mock-e2e/server.mjs, published on the host. */
const STORYBLOK_MOCK_URL = process.env.E2E_STORYBLOK_MOCK_URL ?? "http://localhost:4230";

/** The first language of every space, which has no code in Storyblok. */
export const DEFAULT_LANGUAGE = "default";

/** A story's text by key, as Storyblok exports it. */
export type StoryTexts = Record<string, string>;

export type SeedStory = {
  /** A number, as Storyblok's ids are. */
  id: string;
  /** The story's address, with its folders. */
  fullSlug: string;
  texts: { default: StoryTexts } & Record<string, StoryTexts>;
};

export type StoryblokSpace = { spaceId: string; token: string; region: "eu" | "us" };

async function control(method: string, path: string, body?: unknown) {
  const response = await fetch(new URL(path, STORYBLOK_MOCK_URL), {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  expect(response.ok, `${method} ${path}: ${response.status}`).toBe(true);
  return response;
}

/** A new space in Storyblok, in the United States, and a token that reaches it. */
export async function createSpace(
  stories: SeedStory[],
  {
    languages = [{ code: "fr", name: "French" }],
    canExport = true,
  }: { languages?: { code: string; name: string }[]; canExport?: boolean } = {},
): Promise<StoryblokSpace> {
  const space = {
    spaceId: String(randomInt(1_000_000, 1_000_000_000)),
    token: `pat-${randomUUID()}`,
    region: "us" as const,
  };
  await control("PUT", `/tokens/${space.token}`, {
    spaceId: space.spaceId,
    name: "Harbour space",
    region: space.region,
    canExport,
    languages,
    stories,
  });
  return space;
}

/** The file that a story is imported to. */
export const storyPath = (space: StoryblokSpace, fullSlug: string) =>
  `storyblok/${space.spaceId}/${fullSlug}.json`;

/**
 * "expired": Storyblok refuses the token. "busy": it refuses the next `times` calls. "failing": after
 * `after` more writes, the next `times` writes fail.
 */
export async function setStoryblokMode(
  space: StoryblokSpace,
  mode: "normal" | "expired" | "busy" | "failing",
  options: { times?: number; after?: number } = {},
) {
  await control("PUT", `/tokens/${space.token}/mode`, { mode, ...options });
}

/** The text of a story as Storyblok has it, by language. */
export async function readStory(space: StoryblokSpace, storyId: string) {
  const response = await control("GET", `/spaces/${space.spaceId}`);
  const { stories } = (await response.json()) as { stories: Record<string, SeedStory> };
  return stories[storyId]!.texts;
}

/** An editor saves these texts of a story in Storyblok, in one language, or moves the story. */
export async function editStory(
  space: StoryblokSpace,
  storyId: string,
  change: { language?: string; texts?: StoryTexts; fullSlug?: string },
) {
  await control("PATCH", `/spaces/${space.spaceId}/stories/${storyId}`, change);
}

export async function deleteStory(space: StoryblokSpace, storyId: string) {
  await control("DELETE", `/spaces/${space.spaceId}/stories/${storyId}`);
}

/** The connections of a workspace, which go-svc serves. */
export function readConnections(organizationId: string) {
  return db
    .select()
    .from(schema.storyblokConnections)
    .where(eq(schema.storyblokConnections.organizationId, organizationId));
}

export const connectionPayload = (space: StoryblokSpace) => ({
  displayName: "Harbour space",
  spaceId: space.spaceId,
  region: space.region,
  folderSlugs: [],
  accessToken: space.token,
});

/** Connects a space as this person, and returns the connection's id. */
export async function connectSpace(person: EmulatorIdentity, space: StoryblokSpace) {
  const { status, body } = await requestAs(
    { identity: person },
    "POST",
    "/storyblok-connections",
    connectionPayload(space),
  );
  expect(status, JSON.stringify(body)).toBe(201);
  return (body.storyblokConnection as { id: string }).id;
}

type StoryblokToolConfig = NonNullable<
  NonNullable<(typeof schema.workspaceAutomations.$inferInsert)["toolConfig"]>["storyblok"]
>;

/**
 * Adds an active automation, started by hand, that imports a space's stories, with the settings the
 * form gives the "Storyblok stories" tool.
 */
export async function seedStoryblokAutomation(
  project: NativeProjectFixture,
  connectionId: string,
  settings: Partial<StoryblokToolConfig> = {},
) {
  const [automation] = await db
    .insert(schema.workspaceAutomations)
    .values({
      organizationId: project.organizationId,
      authorUserId: project.userId,
      projectId: project.projectId,
      name: "Translate stories",
      instructions: "Import the stories.",
      triggerConfig: { mode: "manual" },
      repositoryTarget: { kind: "none" },
      toolConfig: {
        storyblok: {
          enabled: true,
          connectionId,
          folderSlugs: [],
          targetLocales: [],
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
 * **Push to Storyblok** starts, for these files.
 */
export async function runStoryblokAutomation(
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
