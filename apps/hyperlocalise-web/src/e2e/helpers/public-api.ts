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
import { expect, vi } from "vite-plus/test";

import { apiKeysPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/api-keys-page-content.messages";

import { organizationPath } from "../constants";
import { openDialog, openPage } from "../fixtures/browser";
import type { EmulatorIdentity } from "./emulator-identity";
import { uiText } from "./ui-text";

export const PUBLIC_API_URL = process.env.E2E_PUBLIC_API_URL ?? "http://localhost:8081";

/** Creates an API key on the settings page, as the signed-in person, and returns its secret. */
export async function createApiKey(
  page: Page,
  identity: EmulatorIdentity,
  keyName = `E2E key ${randomUUID().slice(0, 8)}`,
) {
  await openPage(
    page,
    organizationPath(identity.organizationSlug, "/settings/api-keys"),
    "page-api-keys",
  );
  const createDialog = await openDialog(
    page,
    page.getByRole("button", { name: uiText(apiKeysPageContentMessages.createButton) }),
    uiText(apiKeysPageContentMessages.createDialogTitle),
  );
  await createDialog.getByLabel(uiText(apiKeysPageContentMessages.keyNameLabel)).fill(keyName);
  await createDialog
    .getByRole("button", { name: uiText(apiKeysPageContentMessages.createKey) })
    .click();

  const createdDialog = page.getByRole("dialog", {
    name: uiText(apiKeysPageContentMessages.createdDialogTitle),
  });
  await createdDialog.waitFor({ state: "visible", timeout: 30_000 });
  const secret = await createdDialog.locator("input").first().inputValue();
  await createdDialog
    .getByRole("button", { name: uiText(apiKeysPageContentMessages.done) })
    .click();
  await createdDialog.waitFor({ state: "hidden" });
  return { keyName, secret };
}

/** Revokes the key with this name on the settings page, which must be open. */
export async function revokeApiKey(page: Page, keyName: string) {
  const row = page.getByRole("row").filter({ hasText: keyName });
  const confirm = await openDialog(
    page,
    row.getByRole("button", { name: uiText(apiKeysPageContentMessages.revoke) }),
    uiText(apiKeysPageContentMessages.revokeDialogTitle),
  );
  await confirm.getByRole("button", { name: uiText(apiKeysPageContentMessages.revokeKey) }).click();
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

/** Time for background work, a file import or a worker Lambda's first start, to finish. */
export const BACKGROUND_WORK = { timeout: 90_000, interval: 1_000 };

type UploadedFile = { id: string; filename: string; byteSize: number };
type ApiString = { id: string; key: string; sourceText: string; filePath: string | null };

/** Uploads a source file to a native project, as JSON unless `filename` says otherwise. */
export async function uploadSourceFile(
  apiKey: string,
  projectId: string,
  sourcePath: string,
  content: string,
  filename = "messages.json",
) {
  const form = new FormData();
  form.set("projectId", projectId);
  form.set("sourcePath", sourcePath);
  const type = filename.endsWith(".json") ? "application/json" : "text/plain";
  form.set("file", new Blob([content], { type }), filename);
  const { file } = await publicApiJson<{ file: UploadedFile }>(apiKey, "/v1/files", 201, {
    method: "POST",
    body: form,
  });
  return file;
}

/** The strings of an uploaded file, once its import has written `count` of them. */
export async function waitForStrings(
  apiKey: string,
  projectId: string,
  sourcePath: string,
  count: number,
) {
  return vi.waitFor(async () => {
    const { strings } = await publicApiJson<{ strings: ApiString[] }>(
      apiKey,
      `/v1/projects/${projectId}/strings?filePath=${encodeURIComponent(sourcePath)}`,
    );
    expect(strings).toHaveLength(count);
    return strings;
  }, BACKGROUND_WORK);
}
