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

import { GSC_PIPES_SLUG } from "@/lib/gsc/constants";

import { createEmulatorWorkosClient } from "./emulator-client";
import type { EmulatorIdentity } from "./emulator-identity";

/** docker/google-drive-mock-e2e/server.mjs plays Google Search Console too. */
const GOOGLE_MOCK_CONTROL_URL = process.env.E2E_GOOGLE_DRIVE_MOCK_URL ?? "http://localhost:4240";

/** What people searched on one day, and how the site did. */
export type SearchConsoleRow = {
  daysAgo: number;
  query: string;
  page: string;
  /** Three small letters, such as "fra". */
  country: string;
  clicks: number;
  impressions: number;
  position: number;
};

export type SearchConsoleSite = {
  /** "sc-domain:example.com" or "https://example.com/". */
  siteUrl: string;
  rows?: SearchConsoleRow[];
  /** What Google knows of a page, by its address. */
  pages?: Record<string, string>;
};

async function control(accountId: string, path: string, body: unknown) {
  const response = await fetch(
    `${GOOGLE_MOCK_CONTROL_URL}/accounts/${encodeURIComponent(accountId)}${path}`,
    { method: "PUT", body: JSON.stringify(body) },
  );
  if (!response.ok) {
    throw new Error(`google-drive-mock PUT ${path} returned ${response.status}`);
  }
}

/**
 * Connects Search Console for a person whose Google account, named `accountId`, has these sites. The
 * app connects it in a widget that talks to WorkOS itself, which the emulator doesn't play.
 */
export async function connectSearchConsole(
  identity: EmulatorIdentity,
  accountId: string,
  sites: SearchConsoleSite[],
) {
  const token = `search-console-token-${randomUUID()}`;
  await createEmulatorWorkosClient().pipes.createUserConnectedAccount({
    slug: GSC_PIPES_SLUG,
    userId: identity.workosUserId,
    organizationId: identity.workosOrganizationId,
    accessToken: token,
  });
  await control(accountId, "", { token, files: [] });
  await setSearchConsoleSites(accountId, sites);
}

export function setSearchConsoleSites(accountId: string, sites: SearchConsoleSite[]) {
  return control(accountId, "/search-console", { sites });
}

/** "revoked": the person took the app's access away at Google. "fail": Google answers 503. */
export function setGoogleMode(accountId: string, mode: "normal" | "fail" | "revoked") {
  return control(accountId, "/mode", { mode });
}
