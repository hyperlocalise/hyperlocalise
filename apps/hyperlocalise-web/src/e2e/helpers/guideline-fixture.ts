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

import { and, eq } from "drizzle-orm";
import type { Page } from "playwright";
import { expect, vi } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";
import { parseGenerationProvenance } from "@/lib/translation/generation-provenance";

import { organizationPath } from "../constants";
import { loginAsAdmin, openPage } from "../fixtures/browser";
import {
  callGoSvc,
  captureGoSvcAuth,
  goSvcOrgUrl,
  type GoSvcAuth,
} from "./glossary-access-fixture";
import { provisionNativeProjectFixture, type NativeProjectFixture } from "./issue-sheet-fixture";
import { BACKGROUND_WORK, createApiKey, publicApiJson } from "./public-api";

const LOCALES = { sourceLocale: "en-US", targetLocales: ["fr-FR"] };
/** The mock's own port, published on the host for tests. */
const TURBOPUFFER_MOCK_URL = process.env.E2E_TURBOPUFFER_MOCK_URL ?? "http://localhost:4040";
/** The guideline worker runs in a Lambda after an SQS message. */
export const INDEXED = { timeout: 120_000, interval: 2_000 };

type IndexRow = { id: string; document_id: string; revision_id: string; text: string };

/**
 * A new workspace with projects A and B, and a guideline whose only distinctive word is also in
 * `sourceText`, so the mock's word-match search finds it for that string and nothing else does.
 */
export async function provisionGuidelineWorld(page: Page) {
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const projectA = await provisionNativeProjectFixture(identity, "Guideline A", LOCALES);
  const projectB = await provisionNativeProjectFixture(identity, "Guideline B", LOCALES);
  const { secret } = await createApiKey(page, identity);
  const word = `Zarvolin${randomUUID().slice(0, 8)}`;
  return {
    identity,
    slug: identity.organizationSlug,
    organizationId: projectA.organizationId,
    projectA,
    projectB,
    secret,
    /** The distinctive word. A new text must have it too for the search to find it. */
    word,
    title: `checkout-${word}.txt`,
    content: `Always keep ${word} in capitals on checkout buttons.`,
    sourceText: `Pay with ${word} at checkout`,
  };
}

/** What `provisionGuidelineWorld` returns. */
export type GuidelineWorld = Awaited<ReturnType<typeof provisionGuidelineWorld>>;

/** Opens the knowledge page and keeps the bearer token it lists guidelines with. */
export function openKnowledge(page: Page, world: GuidelineWorld): Promise<GoSvcAuth> {
  return captureGoSvcAuth(page, /\/guidelines\/documents$/, () =>
    openPage(page, organizationPath(world.slug, "/knowledge"), "page-guidelines"),
  );
}

/** Index rows and job provenance name a document `doc:{id}`; the API names it `{id}`. */
function sameDocument(indexedId: string, documentId: string) {
  return indexedId.replace(/^doc:/, "") === documentId;
}

/**
 * Uploads the world's guideline as the upload page does, with no project and not for all projects
 * unless `isGlobal`, for every language unless `locales`, or a new file for the guideline
 * `documentId`. Returns before the worker reads the file.
 */
export async function uploadGuideline(
  auth: GoSvcAuth,
  world: GuidelineWorld,
  {
    content = world.content,
    documentId,
    isGlobal,
    locales = [],
  }: { content?: string; documentId?: string; isGlobal?: boolean; locales?: string[] } = {},
) {
  const form = new FormData();
  form.set("title", world.title);
  form.set("file", new Blob([content], { type: "text/plain" }), world.title);
  if (isGlobal !== undefined) {
    form.set("is_global", String(isGlobal));
  }
  for (const locale of locales) {
    form.append("locale", locale);
  }
  const path = ["guidelines", "documents", ...(documentId ? [documentId] : [])];
  const response = await fetch(goSvcOrgUrl(auth, world.slug, ...path), {
    method: documentId ? "PUT" : "POST",
    headers: auth.headers,
    body: form,
  });
  const text = await response.text();
  // go-svc answers 202: the worker reads the file afterwards.
  expect(response.status, text).toBe(202);
  const { guidelineDocument } = JSON.parse(text) as { guidelineDocument: { id: string } };
  return guidelineDocument.id;
}

/** Uploads the world's guideline, and waits until the worker has read and indexed it. */
export async function seedGuideline(auth: GoSvcAuth, world: GuidelineWorld) {
  const documentId = await uploadGuideline(auth, world);
  await waitUntilIndexed(documentId, world.content);
  return documentId;
}

/** Assigns a guideline to a project. */
export async function seedAssignment(
  auth: GoSvcAuth,
  world: GuidelineWorld,
  documentId: string,
  project: NativeProjectFixture,
) {
  const url = goSvcOrgUrl(auth, world.slug, "guidelines", "documents", documentId, "projects");
  const response = await callGoSvc(auth, "POST", url, { projectId: project.projectId });
  expect([200, 201], response.text).toContain(response.status);
}

/** The world's guideline, or null when it has none. */
export async function findGuideline(world: GuidelineWorld) {
  const documents = schema.guidelineDocuments;
  const [document] = await db
    .select({
      id: documents.id,
      status: documents.status,
      isGlobal: documents.isGlobal,
      locales: documents.locales,
      mandatory: documents.mandatory,
    })
    .from(documents)
    .where(
      and(eq(documents.organizationId, world.organizationId), eq(documents.title, world.title)),
    );
  return document ?? null;
}

/** The projects a guideline is assigned to. */
export async function assignedProjectIds(documentId: string) {
  const assignments = schema.guidelineDocumentProjects;
  const rows = await db
    .select({ projectId: assignments.projectId })
    .from(assignments)
    .where(eq(assignments.documentId, documentId));
  return rows.map((row) => row.projectId);
}

/** The rows the turbopuffer mock holds for a document, in any namespace. */
export async function indexedRows(documentId: string): Promise<IndexRow[]> {
  const response = await fetch(`${TURBOPUFFER_MOCK_URL}/_mock/namespaces`);
  expect(response.status).toBe(200);
  const body = (await response.json()) as { namespaces: Array<{ rows: IndexRow[] }> };
  return body.namespaces
    .flatMap((namespace) => namespace.rows)
    .filter((row) => sameDocument(row.document_id, documentId));
}

/** Waits until the worker has marked the document ready and its text is in the index. */
export async function waitUntilIndexed(documentId: string, content: string) {
  const documents = schema.guidelineDocuments;
  await vi.waitFor(async () => {
    const [document] = await db
      .select({ status: documents.status })
      .from(documents)
      .where(eq(documents.id, documentId));
    expect(document?.status).toBe("ready");
    // The worker marks the row ready before it writes the index, so wait for both.
    expect((await indexedRows(documentId)).map((row) => row.text)).toEqual(
      // Each paragraph is a passage with its own row.
      content.split("\n\n"),
    );
  }, INDEXED);
}

/** Translates the world's string in a project through the public API; returns the job id. */
async function translateString(
  world: GuidelineWorld,
  project: NativeProjectFixture,
  targetLocale: string,
) {
  const { job } = await publicApiJson<{ job: { id: string } }>(world.secret, "/v1/jobs", 201, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      type: "string",
      projectId: project.projectId,
      stringInput: {
        sourceText: world.sourceText,
        sourceLocale: LOCALES.sourceLocale,
        targetLocales: [targetLocale],
      },
    }),
  });
  const finished = await vi.waitFor(async () => {
    const result = await publicApiJson<{
      job: { id: string; status: string; lastError: string | null };
    }>(world.secret, `/v1/jobs/${job.id}/status`);
    expect(["queued", "running"]).not.toContain(result.job.status);
    return result.job;
  }, BACKGROUND_WORK);
  expect(finished).toMatchObject({ status: "succeeded", lastError: null });
  return finished.id;
}

/** What a translation job used of the guideline, if anything. */
export async function jobGuidelineUse(jobId: string, documentId: string) {
  const [job] = await db
    .select({ provenance: schema.jobs.generationProvenance })
    .from(schema.jobs)
    .where(eq(schema.jobs.id, jobId));
  const provenance = parseGenerationProvenance(job?.provenance);
  expect(provenance, `job ${jobId} has no generation provenance`).not.toBeNull();
  return provenance!.guidelines.documents.find((document) =>
    sameDocument(document.documentId, documentId),
  );
}

/** What a translation of the world's string in the project used of the guideline, if anything. */
export async function guidelineUse(
  world: GuidelineWorld,
  project: NativeProjectFixture,
  documentId: string,
  targetLocale = "fr-FR",
) {
  return jobGuidelineUse(await translateString(world, project, targetLocale), documentId);
}

/** Whether a translation of the world's string in the project used the guideline. */
export async function translationUses(
  world: GuidelineWorld,
  project: NativeProjectFixture,
  documentId: string,
  targetLocale = "fr-FR",
) {
  return (await guidelineUse(world, project, documentId, targetLocale)) !== undefined;
}

/** The guideline's row on the knowledge page. */
export function guidelineRow(page: Page, title: string) {
  return page.getByRole("row").filter({ hasText: title });
}
