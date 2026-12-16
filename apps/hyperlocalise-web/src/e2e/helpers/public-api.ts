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

import { organizationPath } from "../constants";
import { openDialog, openPageWithHeading } from "../fixtures/browser";
import type { EmulatorIdentity } from "./emulator-identity";

const PUBLIC_API_URL = process.env.E2E_PUBLIC_API_URL ?? "http://localhost:8081";

/** Creates an API key on the settings page, as the signed-in person, and returns its secret. */
export async function createApiKey(
  page: Page,
  identity: EmulatorIdentity,
  keyName = `E2E key ${randomUUID().slice(0, 8)}`,
) {
  await openPageWithHeading(
    page,
    organizationPath(identity.organizationSlug, "/settings/api-keys"),
    "API keys",
  );
  const createDialog = await openDialog(
    page,
    page.getByRole("button", { name: "Create API key" }),
    "Create API key",
  );
  await createDialog.getByLabel("Key name").fill(keyName);
  await createDialog.getByRole("button", { name: "Create key" }).click();

  const createdDialog = page.getByRole("dialog", { name: "API key created" });
  await createdDialog.waitFor({ state: "visible", timeout: 30_000 });
  const secret = await createdDialog.locator("input").first().inputValue();
  await createdDialog.getByRole("button", { name: "Done" }).click();
  await createdDialog.waitFor({ state: "hidden" });
  return { keyName, secret };
}

/** Revokes the key with this name on the settings page, which must be open. */
export async function revokeApiKey(page: Page, keyName: string) {
  const row = page.getByRole("row").filter({ hasText: keyName });
  const confirm = await openDialog(
    page,
    row.getByRole("button", { name: "Revoke" }),
    "Revoke API key",
  );
  await confirm.getByRole("button", { name: "Revoke key" }).click();
  // The dialog closes once the key is revoked. Until then it hides the page behind it from role
  // lookups, so the row already counts as hidden.
  await confirm.waitFor({ state: "hidden", timeout: 30_000 });
  await row.waitFor({ state: "hidden", timeout: 30_000 });
}

/** Calls public-api with a key, or without one when `apiKey` is null. */
export async function publicApiRequest(apiKey: string | null, path: string, init?: RequestInit) {
  const headers = new Headers(init?.headers);
  if (apiKey) {
    headers.set("x-api-key", apiKey);
  }
  return fetch(new URL(path, PUBLIC_API_URL), { ...init, headers });
}

/** Calls public-api and returns its JSON, or fails with the status and answer it got. */
export async function publicApiJson<T>(
  apiKey: string,
  path: string,
  expectedStatus = 200,
  init?: RequestInit,
): Promise<T> {
  const response = await publicApiRequest(apiKey, path, init);
  const text = await response.text();
  if (response.status !== expectedStatus) {
    throw new Error(
      `${init?.method ?? "GET"} ${path} answered ${response.status}, not ${expectedStatus}: ${text}`,
    );
  }
  return JSON.parse(text) as T;
}
