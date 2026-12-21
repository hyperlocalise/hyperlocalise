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
 * A guideline document is read by the guideline worker, indexed in docker/turbopuffer-mock-e2e and
 * then used by the translations of the projects it is assigned to, and of no other. A string job
 * records the guidelines it used in `jobs.generation_provenance`.
 */
import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { guidelineDocumentsSectionMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/knowledge/_components/guideline-documents-section.messages";
import { db, schema } from "@/lib/database/client";
import { parseGenerationProvenance } from "@/lib/translation/generation-provenance";

import { organizationPath } from "../constants";
import {
  dismissUpdateAnnouncer,
  getE2ePage,
  loginAsAdmin,
  openPage,
  useE2eBrowser,
} from "../fixtures/browser";
import {
  callGoSvc,
  captureGoSvcAuth,
  goSvcOrgUrl,
  type GoSvcAuth,
} from "../helpers/glossary-access-fixture";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { BACKGROUND_WORK, createApiKey, publicApiJson } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";

const messages = guidelineDocumentsSectionMessages;
const TEST_TIMEOUT_MS = 300_000;
const LOCALES = { sourceLocale: "en-US", targetLocales: ["fr-FR"] };
/** The mock's own port, published on the host for tests. */
const TURBOPUFFER_MOCK_URL = process.env.E2E_TURBOPUFFER_MOCK_URL ?? "http://localhost:4040";
/** The guideline worker runs in a Lambda after an SQS message. */
const INDEXED = { timeout: 120_000, interval: 2_000 };

type GuidelineDocument = { id: string; title: string; status: string };
type IndexRow = { id: string; document_id: string; revision_id: string; text: string };

/** Index rows and job provenance name a document `doc:{id}`; the API names it `{id}`. */
function sameDocument(indexedId: string, documentId: string) {
  return indexedId.replace(/^doc:/, "") === documentId;
}

/** Uploads a text guideline as the knowledge page does. It is not global and has no project. */
async function uploadGuideline(auth: GoSvcAuth, slug: string, title: string, content: string) {
  const form = new FormData();
  form.set("title", title);
  form.set("file", new Blob([content], { type: "text/plain" }), `${title}.txt`);
  const response = await fetch(goSvcOrgUrl(auth, slug, "guidelines", "documents"), {
    method: "POST",
    headers: auth.headers,
    body: form,
  });
  const text = await response.text();
  // go-svc answers 202: the worker reads the file afterwards.
  expect(response.status, text).toBe(202);
  return (JSON.parse(text) as { guidelineDocument: GuidelineDocument }).guidelineDocument;
}

async function assignGuideline(
  auth: GoSvcAuth,
  slug: string,
  documentId: string,
  project: NativeProjectFixture,
) {
  const url = goSvcOrgUrl(auth, slug, "guidelines", "documents", documentId, "projects");
  const response = await callGoSvc(auth, "POST", url, { projectId: project.projectId });
  expect([200, 201], response.text).toContain(response.status);
}

/** The rows the turbopuffer mock holds for a document, in any namespace. */
async function indexedRows(documentId: string): Promise<IndexRow[]> {
  const response = await fetch(`${TURBOPUFFER_MOCK_URL}/_mock/namespaces`);
  expect(response.status).toBe(200);
  const body = (await response.json()) as { namespaces: Array<{ rows: IndexRow[] }> };
  return body.namespaces
    .flatMap((namespace) => namespace.rows)
    .filter((row) => sameDocument(row.document_id, documentId));
}

/** Translates one string in a project through the public API and returns the finished job. */
async function translateString(secret: string, project: NativeProjectFixture, sourceText: string) {
  const { job } = await publicApiJson<{ job: { id: string } }>(secret, "/v1/jobs", 201, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      type: "string",
      projectId: project.projectId,
      stringInput: { sourceText, ...LOCALES },
    }),
  });
  const finished = await vi.waitFor(async () => {
    const result = await publicApiJson<{
      job: { id: string; status: string; lastError: string | null };
    }>(secret, `/v1/jobs/${job.id}/status`);
    expect(["queued", "running"]).not.toContain(result.job.status);
    return result.job;
  }, BACKGROUND_WORK);
  expect(finished).toMatchObject({ status: "succeeded", lastError: null });
  return finished.id;
}

/** The ids of the guideline documents a job's translation used. */
async function guidelinesUsedBy(jobId: string) {
  const [job] = await db
    .select({ provenance: schema.jobs.generationProvenance })
    .from(schema.jobs)
    .where(eq(schema.jobs.id, jobId));
  const provenance = parseGenerationProvenance(job?.provenance);
  expect(provenance, `job ${jobId} has no generation provenance`).not.toBeNull();
  return provenance!.guidelines.documents.map((document) => document.documentId);
}

/** The guideline's row on the knowledge page. */
function guidelineRow(page: Page, title: string) {
  return page.getByRole("row").filter({ hasText: title });
}

describe("Guideline assignment", () => {
  useE2eBrowser();

  it(
    "indexes a guideline, uses it only in its project, and stops using it once deleted",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const identity = await loginAsAdmin(page);
      const slug = identity.organizationSlug;
      const projectA = await provisionNativeProjectFixture(identity, "Guideline A", LOCALES);
      const projectB = await provisionNativeProjectFixture(identity, "Guideline B", LOCALES);
      const { secret } = await createApiKey(page, identity);

      // A word nothing else in the stack holds, so only this guideline matches the string.
      const word = `Zarvolin${randomUUID().slice(0, 8)}`;
      const title = `Checkout wording ${word}`;
      const content = `Always keep ${word} in capitals on checkout buttons.`;
      const sourceText = `Pay with ${word} at checkout`;

      const knowledgePath = organizationPath(slug, "/knowledge");
      const auth = await captureGoSvcAuth(page, /\/guidelines\/documents$/, () =>
        openPage(page, knowledgePath, "page-guidelines"),
      );
      const document = await uploadGuideline(auth, slug, title, content);
      await assignGuideline(auth, slug, document.id, projectA);

      // The worker reads the file, writes it to the index and marks it ready. The page polls
      // while a document is processing.
      await openPage(page, knowledgePath, "page-guidelines");
      await dismissUpdateAnnouncer(page, 1_000);
      await guidelineRow(page, title)
        .getByText(uiText(messages.ready), { exact: true })
        .waitFor({ state: "visible", timeout: INDEXED.timeout });
      const rows = await indexedRows(document.id);
      expect(rows.map((row) => row.text)).toEqual([content]);

      // Used in the project it is assigned to, and not in the other one.
      expect(await guidelinesUsedBy(await translateString(secret, projectA, sourceText))).toSatisfy(
        (ids: string[]) => ids.some((id) => sameDocument(id, document.id)),
      );
      expect(await guidelinesUsedBy(await translateString(secret, projectB, sourceText))).toSatisfy(
        (ids: string[]) => !ids.some((id) => sameDocument(id, document.id)),
      );

      // Deleting it from the knowledge page removes it from the index and from translations.
      const row = guidelineRow(page, title);
      await row.getByRole("button", { name: uiText(messages.delete) }).click();
      const confirm = page.getByRole("alertdialog", { name: uiText(messages.deleteTitle) });
      await confirm.waitFor({ state: "visible", timeout: 10_000 });
      await confirm.getByRole("button", { name: uiText(messages.delete) }).click();
      await row.waitFor({ state: "detached", timeout: 30_000 });

      await vi.waitFor(async () => expect(await indexedRows(document.id)).toEqual([]), INDEXED);
      expect(await guidelinesUsedBy(await translateString(secret, projectA, sourceText))).toSatisfy(
        (ids: string[]) => !ids.some((id) => sameDocument(id, document.id)),
      );
    },
    TEST_TIMEOUT_MS,
  );
});
