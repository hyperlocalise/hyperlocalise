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
/**
 * Accounts at other translation tools for the `hl` command line, which signs in with an API token:
 * each builder makes an account of its own on the tool's mock. The app's connections to the same
 * tools are in `crowdin-…`, `lokalise-…`, `phrase-…` and `smartling-fixture.ts`.
 */
import { randomInt, randomUUID } from "node:crypto";

import { expect } from "vite-plus/test";

import {
  buildLokaliseAccount,
  type LokaliseKey,
  loadLokaliseAccount,
  readLokaliseKeys,
  translateInLokalise,
} from "./lokalise-fixture";
import { CROWDIN_MOCK_CONTROL_URL, loadCrowdinAccount } from "./crowdin-glossary-fixture";

const LILT_MOCK_CONTROL_URL = process.env.E2E_LILT_MOCK_URL ?? "http://localhost:4390";
const PHRASE_MOCK_CONTROL_URL = process.env.E2E_PHRASE_MOCK_URL ?? "http://localhost:4200";
const POEDITOR_MOCK_CONTROL_URL = process.env.E2E_POEDITOR_MOCK_URL ?? "http://localhost:4380";
const STRING_TMS_MOCK_CONTROL_URL = process.env.E2E_STRING_TMS_MOCK_URL ?? "http://localhost:4400";
const SMARTLING_MOCK_CONTROL_URL = process.env.E2E_SMARTLING_MOCK_URL ?? "http://localhost:4180";

async function put(url: string, body: unknown) {
  const response = await fetch(url, { method: "PUT", body: JSON.stringify(body) });
  expect(response.ok, `${url}: ${response.status}`).toBe(true);
}

/** A Crowdin project in English, French and German without files, and a token for it. */
export async function createCrowdinForHl() {
  const token = `crowdin-hl-${randomUUID()}`;
  const projectId = randomInt(100_000, 2_000_000_000);
  await loadCrowdinAccount(token, {
    projects: [
      {
        id: projectId,
        name: "Command line",
        sourceLanguageId: "en",
        targetLanguageIds: ["fr", "de"],
      },
    ],
    glossaries: [],
  });
  return {
    projectId,
    env: { CROWDIN_API_TOKEN: token },
    /** People in Crowdin translate strings of a file, such as `/feature/lang/app.json`. */
    translate: (
      path: string,
      languageId: string,
      texts: Record<string, string>,
      { approved = false } = {},
    ) =>
      put(`${CROWDIN_MOCK_CONTROL_URL}/connections/${token}/translations`, {
        projectId,
        path,
        languageId,
        texts,
        approved,
      }),
  };
}

/** A Smartling account with a project in English and French without files, and a user token. */
export async function createSmartlingForHl() {
  const accountUid = `hl-${randomUUID().slice(0, 8)}`;
  const projectId = `project-${randomUUID().slice(0, 8)}`;
  const userIdentifier = randomUUID();
  const userSecret = `smartling-hl-${randomUUID()}`;
  const accountUrl = `${SMARTLING_MOCK_CONTROL_URL}/accounts/${accountUid}`;
  await put(accountUrl, {
    userIdentifier,
    userSecret,
    projects: [
      {
        id: projectId,
        name: "Command line",
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
        files: [],
      },
    ],
  });
  return {
    accountUid,
    projectId,
    env: { SMARTLING_USER_SECRET: userSecret },
    /** The flags that every command takes. */
    signIn: ["--user-id", userIdentifier, "--user-secret-env", "SMARTLING_USER_SECRET"],
    /** People in Smartling translate a file and publish it. */
    publish: (uri: string, localeId: string, content: string) =>
      put(`${accountUrl}/translations`, { projectId, uri, localeId, content }),
  };
}

/** A Phrase account with a project in English and French without texts, and an API token. */
export async function createPhraseForHl() {
  const accountId = `hl-${randomUUID().slice(0, 8)}`;
  const projectId = randomUUID().replaceAll("-", "");
  const apiToken = `phrase-hl-${randomUUID()}`;
  const accountUrl = `${PHRASE_MOCK_CONTROL_URL}/accounts/${accountId}`;
  await put(accountUrl, {
    apiToken,
    stringsProjects: [
      {
        id: projectId,
        name: "Command line",
        locales: [
          { id: "locale-en", name: "en", code: "en", default: true },
          { id: "locale-fr", name: "fr", code: "fr" },
        ],
      },
    ],
  });
  return {
    accountId,
    projectId,
    env: { PHRASE_API_TOKEN: apiToken },
    /** People in Phrase translate keys of the project, or of one of its branches. */
    translate: (locale: string, texts: Record<string, string>, branch?: string) =>
      put(`${accountUrl}/texts`, { projectId, locale, texts, branch }),
  };
}

type NewLokaliseKey = Pick<LokaliseKey, "name" | "platform" | "plural"> & Partial<LokaliseKey>;

/** A Lokalise account with a project in English, French and German with these keys, and an API token. */
export async function createLokaliseForHl(keys: NewLokaliseKey[] = []) {
  const { account, project } = buildLokaliseAccount();
  const apiToken = `lokalise-hl-${randomUUID()}`;
  project.keys = keys.map((key) => ({
    id: randomInt(100_000, 2_000_000_000),
    file: "",
    translations: {},
    ...key,
  }));
  await loadLokaliseAccount({ ...account, apiToken });
  return {
    projectId: project.id,
    env: { LOKALISE_API_TOKEN: apiToken },
    /** The keys that belong to this file, or to none, as Lokalise has them now. */
    keys: (file = "") => readLokaliseKeys(account, file),
    /** People in Lokalise translate a key of a file, such as `en.json`, into French. */
    translate: async (file: string, name: string, text: string) => {
      const keys = await readLokaliseKeys(account, file);
      await translateInLokalise(
        account,
        keys.find((key) => key.name === name)!,
        { text },
      );
    },
  };
}

type PoeditorTerm = { term: string; context?: string; translations?: Record<string, string> };

/** A POEditor project in English and French with these terms, and an API token. */
export async function createPoeditorForHl(terms: PoeditorTerm[] = []) {
  const projectId = String(randomInt(100_000, 2_000_000_000));
  const apiToken = randomUUID().replaceAll("-", "");
  const url = `${POEDITOR_MOCK_CONTROL_URL}/projects/${projectId}`;
  const load = (loaded: PoeditorTerm[]) =>
    put(url, { apiToken, languages: ["en", "fr"], terms: loaded });
  const currentTerms = async () => {
    const response = await fetch(url);
    return ((await response.json()) as { terms: PoeditorTerm[] }).terms;
  };
  await load(terms);
  return {
    projectId,
    env: { POEDITOR_API_TOKEN: apiToken },
    /** The terms the project has now. */
    terms: currentTerms,
    /** People in POEditor change the French translation of a term. */
    translate: async (term: string, text: string) => {
      const current = await currentTerms();
      await load(
        current.map((item) =>
          item.term === term ? { ...item, translations: { ...item.translations, fr: text } } : item,
        ),
      );
    },
  };
}

type LiltString = { key: string; source: string; target: string; confirmed: boolean };

/** An empty LILT project from English to each of these languages, and an API key for them. */
export async function createLiltForHl(targets: string[]) {
  const apiToken = randomUUID();
  const projects = targets.map((target) => ({
    target,
    id: String(randomInt(100_000, 2_000_000_000)),
  }));
  const urlOf = (target: string) => {
    const project = projects.find((item) => item.target === target);
    return `${LILT_MOCK_CONTROL_URL}/projects/${project?.id}`;
  };
  for (const { target } of projects) {
    await put(urlOf(target), { apiToken, source: "en-US", target });
  }
  return {
    projectIds: projects.map(({ id }) => id),
    env: { LILT_API_TOKEN: apiToken },
    /** The strings of each document in the project of a language, oldest document first. */
    documents: async (target: string) => {
      const response = await fetch(urlOf(target));
      const { documents } = (await response.json()) as { documents: { strings: LiltString[] }[] };
      return documents.map(({ strings }) => strings);
    },
    /** Linguists in LILT translate and confirm strings. */
    translate: (target: string, texts: Record<string, string>) =>
      put(`${urlOf(target)}/translations`, texts),
  };
}

type TmsString = { key: string; source: string; translations: Record<string, string> };

/**
 * A project at Weblate, Tolgee, Transifex or Pontoon from English into these languages, with these strings and
 * a token. `transifex-file` is a Transifex resource that comes from a JSON file.
 */
export async function createStringTmsForHl(
  tms: "weblate" | "tolgee" | "transifex" | "transifex-file" | "pontoon",
  languages: string[],
  strings: TmsString[],
) {
  const id = `hl-${randomUUID().slice(0, 8)}`;
  const token = randomUUID();
  const url = `${STRING_TMS_MOCK_CONTROL_URL}/projects/${id}`;
  await put(url, {
    token,
    languages,
    strings,
    format: tms === "transifex-file" ? "KEYVALUEJSON" : "FILELESS",
  });
  const transifex = {
    storage: {
      adapter: "transifex",
      config: { organization: "e2e", project: id, resource: "app", pollIntervalMs: 50 },
    },
    env: { TRANSIFEX_API_TOKEN: token },
  };
  const settings: { storage: object; env: Record<string, string> } = {
    // The company runs Weblate on a server of its own. The two others are at their usual address.
    weblate: {
      storage: {
        adapter: "weblate",
        config: { serverURL: "https://weblate.harbour-e2e.test", project: id, component: "app" },
      },
      env: { WEBLATE_API_TOKEN: token },
    },
    tolgee: { storage: { adapter: "tolgee", config: {} }, env: { TOLGEE_API_KEY: token } },
    transifex,
    "transifex-file": transifex,
    pontoon: {
      storage: { adapter: "pontoon", config: { project: id, resource: "app.json" } },
      env: { PONTOON_API_TOKEN: token },
    },
  }[tms];
  return {
    ...settings,
    /** The strings the project has now. */
    strings: async () => {
      const response = await fetch(url);
      return ((await response.json()) as { strings: TmsString[] }).strings;
    },
    /** People there translate strings into a language. */
    translate: (language: string, texts: Record<string, string>) =>
      put(`${url}/translations`, { language, texts }),
  };
}
