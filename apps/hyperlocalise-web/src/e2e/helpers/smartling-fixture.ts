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

import { integrationsPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/integrations-page-content.messages";
import { getTmsProviderBranding } from "@/lib/providers/shared/tms-provider-branding";

import type { EmulatorIdentity } from "./emulator-identity";
import { expectToast } from "./job-page-fixture";
import { openIntegrations } from "./pipes-fixture";
import { saveTmsSecret, tmsRow } from "./tms-connection-fixture";
import { uiText } from "./ui-text";

/** The test controls of docker/smartling-mock-e2e/server.mjs, published on the host. */
const SMARTLING_MOCK_CONTROL_URL = process.env.E2E_SMARTLING_MOCK_URL ?? "http://localhost:4180";
const UI_WAIT = { timeout: 30_000 };

export const SMARTLING = getTmsProviderBranding("smartling").name;

type SmartlingFile = {
  uri: string;
  strings: { hashcode: string; key: string; text: string }[];
};

type SmartlingJob = {
  translationJobUid: string;
  jobName: string;
  jobStatus: string;
  targetLocaleIds: string[];
  dueDate: string | null;
};

type SmartlingProject = {
  id: string;
  name: string;
  sourceLocale: string;
  targetLocales: string[];
  files: SmartlingFile[];
  /** Jobs somebody made in Smartling before the test. None when left out. */
  jobs?: SmartlingJob[];
};

export type SmartlingGlossary = {
  uid: string;
  name: string;
  localeIds: string[];
  /** A concept each, with one term by locale. */
  entries: { uid: string; definition?: string; terms: Record<string, string> }[];
};

export type SmartlingMemory = {
  uid: string;
  name: string;
  sourceLocale: string;
  localeIds: string[];
  /** The texts by locale, with the source text. */
  entries: { uid: string; texts: Record<string, string> }[];
};

export type SmartlingAccount = {
  uid: string;
  userIdentifier: string;
  userSecret: string;
  projects: SmartlingProject[];
  glossaries: SmartlingGlossary[];
  memories: SmartlingMemory[];
};

type SmartlingRequest = {
  method: string;
  path: string;
  query: Record<string, string>;
  /** The JSON body of a call that is not a GET, or the fields of a form with its file as text. */
  body?: unknown;
};

/** A Smartling account with a project of two files, two glossaries and a translation memory. */
export function buildSmartlingAccount() {
  const suffix = randomUUID().slice(0, 8);
  const file = (uri: string, texts: Record<string, string>): SmartlingFile => ({
    uri,
    strings: Object.entries(texts).map(([key, text]) => ({
      hashcode: randomUUID().replaceAll("-", ""),
      key,
      text,
    })),
  });
  const project: SmartlingProject = {
    id: `project${suffix}`,
    name: `Smartling storefront ${suffix}`,
    sourceLocale: "en-US",
    targetLocales: ["fr-FR", "de-DE"],
    files: [
      file("web/app.json", { "cart.empty": "Empty cart", "cart.pay": "Pay now" }),
      file("web/email.json", { "email.hello": "Hello there" }),
    ],
  };
  const glossary: SmartlingGlossary = {
    uid: randomUUID(),
    name: `Smartling storefront terms ${suffix}`,
    localeIds: ["en-US", "fr-FR", "de-DE"],
    entries: [
      {
        uid: randomUUID(),
        definition: "Where a buyer collects products & services",
        terms: {
          "en-US": `Velmoracart ${suffix}`,
          "fr-FR": `Panier velmora ${suffix}`,
          "de-DE": `Velmora-Kasse ${suffix}`,
        },
      },
      {
        uid: randomUUID(),
        terms: { "en-US": `Quindleship ${suffix}`, "fr-FR": `Livraison quindle ${suffix}` },
      },
    ],
  };
  const memory: SmartlingMemory = {
    uid: randomUUID(),
    name: `Smartling storefront memory ${suffix}`,
    sourceLocale: "en-US",
    localeIds: ["en-US", "fr-FR", "de-DE"],
    entries: [
      {
        uid: randomUUID(),
        texts: {
          "en-US": "Your parcel is on its way",
          "fr-FR": "Votre colis est en route",
          "de-DE": "Ihr Paket ist unterwegs",
        },
      },
      {
        uid: randomUUID(),
        texts: {
          "en-US": "Hello {name}, you have {count} parcels & <b>one</b> letter",
          "fr-FR": "Bonjour {name}, vous avez {count} colis et <b>une</b> lettre",
        },
      },
    ],
  };
  const account: SmartlingAccount = {
    uid: `account${suffix}`,
    userIdentifier: `user-${randomUUID()}`,
    userSecret: `secret-${randomUUID()}`,
    projects: [project],
    glossaries: [glossary, { ...glossary, uid: randomUUID(), name: `Support terms ${suffix}` }],
    memories: [memory],
  };
  return {
    account,
    project,
    glossary,
    memory,
    /** The app's id of the live project, as its links use it. */
    projectId: `ext:smartling:${project.id}`,
  };
}

async function control(
  method: "PUT" | "GET",
  account: SmartlingAccount,
  action = "",
  body?: unknown,
) {
  const response = await fetch(
    `${SMARTLING_MOCK_CONTROL_URL}/accounts/${encodeURIComponent(account.uid)}${action}`,
    { method, body: body === undefined ? undefined : JSON.stringify(body) },
  );
  if (!response.ok) {
    throw new Error(`smartling-mock ${method} ${action} returned ${response.status}`);
  }
  return response;
}

/** Makes the account in Smartling, or puts it back as it was. */
export async function loadSmartlingAccount(account: SmartlingAccount) {
  await control("PUT", account, "", account);
}

/** "fail": every Smartling call answers 503. "revoked": Smartling refuses the user secret. */
export async function setSmartlingMode(
  account: SmartlingAccount,
  mode: "normal" | "fail" | "revoked",
) {
  await control("PUT", account, "/mode", { mode });
}

/**
 * Gives a job this status, as its people do. `files` holds the published file for each locale, with
 * the strings that are done.
 */
export async function setSmartlingJobStatus(
  account: SmartlingAccount,
  jobId: string,
  status: "IN_PROGRESS" | "COMPLETED" | "CANCELLED",
  files: Record<string, string> = {},
) {
  await control("PUT", account, `/jobs/${encodeURIComponent(jobId)}`, { status, files });
}

/** Every request Smartling received from the app, oldest first. */
export async function readSmartlingRequests(account: SmartlingAccount) {
  const response = await control("GET", account, "/requests");
  return ((await response.json()) as { requests: SmartlingRequest[] }).requests;
}

/** What a person enters as the secret: Smartling's user identifier, user secret and account UID. */
export function smartlingSecret({ userIdentifier, userSecret, uid }: SmartlingAccount) {
  return `${userIdentifier}:${userSecret}:${uid}`;
}

/** Connects Smartling on the Integrations page. */
export async function connectSmartling(
  page: Page,
  identity: EmulatorIdentity,
  account: SmartlingAccount,
) {
  await loadSmartlingAccount(account);
  await openIntegrations(page, identity);
  await saveTmsSecret(page, SMARTLING, smartlingSecret(account));
  await expectToast(
    page,
    uiText(integrationsPageContentMessages.externalTmsConnectedToast, { displayName: SMARTLING }),
  );
  await tmsRow(page, SMARTLING).manage.waitFor({ state: "visible", ...UI_WAIT });
}
