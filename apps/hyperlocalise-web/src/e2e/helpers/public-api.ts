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

import type { Locator, Page } from "playwright";
import { expect, vi } from "vite-plus/test";

import { apiKeysPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/api-keys-page-content.messages";

import { organizationPath } from "../constants";
import { openDialog, openPage } from "../fixtures/browser";
import type { EmulatorIdentity } from "./emulator-identity";
import { uiText } from "./ui-text";

export const PUBLIC_API_URL = process.env.E2E_PUBLIC_API_URL ?? "http://localhost:8081";

/** Opens the API keys settings page, as the signed-in person, and its Create dialog. */
export async function openCreateApiKeyDialog(page: Page, identity: EmulatorIdentity) {
  await openPage(
    page,
    organizationPath(identity.organizationSlug, "/settings/api-keys"),
    "page-api-keys",
  );
  return openDialog(
    page,
    page.getByRole("button", { name: uiText(apiKeysPageContentMessages.createButton) }),
    uiText(apiKeysPageContentMessages.createDialogTitle),
  );
}

/** Ticks these scopes, such as `files:read`, in an API key dialog and clears the others. */
async function chooseScopes(dialog: Locator, scopes: readonly string[]) {
  for (const checkbox of await dialog.getByRole("checkbox").all()) {
    // A scope's checkbox is named after the scope, in every language.
    const scope = await checkbox.getAttribute("aria-label");
    await checkbox.setChecked(scopes.includes(scope ?? ""));
  }
}

/**
 * Creates an API key on the settings page, as the signed-in person, and returns its secret. It
 * gets every scope the person's role allows, or only `scopes`.
 */
export async function createApiKey(
  page: Page,
  identity: EmulatorIdentity,
  scopes?: readonly string[],
) {
  const keyName = `E2E key ${randomUUID().slice(0, 8)}`;
  const createDialog = await openCreateApiKeyDialog(page, identity);
  await createDialog.getByLabel(uiText(apiKeysPageContentMessages.keyNameLabel)).fill(keyName);
  if (scopes) {
    await chooseScopes(createDialog, scopes);
  }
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

/** Gives the key with this name these scopes only, on the settings page, which must be open. */
export async function editApiKeyScopes(page: Page, keyName: string, scopes: readonly string[]) {
  const row = page.getByRole("row").filter({ hasText: keyName });
  const dialog = await openDialog(
    page,
    row.getByRole("button", { name: uiText(apiKeysPageContentMessages.edit) }),
    uiText(apiKeysPageContentMessages.editTitle),
  );
  await chooseScopes(dialog, scopes);
  await dialog.getByRole("button", { name: uiText(apiKeysPageContentMessages.save) }).click();
  // The dialog closes once the new scopes are saved.
  await dialog.waitFor({ state: "hidden", timeout: 30_000 });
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

/** Media types of the uploads the flows send; any other file goes as plain text, as before. */
const UPLOAD_TYPES: Record<string, string> = {
  ".json": "application/json",
  ".png": "image/png",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

/**
 * Uploads a source file to a native project, as JSON unless `filename` says otherwise. Office
 * files and images are bytes; the rest can be text. It goes to `main` unless `branch` names a
 * version branch. Uploads with the same `batchId` count as one sync, as `hl sync push` sends them.
 */
export async function uploadSourceFile(
  apiKey: string,
  projectId: string,
  sourcePath: string,
  content: string | Uint8Array<ArrayBuffer>,
  filename = "messages.json",
  branch?: string,
  batchId?: string,
) {
  const form = new FormData();
  form.set("projectId", projectId);
  form.set("sourcePath", sourcePath);
  if (branch) {
    form.set("branch", branch);
  }
  if (batchId) {
    form.set("workflowRunId", batchId);
  }
  const extension = filename.slice(filename.lastIndexOf(".")).toLowerCase();
  const type = UPLOAD_TYPES[extension] ?? "text/plain";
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
