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
import { db, schema } from "@/lib/database/client";
import { eq } from "drizzle-orm";

import type { EmulatorIdentity } from "./emulator-identity";
import type { NativeProjectFixture } from "./issue-sheet-fixture";
import { seedServiceAutomation } from "./marketing-email-fixture";

/** The test controls of docker/loops-mock-e2e/server.mjs, published on the host. */
const LOOPS_MOCK_URL = process.env.E2E_LOOPS_MOCK_URL ?? "http://localhost:4310";

type LoopsMessage = {
  subject: string;
  previewText?: string;
  lmx: string;
  fromName?: string;
  fromEmail?: string;
  languageCode?: string;
  contactPropertiesFallbacks?: Record<string, string>;
};
/** An email to load. `sent`: the campaign went out, or the email is published. */
export type LoopsEmail = LoopsMessage & { id: string; name: string; sent?: boolean };
export type LoopsTeam = {
  /** Whether Loops takes the language of an email. */
  translations?: boolean;
  components?: { id: string; name: string; lmx: string }[];
  transactional?: LoopsEmail[];
  campaigns?: LoopsEmail[];
  /** `emails` is by the id of the workflow's node. */
  workflows?: { id: string; name: string; emails: Record<string, LoopsEmail> }[];
};
export type StoredLoopsEmail = Required<LoopsEmail> & {
  kind: "transactional" | "campaign" | "workflow";
};

async function control(method: string, path: string, body?: unknown) {
  const response = await fetch(new URL(path, LOOPS_MOCK_URL), {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  expect(response.ok, `${method} ${path}: ${response.status}`).toBe(true);
  return response;
}

/** Fills the team that an API key reaches. */
export async function loadLoopsTeam(key: string, team: LoopsTeam) {
  await control("PUT", `/teams/${key}`, team);
}

/**
 * "expired": Loops refuses the key. "busy": it refuses the next `times` calls. "failing": after `after`
 * more saves, the next `times` saves fail. The app tries a save three times, but makes an email once.
 */
export async function setLoopsMode(
  key: string,
  mode: "normal" | "expired" | "busy" | "failing",
  options: { times?: number; after?: number } = {},
) {
  await control("PUT", `/teams/${key}/mode`, { mode, ...options });
}

/** Every email as Loops has it, by name. */
export async function readLoopsEmails(key: string): Promise<Record<string, StoredLoopsEmail>> {
  const response = await control("GET", `/teams/${key}/emails`);
  const emails = (await response.json()) as StoredLoopsEmail[];
  return Object.fromEntries(emails.map((email) => [email.name, email]));
}

/** The texts of an email. */
export function loopsTexts({ subject, previewText, lmx }: LoopsMessage) {
  return { subject, previewText, lmx };
}

/** A marketer changes an email in Loops. */
export async function editLoopsEmail(
  key: string,
  emailId: string,
  change: Partial<Omit<LoopsEmail, "id">>,
) {
  await control("PATCH", `/teams/${key}/emails/${emailId}`, change);
}

export async function deleteLoopsEmail(key: string, emailId: string) {
  await control("DELETE", `/teams/${key}/emails/${emailId}`);
}

export type LoopsSettings = Partial<NonNullable<WorkspaceAutomationToolConfig["loops"]>>;

/** Adds an active automation, started by hand, that imports emails with the key `owner` connected. */
export async function seedLoopsAutomation(
  project: NativeProjectFixture,
  owner: EmulatorIdentity,
  settings: LoopsSettings = {},
) {
  return seedServiceAutomation(project, {
    loops: {
      enabled: true,
      workosUserId: owner.workosUserId,
      sourceLocale: "en",
      transactionalIds: [],
      campaignIds: [],
      workflowIds: [],
      existingTranslationPolicy: "seed_empty",
      overwriteWhenRemoteNewer: true,
      ...settings,
    },
  });
}

/** The project's file of each email that an automation imported, by the email's id. */
export async function readLoopsFiles(automationId: string): Promise<Record<string, string>> {
  const states = await db
    .select({
      sourceId: schema.loopsEmailSyncStates.sourceId,
      sourcePath: schema.loopsEmailSyncStates.sourcePath,
    })
    .from(schema.loopsEmailSyncStates)
    .where(eq(schema.loopsEmailSyncStates.automationId, automationId));
  return Object.fromEntries(states.map(({ sourceId, sourcePath }) => [sourceId, sourcePath]));
}
