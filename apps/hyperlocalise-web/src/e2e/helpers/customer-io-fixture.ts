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
import { CUSTOMER_IO_PIPES_SLUG, type CustomerIoRegion } from "@/lib/customer-io/constants";
import { db, schema } from "@/lib/database/client";

import type { EmulatorIdentity } from "./emulator-identity";
import type { NativeProjectFixture } from "./issue-sheet-fixture";
import { connectWithToken, seedServiceAutomation } from "./marketing-email-fixture";

const CUSTOMER_IO_MOCK_URL = process.env.E2E_CUSTOMER_IO_MOCK_URL ?? "http://localhost:4330";

type CustomerIoText = {
  subject?: string;
  preheader_text?: string;
  title?: string;
  body?: string;
};
/** What a message says in each language. "" is the default one. */
type CustomerIoTexts = Record<string, CustomerIoText>;
type CustomerIoMessage = CustomerIoText & {
  id: string;
  name?: string;
  type: "email" | "push" | "twilio" | "webhook" | "in_app";
  /** Whether the message belongs to a Design Studio email. */
  managed?: boolean;
  languages?: CustomerIoTexts;
};
type CustomerIoResource = { id: string; name: string; messages: CustomerIoMessage[] };
export type CustomerIoWorkspace = {
  region?: CustomerIoRegion;
  campaigns?: CustomerIoResource[];
  broadcasts?: CustomerIoResource[];
  newsletters?: CustomerIoResource[];
  transactional?: CustomerIoResource[];
  /** Design Studio emails. */
  studio?: (CustomerIoText & { id: string; name: string; languages?: CustomerIoTexts })[];
};

async function control(method: string, path: string, body?: unknown) {
  const response = await fetch(new URL(path, CUSTOMER_IO_MOCK_URL), {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  expect(response.ok, `${method} ${path}: ${response.status}`).toBe(true);
  return response;
}

/** Fills the workspace that this App API key reaches. */
export async function loadCustomerIo(key: string, workspace: CustomerIoWorkspace) {
  await control("PUT", `/workspaces/${key}`, workspace);
}

/** docker/customer-io-mock-e2e/server.mjs says what each mode does. */
export async function setCustomerIoMode(
  key: string,
  mode: "normal" | "expired" | "busy" | "failing",
  options: { times?: number; after?: number; path?: string } = {},
) {
  await control("PUT", `/workspaces/${key}/mode`, { mode, ...options });
}

/** What each message and each Design Studio email says now, by its id. */
export async function readCustomerIo(key: string) {
  const response = await control("GET", `/workspaces/${key}`);
  return (await response.json()) as Record<"messages" | "studio", Record<string, CustomerIoTexts>>;
}

/** What a marketer saves in Customer.io. A language that the message lacks is added. */
export async function editCustomerIoMessage(key: string, id: string, texts: CustomerIoTexts) {
  await control("PATCH", `/workspaces/${key}/messages/${id}`, texts);
}

/** Connects Customer.io without the page: the key in WorkOS, the region with us. */
export async function connectCustomerIo(
  project: NativeProjectFixture,
  { workosUserId, ...owner }: EmulatorIdentity,
  workspace: CustomerIoWorkspace,
) {
  const key = await connectWithToken({ workosUserId, ...owner }, CUSTOMER_IO_PIPES_SLUG);
  await loadCustomerIo(key, workspace);
  await db.insert(schema.customerIoConnectionSettings).values({
    organizationId: project.organizationId,
    workosUserId,
    region: workspace.region ?? "us",
  });
  return key;
}

export type CustomerIoSettings = Partial<NonNullable<WorkspaceAutomationToolConfig["customerIo"]>>;

/** An automation that imports from Customer.io with the owner's key. Without ids, it imports all. */
export async function seedCustomerIoAutomation(
  project: NativeProjectFixture,
  owner: EmulatorIdentity,
  settings: CustomerIoSettings = {},
  jobs = false,
) {
  return seedServiceAutomation(project, {
    customerIo: {
      enabled: true,
      workosUserId: owner.workosUserId,
      sourceLocale: "en",
      broadcastIds: [],
      campaignIds: [],
      newsletterIds: [],
      transactionalMessageIds: [],
      broadcastActions: {},
      campaignActions: {},
      newsletterActions: {},
      transactionalMessageActions: {},
      existingTranslationPolicy: "seed_empty",
      overwriteWhenRemoteNewer: true,
      ...settings,
    },
    ...(jobs
      ? { createNativeTmsJob: { enabled: true, useProjectTargetLocales: true, targetLocales: [] } }
      : {}),
  });
}
