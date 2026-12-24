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

import type { EmulatorIdentity } from "./emulator-identity";
import type { NativeProjectFixture } from "./issue-sheet-fixture";
import { seedServiceAutomation } from "./marketing-email-fixture";
import { requestAs } from "./person-task-fixture";

/** The test controls of docker/mailchimp-mock-e2e/server.mjs, published on the host. */
const MAILCHIMP_MOCK_URL = process.env.E2E_MAILCHIMP_MOCK_URL ?? "http://localhost:4290";

export type MailchimpCampaign = {
  id: string;
  title: string;
  subject: string;
  preview: string;
  fromName: string;
  html: string;
};

/** `sections` are the parts that people can edit in Mailchimp. */
export type MailchimpTemplate = {
  id: string;
  name: string;
  html: string;
  sections?: Record<string, string>;
};

export type MailchimpAccount = { campaigns: MailchimpCampaign[]; templates: MailchimpTemplate[] };

async function control(method: string, path: string, body?: unknown) {
  const response = await fetch(new URL(path, MAILCHIMP_MOCK_URL), {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  expect(response.ok, `${method} ${path}: ${response.status}`).toBe(true);
  return response;
}

/** Fills the account that a token reaches. */
export async function loadMailchimpAccount(token: string, account: Partial<MailchimpAccount>) {
  await control("PUT", `/accounts/${token}`, account);
}

/**
 * "expired": Mailchimp refuses the token. "busy": it refuses the next `times` calls. "failing": after
 * `after` more saves, the next `times` saves fail. The app tries a call three times.
 */
export async function setMailchimpMode(
  token: string,
  mode: "normal" | "expired" | "busy" | "failing",
  options: { times?: number; after?: number } = {},
) {
  await control("PUT", `/accounts/${token}/mode`, { mode, ...options });
}

/** The account as Mailchimp has it now. */
export async function readMailchimpAccount(token: string): Promise<MailchimpAccount> {
  return (await control("GET", `/accounts/${token}`)).json();
}

/** A marketer changes a campaign in Mailchimp. */
export async function editMailchimpCampaign(
  token: string,
  campaignId: string,
  change: Partial<MailchimpCampaign>,
) {
  await control("PATCH", `/accounts/${token}/campaigns/${campaignId}`, change);
}

export async function deleteMailchimpCampaign(token: string, campaignId: string) {
  await control("DELETE", `/accounts/${token}/campaigns/${campaignId}`);
}

/** Asks for the campaigns to choose from as this person, as the automation's page does. */
export function requestMailchimpLibrary(person: { identity: EmulatorIdentity }) {
  return requestAs(person, "GET", "/mailchimp/library");
}

export type MailchimpSettings = Partial<NonNullable<WorkspaceAutomationToolConfig["mailchimp"]>>;

/** Adds an active automation, started by hand, that imports with the account `owner` connected. */
export async function seedMailchimpAutomation(
  project: NativeProjectFixture,
  owner: EmulatorIdentity,
  settings: MailchimpSettings,
) {
  return seedServiceAutomation(project, {
    mailchimp: {
      enabled: true,
      workosUserId: owner.workosUserId,
      campaignIds: [],
      templateIds: [],
      existingTranslationPolicy: "seed_empty",
      overwriteWhenRemoteNewer: true,
      ...settings,
    },
  });
}
