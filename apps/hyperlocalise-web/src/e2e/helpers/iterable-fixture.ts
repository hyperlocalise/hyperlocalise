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

import { expect } from "vite-plus/test";

import type { WorkspaceAutomationToolConfig } from "@/lib/agents/workspace-automation-types";
import { db, schema } from "@/lib/database/client";
import { ITERABLE_PIPES_SLUG, type IterableRegion } from "@/lib/iterable/constants";

import type { EmulatorIdentity } from "./emulator-identity";
import type { NativeProjectFixture } from "./issue-sheet-fixture";
import { connectWithToken, seedServiceAutomation } from "./marketing-email-fixture";
import { requestAs } from "./person-task-fixture";

/** The test controls of docker/iterable-mock-e2e/server.mjs, published on the host. */
const ITERABLE_MOCK_URL = process.env.E2E_ITERABLE_MOCK_URL ?? "http://localhost:4320";

/** What a template has in one language. The medium says which fields. */
export type IterableContent = {
  subject?: string;
  preheaderText?: string;
  html?: string;
  plainText?: string;
  title?: string;
  message?: string;
  inboxMetadata?: { title?: string; subtitle?: string; icon?: string; saveToInbox?: boolean };
};

/** Without `editorType`, an email or in-app message is made with the drag-and-drop editor. */
export type IterableTemplate = {
  id: number;
  medium: "Email" | "InApp" | "Push" | "SMS";
  name: string;
  editorType?: string;
  /** What is the same in every language, such as the sender. */
  settings?: Record<string, unknown>;
  content: Record<string, IterableContent>;
};

export type IterableSnippet = { name: string; content: string; variables?: string[] };

export type IterableProject = {
  region: IterableRegion;
  locales: string[];
  templates: IterableTemplate[];
  snippets: IterableSnippet[];
};

async function control(method: string, path: string, body?: unknown) {
  const response = await fetch(new URL(path, ITERABLE_MOCK_URL), {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  expect(response.ok, `${method} ${path}: ${response.status}`).toBe(true);
  return response;
}

/** Fills the project that an API key reaches. Other keys are unknown to Iterable. */
export async function loadIterableProject(key: string, project: Partial<IterableProject>) {
  await control("PUT", `/projects/${key}`, project);
}

/**
 * "expired": Iterable refuses the key. "busy": it refuses the next `times` calls. "failing": after
 * `after` more saves, the next `times` saves fail. The app tries a call three times.
 */
export async function setIterableMode(
  key: string,
  mode: "normal" | "expired" | "busy" | "failing",
  options: { times?: number; after?: number } = {},
) {
  await control("PUT", `/projects/${key}/mode`, { mode, ...options });
}

/** The project as Iterable has it now. */
export async function readIterableProject(
  key: string,
): Promise<Pick<IterableProject, "templates" | "snippets">> {
  return (await control("GET", `/projects/${key}`)).json();
}

/** A marketer renames a template in Iterable, or changes its text in one language. */
export async function editIterableTemplate(
  key: string,
  templateId: number,
  change: { name?: string; locale?: string; content?: IterableContent },
) {
  await control("PATCH", `/projects/${key}/templates/${templateId}`, change);
}

export async function deleteIterableTemplate(key: string, templateId: number) {
  await control("DELETE", `/projects/${key}/templates/${templateId}`);
}

/** Asks for the templates to choose from as this person, as the automation's page does. */
export function requestIterableLibrary(person: { identity: EmulatorIdentity }) {
  return requestAs(person, "GET", "/iterable/library");
}

/** Connects this person to Iterable with a key of the test's, and returns the key. */
export async function connectIterable(
  owner: EmulatorIdentity,
  organizationId: string,
  region: IterableRegion = "us",
) {
  const key = await connectWithToken(owner, ITERABLE_PIPES_SLUG, `e2e${randomUUID()}`);
  await db
    .insert(schema.iterableConnectionSettings)
    .values({ organizationId, workosUserId: owner.workosUserId, region });
  return key;
}

export type IterableSettings = Partial<NonNullable<WorkspaceAutomationToolConfig["iterable"]>>;

/** Adds an active automation, started by hand, that imports with the project `owner` connected. */
export async function seedIterableAutomation(
  project: NativeProjectFixture,
  owner: EmulatorIdentity,
  settings: IterableSettings,
) {
  return seedServiceAutomation(project, {
    iterable: {
      enabled: true,
      workosUserId: owner.workosUserId,
      templateIds: [],
      snippetIds: [],
      existingTranslationPolicy: "seed_empty",
      ...settings,
    },
  });
}
