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
import { eq } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import { expect } from "vite-plus/test";

import { modelMessages } from "@/components/model-picker/model-picker.messages";
import { modelPickerMessages } from "@/packages/ai/choosing-models/model-picker.messages";
import { providerDialogMessages } from "@/packages/ai/choosing-models/provider-dialog.messages";
import { db, schema } from "@/lib/database/client";
import { formatModelName } from "@/lib/models/format-model-name";
import {
  defaultModelByProvider,
  llmProviderContentEditoralog,
} from "@/lib/providers/shared/catalog";
import {
  choiceProviderLabel,
  defaultChoice,
  type ModelChoice,
} from "@/lib/providers/shared/model-preferences";

import { e2eUrl, organizationPath } from "../constants";
import { openDialog, openPage, waitForSettledPage } from "../fixtures/browser";
import { uiText } from "./ui-text";

const AI_MOCK_URL = process.env.E2E_AI_MOCK_URL ?? "http://localhost:4060";
const PROVIDER_TIMEOUT_MS = 30_000;

/** What the AI mock calls the managed gateway, and the key the stack gives it. */
export const GATEWAY = { service: "gateway", key: "e2e-mock" };
export const OPENAI_SERVICE = "api.openai.com";
export const OPENAI_NAME = llmProviderContentEditoralog.openai.label;

/** The model a workspace starts with, on the managed gateway. */
export const MANAGED_MODEL: ModelChoice = defaultChoice;
/** The model that a key is checked with. No managed model has this name, so the picker has it once. */
export const OPENAI_MODEL = {
  source: "byok",
  provider: "openai",
  id: defaultModelByProvider.openai,
} satisfies ModelChoice;

/** A provider that a workspace can connect a key of. */
type KeyProvider = Exclude<ModelChoice["provider"], "lara">;

/** A request the AI mock received. `service` is "gateway" or the provider's host name. */
type AiRequest = {
  service: string;
  key: string | null;
  model: string | null;
  status: number | null;
};

async function readRequests(query: string[][]) {
  const response = await fetch(new URL(`/requests?${new URLSearchParams(query)}`, AI_MOCK_URL));
  expect(response.status).toBe(200);
  return ((await response.json()) as { requests: AiRequest[] }).requests;
}

/** The requests that carried every one of these texts, wherever they were sent. */
export function aiRequestsWithText(...texts: [string, ...string[]]) {
  return readRequests(texts.map((text) => ["contains", text]));
}

/** The requests that were sent with this key, wherever they were sent. */
export function aiRequestsWithKey(key: string) {
  return readRequests([["key", key]]);
}

/** Makes the providers refuse a key from now on, as they do once it is revoked. */
export async function revokeKeyAtProvider(key: string) {
  const response = await fetch(new URL("/rejected-keys", AI_MOCK_URL), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ key }),
  });
  expect(response.status).toBe(200);
}

/** Lets the replies go on that MOCK_AI_HOLD_<name> stopped after their first words. */
export async function releaseHeldReply(name: string) {
  const response = await fetch(new URL("/released", AI_MOCK_URL), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });
  expect(response.status).toBe(200);
}

/** Opens the AI engine page and waits for it to hydrate. */
export async function openAiEngine(page: Page, organizationSlug: string) {
  await openPage(page, organizationPath(organizationSlug, "/ai-engine"), "page-ai-engine");
  await waitForSettledPage(page);
  return page.getByTestId("page-ai-engine");
}

/** A provider's row on the open AI engine page. */
export function providerRow(page: Page, provider: KeyProvider): Locator {
  return page.getByTestId(`ai-provider-${provider}`);
}

/** OpenAI's row on the open AI engine page. */
export const openAiRow = (page: Page) => providerRow(page, "openai");

/** Types a provider's key on the open AI engine page and has the app check it. */
export async function submitProviderKey(page: Page, provider: KeyProvider, key: string) {
  const title = uiText(providerDialogMessages.connectTitle, {
    provider: choiceProviderLabel(provider),
  });
  const dialog = await openDialog(
    page,
    providerRow(page, provider).getByRole("button", { name: title, exact: true }),
    title,
  );
  await dialog.getByLabel(uiText(providerDialogMessages.apiKey), { exact: true }).fill(key);
  await dialog
    .getByRole("button", { name: uiText(providerDialogMessages.validate), exact: true })
    .click();
  return dialog;
}

export const submitOpenAiKey = (page: Page, key: string) => submitProviderKey(page, "openai", key);

/** Connects a provider's key on the open AI engine page, and has translations use this model of it. */
export async function connectProviderKey(
  page: Page,
  model: ModelChoice & { provider: KeyProvider },
  key: string,
) {
  const { provider } = model;
  await submitProviderKey(page, provider, key);
  const connected = page.getByRole("dialog", {
    name: uiText(providerDialogMessages.connectedTitle, {
      provider: choiceProviderLabel(provider),
    }),
  });
  await connected.waitFor({ state: "visible", timeout: PROVIDER_TIMEOUT_MS });
  // This opens the picker of the Translation row.
  await connected
    .getByRole("button", { name: uiText(providerDialogMessages.choose), exact: true })
    .click();
  await pickModel(page, model);
}

/** Connects an OpenAI key on the open AI engine page, and has translations use its default model. */
export const connectOpenAiKey = (page: Page, key: string) =>
  connectProviderKey(page, OPENAI_MODEL, key);

/** Opens the picker of the Translation row and chooses a model for new translations. */
export async function chooseTranslationModel(page: Page, choice: ModelChoice) {
  await page.getByRole("combobox", { name: `${uiText(modelMessages.translation)}, ` }).click();
  await pickModel(page, choice);
}

/** Chooses a model in the Translation picker that is open, and waits until it is saved. */
async function pickModel(page: Page, choice: ModelChoice) {
  const name = formatModelName(choice.id);
  // A connected key lists some managed models again, after the managed ones.
  await page.getByRole("option", { name, exact: true }).first().click();
  await translationPicker(page, choice).waitFor({
    state: "visible",
    timeout: PROVIDER_TIMEOUT_MS,
  });
}

/** The Translation row's picker, when it shows this model. */
export function translationPicker(page: Page, choice: ModelChoice): Locator {
  const source = uiText(
    choice.source === "byok" ? modelPickerMessages.yourKey : modelPickerMessages.managed,
  );
  return page.getByRole("combobox", {
    name: [uiText(modelMessages.translation), formatModelName(choice.id), source].join(", "),
    exact: true,
  });
}

/** Opens the dialog of a provider's connected key on the open AI engine page. */
export async function openProviderKey(page: Page, provider: KeyProvider) {
  const title = uiText(providerDialogMessages.manageTitle, {
    provider: choiceProviderLabel(provider),
  });
  return openDialog(
    page,
    providerRow(page, provider).getByRole("button", { name: title, exact: true }),
    title,
  );
}

export const openOpenAiKey = (page: Page) => openProviderKey(page, "openai");

/** Disconnects a provider on the open AI engine page. No task may use its key. */
export async function disconnectProvider(page: Page, provider: KeyProvider) {
  const remove = { name: uiText(providerDialogMessages.remove), exact: true };
  const dialog = await openProviderKey(page, provider);
  await dialog.getByRole("button", remove).click();
  const confirm = page.getByRole("alertdialog", {
    name: uiText(providerDialogMessages.removeTitle, { provider: choiceProviderLabel(provider) }),
  });
  await confirm
    .getByRole("button", {
      name: uiText(providerDialogMessages.removeConfirm, {
        provider: choiceProviderLabel(provider),
      }),
      exact: true,
    })
    .click();
  await confirm.waitFor({ state: "hidden", timeout: PROVIDER_TIMEOUT_MS });
}

export const disconnectOpenAi = (page: Page) => disconnectProvider(page, "openai");

/** Calls the app's API for AI provider keys as the person signed in to `page`. */
export async function providerKeyRequest(
  page: Page,
  organizationSlug: string,
  method: "GET" | "PUT" | "POST" | "DELETE",
  path = "",
  data?: Record<string, unknown>,
) {
  const response = await page.request.fetch(
    e2eUrl(`/api/orgs/${organizationSlug}/provider-credential${path}`),
    { method, data },
  );
  return { status: response.status(), text: await response.text() };
}

/** The provider keys a workspace has, as the database holds them. */
export function readProviderKeys(organizationId: string) {
  return db
    .select()
    .from(schema.organizationLlmProviderCredentials)
    .where(eq(schema.organizationLlmProviderCredentials.organizationId, organizationId));
}
