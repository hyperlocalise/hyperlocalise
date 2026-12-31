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

import { getTmsProviderBranding } from "@/lib/providers/shared/tms-provider-branding";

import type { EmulatorIdentity } from "./emulator-identity";
import { openIntegrations } from "./pipes-fixture";
import { linkTmsAccount, linkTmsAccountButton, saveTmsOAuthApp } from "./tms-connection-fixture";

/** The test controls of docker/phrase-mock-e2e/server.mjs, published on the host. */
const PHRASE_MOCK_CONTROL_URL = process.env.E2E_PHRASE_MOCK_URL ?? "http://localhost:4200";
const UI_WAIT = { timeout: 30_000 };

export const PHRASE = getTmsProviderBranding("phrase").name;

export type PhraseTermBase = {
  uid: string;
  name: string;
  langs: string[];
  /** A concept each, with one term by language. */
  concepts: { id: string; definition?: string; terms: Record<string, string> }[];
};

export type PhraseMemory = {
  uid: string;
  name: string;
  sourceLang: string;
  targetLangs: string[];
  /** The texts by language, with the source text. */
  segments: { id: string; texts: Record<string, string> }[];
};

type PhraseProject = { uid: string; name: string; sourceLang: string; targetLangs: string[] };

/** A person in Phrase TMS, with one OAuth app and what they can open. */
export type PhraseAccount = {
  id: string;
  clientId: string;
  clientSecret: string;
  user: { uid: string; userName: string; email: string; firstName: string; lastName: string };
  projects: PhraseProject[];
  termBases: PhraseTermBase[];
  memories: PhraseMemory[];
  /** How long an access token lasts. An hour when left out. */
  accessTokenSeconds?: number;
};

type PhraseRequest = {
  method: string;
  path: string;
  query: Record<string, string>;
  /** The body of a write. An uploaded file as text. */
  body?: unknown;
  /** An upload's languages and due date, which Phrase takes in a header. */
  memsource?: { targetLangs: string[]; due?: string };
};

/** A Phrase TMS account with a project, a term base and a translation memory. Phrase writes `fr_fr`. */
export function buildPhraseAccount() {
  const suffix = randomUUID().slice(0, 8);
  const termBase: PhraseTermBase = {
    uid: randomUUID(),
    name: `Phrase storefront terms ${suffix}`,
    langs: ["en_us", "fr_fr", "de_de"],
    concepts: [
      {
        id: randomUUID(),
        definition: "Where a buyer collects products & services",
        terms: {
          en_us: `Velmoracart ${suffix}`,
          fr_fr: `Panier velmora ${suffix}`,
          de_de: `Velmora-Kasse ${suffix}`,
        },
      },
      {
        id: randomUUID(),
        terms: { en_us: `Quindleship ${suffix}`, fr_fr: `Livraison quindle ${suffix}` },
      },
    ],
  };
  const memory: PhraseMemory = {
    uid: randomUUID(),
    name: `Phrase storefront memory ${suffix}`,
    sourceLang: "en_us",
    targetLangs: ["fr_fr", "de_de"],
    segments: [
      {
        id: randomUUID(),
        texts: {
          en_us: "Your parcel is on its way",
          fr_fr: "Votre colis est en route",
          de_de: "Ihr Paket ist unterwegs",
        },
      },
      {
        id: randomUUID(),
        texts: {
          en_us: "Hello {name}, you have {count} parcels & <b>one</b> letter",
          fr_fr: "Bonjour {name}, vous avez {count} colis et <b>une</b> lettre",
        },
      },
    ],
  };
  const project: PhraseProject = {
    uid: `phrase${suffix}`,
    name: `Phrase storefront ${suffix}`,
    sourceLang: "en_us",
    targetLangs: ["fr_fr", "de_de"],
  };
  const account: PhraseAccount = {
    id: `e2e-${randomUUID()}`,
    clientId: `phrase-app-${suffix}`,
    clientSecret: `phrase-secret-${randomUUID()}`,
    user: {
      uid: `user${suffix}`,
      userName: `phrase-${suffix}`,
      email: `phrase-${suffix}@example.test`,
      firstName: "Paula",
      lastName: "Phrase",
    },
    projects: [project],
    termBases: [termBase],
    memories: [memory],
  };
  return { account, project, termBase, memory };
}

async function control(method: "PUT" | "GET", account: PhraseAccount, action = "", body?: unknown) {
  const response = await fetch(
    `${PHRASE_MOCK_CONTROL_URL}/accounts/${encodeURIComponent(account.id)}${action}`,
    { method, body: body === undefined ? undefined : JSON.stringify(body) },
  );
  if (!response.ok) {
    throw new Error(`phrase-mock ${method} ${action} returned ${response.status}`);
  }
  return response;
}

/** Makes the account in Phrase, or puts it back as it was. */
export async function loadPhraseAccount(account: PhraseAccount) {
  await control("PUT", account, "", account);
}

/**
 * "fail": every Phrase call answers 503. "revoked": the person took the app's access away in Phrase,
 * so it refuses the app's tokens.
 */
export async function setPhraseMode(account: PhraseAccount, mode: "normal" | "fail" | "revoked") {
  await control("PUT", account, "/mode", { mode });
}

/** Completes a job, as its linguist and the project manager do, with this translated file. */
export async function completePhraseJob(account: PhraseAccount, jobId: string, file: string) {
  await control("PUT", account, `/jobs/${encodeURIComponent(jobId)}`, {
    status: "COMPLETED",
    file,
  });
}

/** Every request Phrase received from the app, oldest first. */
export async function readPhraseRequests(account: PhraseAccount) {
  const response = await control("GET", account, "/requests");
  return ((await response.json()) as { requests: PhraseRequest[] }).requests;
}

/** Links the signed-in person's Phrase account with the button in the page's header. */
export async function linkPhraseAccount(page: Page, account: PhraseAccount) {
  await linkTmsAccount(page, {
    name: PHRASE,
    kind: "phrase",
    authorizeUrl: "https://cloud.memsource.com/web/oauth/authorize",
    mockUrl: PHRASE_MOCK_CONTROL_URL,
    accountId: account.id,
  });
}

/** Connects Phrase on the Integrations page: the workspace's OAuth app, then the person's account. */
export async function connectPhrase(
  page: Page,
  identity: EmulatorIdentity,
  account: PhraseAccount,
) {
  await loadPhraseAccount(account);
  await openIntegrations(page, identity);
  await saveTmsOAuthApp(page, PHRASE, { displayName: PHRASE, ...account });
  await linkPhraseAccount(page, account);
  await linkTmsAccountButton(page, PHRASE).waitFor({ state: "detached", ...UI_WAIT });
}
