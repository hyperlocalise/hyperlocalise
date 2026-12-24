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
import { randomInt, randomUUID } from "node:crypto";

import type { Page } from "playwright";

import { getTmsProviderBranding } from "@/lib/providers/shared/tms-provider-branding";

import type { EmulatorIdentity } from "./emulator-identity";
import { openIntegrations } from "./pipes-fixture";
import { linkTmsAccount, linkTmsAccountButton, saveTmsOAuthApp } from "./tms-connection-fixture";

/** The test controls of docker/lokalise-mock-e2e/server.mjs, published on the host. */
const LOKALISE_MOCK_CONTROL_URL = process.env.E2E_LOKALISE_MOCK_URL ?? "http://localhost:4210";
const UI_WAIT = { timeout: 30_000 };

export const LOKALISE = getTmsProviderBranding("lokalise").name;
export const LOKALISE_TARGET_LOCALE = "fr";

/** A plural key's translation holds a text for each form. */
type LokaliseText = string | Record<string, string>;

type LokaliseTranslation = { text: LokaliseText; reviewed?: boolean; unverified?: boolean };

export type LokaliseKey = {
  id: number;
  name: string;
  file: string;
  /** "web" when left out. */
  platform?: "web" | "ios" | "android" | "other";
  plural?: boolean;
  description?: string;
  /** By language. The base language holds the source text. */
  translations: Record<string, LokaliseTranslation>;
};

type LokaliseProject = {
  id: string;
  name: string;
  /** The first is the base language. */
  languages: { id: number; iso: string }[];
  keys: LokaliseKey[];
};

/** A person in Lokalise, with one OAuth app and the projects they can open. */
export type LokaliseAccount = {
  id: string;
  clientId: string;
  clientSecret: string;
  user: { id: number; email: string; name: string };
  projects: LokaliseProject[];
  /** The person's own API token, which `hl lokalise` uses. */
  apiToken?: string;
  /** How long an access token lasts. An hour when left out. */
  accessTokenSeconds?: number;
};

type LokaliseRequest = {
  method: string;
  path: string;
  query: Record<string, string>;
  /** The JSON body of a write. */
  body?: unknown;
};

/**
 * A Lokalise account with one project of two files. `app.json` has a key for each kind of save: one
 * without a French translation, one with an unreviewed one, one with a placeholder and a plural.
 */
export function buildLokaliseAccount() {
  const suffix = randomUUID().slice(0, 8);
  const base = randomInt(100_000, 900_000) * 100;
  const key = (
    id: number,
    name: string,
    source: LokaliseText,
    french?: LokaliseTranslation,
    file = "app.json",
  ): LokaliseKey => ({
    id: base + id,
    name,
    file,
    plural: typeof source !== "string",
    translations: { en: { text: source }, ...(french ? { fr: french } : {}) },
  });
  const keys = {
    untranslated: key(1, "cart.empty", "Empty cart"),
    translated: key(2, "cart.pay", "Pay now", { text: "Payer maintenant", unverified: true }),
    placeholder: key(3, "cart.hello", "Hello {name}"),
    plural: key(
      4,
      "cart.items",
      { one: "%d item", other: "%d items" },
      { text: { one: "%d objet", other: "%d objets" } },
    ),
    email: key(5, "email.hello", "Hello there", undefined, "email.json"),
  };
  const project: LokaliseProject = {
    id: `${randomUUID().replaceAll("-", "").slice(0, 21)}.${base}`,
    name: `Lokalise storefront ${suffix}`,
    languages: [
      { id: 640, iso: "en" },
      { id: 673, iso: LOKALISE_TARGET_LOCALE },
      { id: 597, iso: "de" },
    ],
    keys: Object.values(keys),
  };
  const account: LokaliseAccount = {
    id: `e2e-${randomUUID()}`,
    clientId: `lokalise-app-${suffix}`,
    clientSecret: `lokalise-secret-${randomUUID()}`,
    user: { id: base, email: `lokalise-${suffix}@example.test`, name: "Lena Lokalise" },
    projects: [project],
  };
  return {
    suffix,
    account,
    project,
    keys,
    appPath: "locales/en/web/app.json",
    emailPath: "locales/en/web/email.json",
    /** The app's id of the live project, as its links use it. */
    projectId: `ext:lokalise:${project.id}`,
  };
}

async function control(
  method: "PUT" | "GET",
  account: { id: string },
  action = "",
  body?: unknown,
) {
  const response = await fetch(
    `${LOKALISE_MOCK_CONTROL_URL}/accounts/${encodeURIComponent(account.id)}${action}`,
    { method, body: body === undefined ? undefined : JSON.stringify(body) },
  );
  if (!response.ok) {
    throw new Error(`lokalise-mock ${method} ${action} returned ${response.status}`);
  }
  return response;
}

/** Makes the account in Lokalise, or puts it back as it was. */
export async function loadLokaliseAccount(account: LokaliseAccount) {
  await control("PUT", account, "", account);
}

/**
 * "fail": every Lokalise call answers 503. "revoked": the person took the app's access away in
 * Lokalise, so it refuses the app's tokens.
 */
export async function setLokaliseMode(
  account: LokaliseAccount,
  mode: "normal" | "fail" | "revoked",
) {
  await control("PUT", account, "/mode", { mode });
}

/** The keys of a file, as Lokalise holds them in the account's first project. */
export async function readLokaliseKeys(account: LokaliseAccount, file: string) {
  const response = await control("GET", account, "/projects");
  const { projects } = (await response.json()) as { projects: LokaliseProject[] };
  return projects[0]!.keys.filter((key) => key.file === file);
}

/** Closes a task, as its last translator does. */
export async function completeLokaliseTask(account: LokaliseAccount, taskId: string) {
  await control("PUT", account, `/tasks/${taskId}`, { status: "completed" });
}

/** What Lokalise holds in French for a key of the account's first project. */
export async function readLokaliseFrench(account: LokaliseAccount, key: LokaliseKey) {
  const response = await control("GET", account, "/projects");
  const { projects } = (await response.json()) as { projects: LokaliseProject[] };
  return projects[0]!.keys.find(({ id }) => id === key.id)!.translations[LOKALISE_TARGET_LOCALE];
}

/** Changes a translation in Lokalise itself, in French unless another language is given. */
export async function translateInLokalise(
  account: LokaliseAccount,
  key: LokaliseKey,
  translation: LokaliseTranslation,
  languageIso = LOKALISE_TARGET_LOCALE,
) {
  await control("PUT", account, "/translations", {
    projectId: account.projects[0]!.id,
    keyId: key.id,
    languageIso,
    translation,
  });
}

/** The writes Lokalise received from the app, oldest first. */
export async function readLokaliseWrites(account: LokaliseAccount) {
  const response = await control("GET", account, "/requests");
  const { requests } = (await response.json()) as { requests: LokaliseRequest[] };
  return requests.filter(({ method }) => method !== "GET");
}

/** Links the signed-in person's Lokalise account with the button in the page's header. */
export async function linkLokaliseAccount(page: Page, account: LokaliseAccount) {
  await linkTmsAccount(page, {
    name: LOKALISE,
    kind: "lokalise",
    authorizeUrl: "https://app.lokalise.com/oauth2/auth",
    mockUrl: LOKALISE_MOCK_CONTROL_URL,
    accountId: account.id,
  });
}

/** Connects Lokalise on the Integrations page: the workspace's OAuth app, then the person's account. */
export async function connectLokalise(
  page: Page,
  identity: EmulatorIdentity,
  account: LokaliseAccount,
) {
  await loadLokaliseAccount(account);
  await openIntegrations(page, identity);
  await saveTmsOAuthApp(page, LOKALISE, { displayName: LOKALISE, ...account });
  await linkLokaliseAccount(page, account);
  await linkTmsAccountButton(page, LOKALISE).waitFor({ state: "detached", ...UI_WAIT });
}
