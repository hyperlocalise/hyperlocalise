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
import { expect } from "vite-plus/test";

import type { WorkspaceAutomationToolConfig } from "@/lib/agents/workspace-automation-types";
import { BRAZE_PIPES_SLUG, type BrazeRestEndpoint } from "@/lib/braze/constants";
import { db, schema } from "@/lib/database/client";

import type { EmulatorIdentity } from "./emulator-identity";
import type { NativeProjectFixture } from "./issue-sheet-fixture";
import { connectWithToken, seedServiceAutomation } from "./marketing-email-fixture";
import { requestAs } from "./person-task-fixture";

/** The test controls of docker/braze-mock-e2e/server.mjs, published on the host. */
const BRAZE_MOCK_URL = process.env.E2E_BRAZE_MOCK_URL ?? "http://localhost:4350";

/** The one Braze cluster that the mock gateway answers for. */
export const BRAZE_CLUSTER: BrazeRestEndpoint = "iad-03";

type BrazeItem = { id: string; name: string; updated_at?: string };
export type BrazeTemplate = BrazeItem & {
  subject: string;
  preheader?: string;
  body: string;
  plaintext_body?: string;
  dragAndDrop?: boolean;
};
export type BrazeBlock = BrazeItem & { content: string; state?: string };
/** `source` and each language of `locales` hold texts by id. A message without `locales` has no languages. */
export type BrazeMessage = {
  name: string;
  source: Record<string, string>;
  locales?: Record<string, Record<string, string>>;
};
export type BrazeCampaign = BrazeItem & { draft: boolean; messages: Record<string, BrazeMessage> };
export type BrazeCanvas = BrazeItem & {
  draft: boolean;
  steps: Array<{ id: string; name: string; messages: Record<string, BrazeMessage> }>;
};
type BrazeAccount = {
  templates: BrazeTemplate[];
  blocks: BrazeBlock[];
  campaigns: BrazeCampaign[];
  canvases: BrazeCanvas[];
};

async function control(method: string, path: string, body?: unknown) {
  const response = await fetch(new URL(path, BRAZE_MOCK_URL), {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  expect(response.ok, `${method} ${path}: ${response.status}`).toBe(true);
  return response;
}

/** Fills the account that an API key reaches. */
export async function loadBrazeAccount(key: string, account: Partial<BrazeAccount>) {
  await control("PUT", `/accounts/${key}`, account);
}

/** The account as Braze has it, templates and Content Blocks by name. */
export async function readBrazeAccount(key: string) {
  const account = (await (await control("GET", `/accounts/${key}`)).json()) as BrazeAccount;
  const byName = <T extends BrazeItem>(items: T[]): Record<string, T> =>
    Object.fromEntries(items.map((item) => [item.name, item]));
  return {
    ...account,
    templates: byName(account.templates),
    blocks: byName(account.blocks),
  };
}

/** The texts of a template, without empty ones. */
export function brazeTexts(template: BrazeTemplate | undefined) {
  const { subject, preheader, body, plaintext_body } = template ?? {};
  return Object.fromEntries(
    Object.entries({ subject, preheader, body, plaintext_body }).filter(([, text]) => text),
  );
}

/**
 * "expired": Braze refuses the key. "busy": it refuses the next `times` calls. "failing": after
 * `after` more saves, the next `times` saves fail. The app tries a call three times, but does not send
 * a failed save of a template again. The key may not call the paths in `denied`.
 */
export async function setBrazeMode(
  key: string,
  mode: "normal" | "expired" | "busy" | "failing",
  options: { times?: number; after?: number; denied?: string[] } = {},
) {
  await control("PUT", `/accounts/${key}/mode`, { mode, ...options });
}

/** A marketer changes an item in Braze. */
export async function editBraze<List extends keyof BrazeAccount>(
  key: string,
  list: List,
  id: string,
  change: Partial<BrazeAccount[List][number]>,
) {
  await control("PATCH", `/accounts/${key}/${list}/${id}`, change);
}

export async function deleteInBraze(key: string, list: "templates" | "blocks", id: string) {
  await control("DELETE", `/accounts/${key}/${list}/${id}`);
}

/** Connects this person to Braze with a new API key, without the Integrations page. */
export async function connectBraze(identity: EmulatorIdentity, project: NativeProjectFixture) {
  const key = await connectWithToken(identity, BRAZE_PIPES_SLUG);
  await db
    .insert(schema.brazeConnectionSettings)
    .values({
      organizationId: project.organizationId,
      workosUserId: identity.workosUserId,
      restEndpoint: BRAZE_CLUSTER,
    })
    .onConflictDoNothing();
  return key;
}

/** Asks for the templates to choose from as this person, as the automation's page does. */
export function requestBrazeLibrary(person: { identity: EmulatorIdentity }) {
  return requestAs(person, "GET", "/braze/library");
}

type ToolConfig<Key extends "braze" | "brazeCampaigns"> = Partial<
  NonNullable<WorkspaceAutomationToolConfig[Key]>
>;
export type BrazeSettings = ToolConfig<"braze">;

const SHARED_SETTINGS = {
  enabled: true,
  sourceLocale: "en",
  existingTranslationPolicy: "seed_empty",
  overwriteWhenRemoteNewer: true,
} as const;

/** Adds an active automation, started by hand, that imports templates with the account `owner` connected. */
export async function seedBrazeAutomation(
  project: NativeProjectFixture,
  owner: EmulatorIdentity,
  settings: BrazeSettings,
) {
  return seedServiceAutomation(project, {
    braze: {
      ...SHARED_SETTINGS,
      workosUserId: owner.workosUserId,
      templateIds: [],
      contentBlockIds: [],
      ...settings,
    },
  });
}

/** The same for campaigns and Canvases. */
export async function seedBrazeCampaignAutomation(
  project: NativeProjectFixture,
  owner: EmulatorIdentity,
  settings: ToolConfig<"brazeCampaigns"> = {},
) {
  return seedServiceAutomation(project, {
    brazeCampaigns: {
      ...SHARED_SETTINGS,
      workosUserId: owner.workosUserId,
      campaignIds: [],
      canvasIds: [],
      ...settings,
    },
  });
}
