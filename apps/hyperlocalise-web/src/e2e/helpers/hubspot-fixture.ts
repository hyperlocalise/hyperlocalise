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

/** The test controls of docker/hubspot-mock-e2e/server.mjs, published on the host. */
const HUBSPOT_MOCK_URL = process.env.E2E_HUBSPOT_MOCK_URL ?? "http://localhost:4062";

export type HubspotEmail = {
  id: string;
  name: string;
  language: string;
  subject: string;
  clonedFrom?: string;
  isPublished?: boolean;
  content: { widgets: Record<string, { id: string; body: { html?: string; value?: string } }> };
  /** What a marketer sees next to the published text. */
  draft?: Omit<HubspotEmail, "id">;
};

export async function hubspotControl(method: string, path: string, body?: unknown) {
  const response = await fetch(new URL(path, HUBSPOT_MOCK_URL), {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  expect(response.ok, `${method} ${path}: ${response.status}`).toBe(true);
  return response;
}

/** An email as HubSpot keeps it: its preview text is a widget, and so is each block of its body. */
export function hubspotEmail(
  id: string,
  name: string,
  { subject, preview, ...blocks }: { subject: string; preview: string } & Record<string, string>,
  fields: Partial<HubspotEmail> = {},
): HubspotEmail {
  const modules = Object.entries(blocks).map(([block, html]) => [
    block,
    {
      id: block,
      name: block,
      type: "module",
      body: { html, hs_wrapper_css: { "padding-top": "10px" } },
    },
  ]);
  return {
    id,
    name,
    language: "en",
    subject,
    content: {
      widgets: {
        preview_text: {
          id: "preview_text",
          name: "preview_text",
          type: "text",
          body: { value: preview },
        },
        ...Object.fromEntries(modules),
      },
    },
    ...fields,
  };
}

/** The subject, preview text and body blocks of an email. */
export function hubspotTexts({ subject, content }: Pick<HubspotEmail, "subject" | "content">) {
  const { preview_text: preview, ...blocks } = content.widgets;
  return {
    subject,
    preview: preview?.body.value,
    ...Object.fromEntries(Object.entries(blocks).map(([id, { body }]) => [id, body.html])),
  };
}

/** Fills the account that a token reaches. */
export async function loadHubspotAccount(token: string, emails: HubspotEmail[]) {
  await hubspotControl("PUT", `/accounts/${token}`, { emails });
}

/**
 * "expired": HubSpot refuses the token. "busy": it refuses the next `times` calls. "failing": after
 * `after` more saves, the next `times` saves fail. The app tries a call three times.
 */
export async function setHubspotMode(
  token: string,
  mode: "normal" | "expired" | "busy" | "failing",
  options: { times?: number; after?: number } = {},
) {
  await hubspotControl("PUT", `/accounts/${token}/mode`, { mode, ...options });
}

/** Every email as HubSpot has it, by name. */
export async function readHubspotEmails(token: string) {
  const response = await hubspotControl("GET", `/accounts/${token}/emails`);
  const emails = Object.values((await response.json()) as Record<string, HubspotEmail>);
  return Object.fromEntries(emails.map((email) => [email.name, email]));
}

/** A marketer changes an email in HubSpot. `widgets` is the HTML of body blocks, by id. */
export async function editHubspotEmail(
  token: string,
  emailId: string,
  change: { name?: string; subject?: string; preview?: string; widgets?: Record<string, string> },
) {
  await hubspotControl("PATCH", `/accounts/${token}/emails/${emailId}`, change);
}

export async function deleteHubspotEmail(token: string, emailId: string) {
  await hubspotControl("DELETE", `/accounts/${token}/emails/${emailId}`);
}

/** Asks for the emails to choose from as this person, as the automation's page does. */
export function requestHubspotLibrary(person: { identity: EmulatorIdentity }) {
  return requestAs(person, "GET", "/hubspot/library");
}

export type HubspotSettings = Partial<NonNullable<WorkspaceAutomationToolConfig["hubspot"]>>;

/** Adds an active automation, started by hand, that imports emails with the account `owner` connected. */
export async function seedHubspotAutomation(
  project: NativeProjectFixture,
  owner: EmulatorIdentity,
  settings: HubspotSettings,
) {
  return seedServiceAutomation(project, {
    hubspot: {
      enabled: true,
      workosUserId: owner.workosUserId,
      sourceLocale: "en",
      emailIds: [],
      formIds: [],
      blogPostIds: [],
      landingPageIds: [],
      websitePageIds: [],
      messageTemplateIds: [],
      existingTranslationPolicy: "seed_empty",
      overwriteWhenRemoteNewer: true,
      ...settings,
    },
  });
}
