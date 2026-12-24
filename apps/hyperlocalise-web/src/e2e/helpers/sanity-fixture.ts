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
import { createHash, randomUUID } from "node:crypto";

import type { Page } from "playwright";
import { expect } from "vite-plus/test";

import type { WorkspaceAutomationToolConfig } from "@/lib/agents/workspace-automation-types";
import { db, schema } from "@/lib/database/client";

import { e2eUrl } from "../constants";
import { readAutomationRuns, waitForAutomationRuns } from "./automation-fixture";
import type { EmulatorIdentity } from "./emulator-identity";
import type { NativeProjectFixture } from "./issue-sheet-fixture";
import { requestAs } from "./person-task-fixture";

/** The test controls of docker/sanity-mock-e2e/server.mjs, published on the host. */
const SANITY_MOCK_URL = process.env.E2E_SANITY_MOCK_URL ?? "http://localhost:4260";

/** The one project and dataset there. What it holds depends on the token, so tests share nothing. */
export const SANITY_PROJECT = { id: "harbour1", name: "Harbour", dataset: "production" };

export type SanityDocument = { _id: string; _type: string; [field: string]: unknown };

async function control(method: string, path: string, body?: unknown) {
  const response = await fetch(new URL(path, SANITY_MOCK_URL), {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  expect(response.ok, `${method} ${path}: ${response.status}`).toBe(true);
  return response;
}

/** A new token, and the documents it reaches. `languages` are the studio's languages. */
export async function createSanityToken(
  documents: SanityDocument[],
  languages: Record<string, string> = { en: "English", fr: "French" },
) {
  const token = `sk${randomUUID()}`;
  await control("PUT", `/tokens/${token}`, {
    documents: [
      ...Object.entries(languages).map(([tag, name]) => ({
        _id: `locale-${tag}`,
        _type: "locale",
        tag,
        name,
      })),
      ...documents,
    ],
  });
  return token;
}

/**
 * "expired": Sanity refuses the token. "busy": it refuses the next `times` calls. "failing": after
 * `after` more saves, the next `times` saves fail.
 */
export async function setSanityMode(
  token: string,
  mode: "normal" | "expired" | "busy" | "failing",
  options: { times?: number; after?: number } = {},
) {
  await control("PUT", `/tokens/${token}/mode`, { mode, ...options });
}

/** Every document as Sanity has it, by id. A draft has the id `drafts.<id>`. */
export async function readSanityDocuments(token: string) {
  const response = await control("GET", `/tokens/${token}/documents`);
  return (await response.json()) as Record<string, SanityDocument>;
}

/** The newest version of a document's translations, by language, through the links that Sanity shows. */
export async function readLinkedTranslations(token: string, sourceId: string) {
  const documents = await readSanityDocuments(token);
  const links = Object.values(documents)
    .filter(({ _type }) => _type === "translation.metadata")
    .flatMap(({ translations }) => translations as { language: string; value: { _ref: string } }[]);
  return Object.fromEntries(
    links
      .filter(({ value }) => value._ref !== sourceId)
      .map(({ language, value }) => [
        language,
        documents[`drafts.${value._ref}`] ?? documents[value._ref],
      ]),
  );
}

/** An editor saves these fields of a document, or a new document. */
export async function editSanityDocument(
  token: string,
  documentId: string,
  fields: Record<string, unknown>,
) {
  await control("PATCH", `/tokens/${token}/documents/${documentId}`, fields);
}

/** An editor publishes a document's draft. */
export async function publishSanityDocument(token: string, documentId: string) {
  await control("POST", `/tokens/${token}/documents/${documentId}/publish`);
}

export async function deleteSanityDocument(token: string, documentId: string) {
  await control("DELETE", `/tokens/${token}/documents/${documentId}`);
}

/** The document that Sanity's translation plugin keeps, which links a text's languages. */
export const translationLinks = (idsByLanguage: Record<string, string>): SanityDocument => ({
  _id: `links-${Object.values(idsByLanguage)[0]}`,
  _type: "translation.metadata",
  translations: Object.entries(idsByLanguage).map(([language, id]) => ({
    _key: language,
    language,
    value: { _type: "reference", _ref: id, _weak: true },
  })),
});

/** The file that a document is imported to. */
export function sanityPath(type: string, slug: string, documentId: string) {
  const suffix = createHash("sha256").update(documentId).digest("hex").slice(0, 8);
  return `sanity/${SANITY_PROJECT.id}/${SANITY_PROJECT.dataset}/${type}/${slug}-${suffix}.json`;
}

/** Saves a token as this person, as the Integrations page does. */
export function saveSanityToken(person: { identity: EmulatorIdentity }, apiToken: string) {
  return requestAs(person, "PUT", "/sanity", { apiToken });
}

/** The projects that this person's saved token reaches, or none when they are not connected. */
export async function readSanityProjects(identity: EmulatorIdentity) {
  const { status, body } = await requestAs({ identity }, "GET", "/sanity/projects");
  return status === 200 ? (body.projects as { id: string }[]).map(({ id }) => id) : [];
}

export type SanitySettings = Partial<NonNullable<WorkspaceAutomationToolConfig["sanity"]>>;

/**
 * Adds an active automation, started by hand, that imports documents with the account `owner` connected,
 * and the settings the form gives the "Sanity documents" tool.
 */
export async function seedSanityAutomation(
  project: NativeProjectFixture,
  owner: EmulatorIdentity,
  settings: SanitySettings = {},
) {
  const [automation] = await db
    .insert(schema.workspaceAutomations)
    .values({
      organizationId: project.organizationId,
      authorUserId: project.userId,
      projectId: project.projectId,
      name: "Translate documents",
      instructions: "Import the documents.",
      triggerConfig: { mode: "manual" },
      repositoryTarget: { kind: "none" },
      toolConfig: {
        sanity: {
          enabled: true,
          workosUserId: owner.workosUserId,
          projectId: SANITY_PROJECT.id,
          dataset: SANITY_PROJECT.dataset,
          documentTypes: ["page"],
          documentTypeModes: { page: "document" },
          localeCatalog: { documentType: "locale", tagField: "tag", titleField: "name" },
          languages: ["en", "fr"],
          languagesByType: {},
          sourceLocale: "en",
          targetLocales: [],
          includeDrafts: true,
          overwriteSanityDrafts: true,
          existingTranslationPolicy: "seed_empty",
          ...settings,
        },
      },
    })
    .returning({ id: schema.workspaceAutomations.id });
  return automation!.id;
}

/**
 * Starts a run as the signed-in person and waits until it is over. "push" is what the editor's
 * **Push to Sanity** starts, for these files.
 */
export async function runSanityAutomation(
  page: Page,
  project: NativeProjectFixture,
  automationId: string,
  push?: { sourcePaths: string[] },
) {
  const { length } = await readAutomationRuns(automationId);
  const response = await page.request.post(
    e2eUrl(`/api/orgs/${project.organizationSlug}/automations/${automationId}/runs`),
    {
      data: {
        idempotencyKey: `e2e:${randomUUID()}`,
        ...(push ? { inputSnapshot: { operation: "push_approved", ...push } } : {}),
      },
    },
  );
  expect(response.ok(), await response.text()).toBe(true);
  return waitForAutomationRuns(automationId, length + 1);
}
