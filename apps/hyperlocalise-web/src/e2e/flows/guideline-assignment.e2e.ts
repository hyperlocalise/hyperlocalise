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
 *
 * Each test drives one step through its page and sets up the steps before it through go-svc, so a
 * failure points at one step.
 */
import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { guidelineDocumentAssignmentsMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/knowledge/_components/guideline-document-assignments.messages";
import { guidelineDocumentsSectionMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/knowledge/_components/guideline-documents-section.messages";
import { guidelineUploadMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/knowledge/upload/_components/guideline-upload.messages";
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

const listMessages = guidelineDocumentsSectionMessages;
const TEST_TIMEOUT_MS = 300_000;
const LOCALES = { sourceLocale: "en-US", targetLocales: ["fr-FR"] };
/** The mock's own port, published on the host for tests. */
const TURBOPUFFER_MOCK_URL = process.env.E2E_TURBOPUFFER_MOCK_URL ?? "http://localhost:4040";
/** The guideline worker runs in a Lambda after an SQS message. */
const INDEXED = { timeout: 120_000, interval: 2_000 };

type IndexRow = { id: string; document_id: string; revision_id: string; text: string };

/**
 * A new workspace with projects A and B, and a guideline whose only distinctive word is also in
 * `sourceText`, so the mock's word-match search finds it for that string and nothing else does.
 */
async function provisionWorld(page: Page) {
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
    title: `checkout-${word}.txt`,
    content: `Always keep ${word} in capitals on checkout buttons.`,
    sourceText: `Pay with ${word} at checkout`,
  };
}

type World = Awaited<ReturnType<typeof provisionWorld>>;

/** Opens the knowledge page and keeps the bearer token it lists guidelines with. */
function openKnowledge(page: Page, world: World): Promise<GoSvcAuth> {
  return captureGoSvcAuth(page, /\/guidelines\/documents$/, () =>
    openPage(page, organizationPath(world.slug, "/knowledge"), "page-guidelines"),
  );
}

/** Index rows and job provenance name a document `doc:{id}`; the API names it `{id}`. */
function sameDocument(indexedId: string, documentId: string) {
  return indexedId.replace(/^doc:/, "") === documentId;
}

/** Uploads the world's guideline as the upload page does: not global and with no project. */
async function seedGuideline(auth: GoSvcAuth, world: World) {
  const form = new FormData();
  form.set("title", world.title);
  form.set("file", new Blob([world.content], { type: "text/plain" }), world.title);
  const response = await fetch(goSvcOrgUrl(auth, world.slug, "guidelines", "documents"), {
    method: "POST",
    headers: auth.headers,
    body: form,
  });
  const text = await response.text();
  // go-svc answers 202: the worker reads the file afterwards.
  expect(response.status, text).toBe(202);
  const { guidelineDocument } = JSON.parse(text) as { guidelineDocument: { id: string } };
  await waitUntilIndexed(guidelineDocument.id, world.content);
  return guidelineDocument.id;
}

async function seedAssignment(
  auth: GoSvcAuth,
  world: World,
  documentId: string,
  project: NativeProjectFixture,
) {
  const url = goSvcOrgUrl(auth, world.slug, "guidelines", "documents", documentId, "projects");
  const response = await callGoSvc(auth, "POST", url, { projectId: project.projectId });
  expect([200, 201], response.text).toContain(response.status);
}

async function findGuideline(world: World) {
  const documents = schema.guidelineDocuments;
  const [document] = await db
    .select({ id: documents.id, status: documents.status, isGlobal: documents.isGlobal })
    .from(documents)
    .where(
      and(eq(documents.organizationId, world.organizationId), eq(documents.title, world.title)),
    );
  return document ?? null;
}

async function assignedProjectIds(documentId: string) {
  const assignments = schema.guidelineDocumentProjects;
  const rows = await db
    .select({ projectId: assignments.projectId })
    .from(assignments)
    .where(eq(assignments.documentId, documentId));
  return rows.map((row) => row.projectId);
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

/** Waits until the worker has marked the document ready and its text is in the index. */
async function waitUntilIndexed(documentId: string, content: string) {
  const documents = schema.guidelineDocuments;
  await vi.waitFor(async () => {
    const [document] = await db
      .select({ status: documents.status })
      .from(documents)
      .where(eq(documents.id, documentId));
    expect(document?.status).toBe("ready");
    // The worker marks the row ready before it writes the index, so wait for both.
    expect((await indexedRows(documentId)).map((row) => row.text)).toEqual([content]);
  }, INDEXED);
}

/** Translates the world's string in a project through the public API; returns the job id. */
async function translateString(world: World, project: NativeProjectFixture) {
  const { job } = await publicApiJson<{ job: { id: string } }>(world.secret, "/v1/jobs", 201, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      type: "string",
      projectId: project.projectId,
      stringInput: { sourceText: world.sourceText, ...LOCALES },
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

/** Whether a translation of the world's string in the project used the guideline. */
async function translationUses(world: World, project: NativeProjectFixture, documentId: string) {
  const jobId = await translateString(world, project);
  const [job] = await db
    .select({ provenance: schema.jobs.generationProvenance })
    .from(schema.jobs)
    .where(eq(schema.jobs.id, jobId));
  const provenance = parseGenerationProvenance(job?.provenance);
  expect(provenance, `job ${jobId} has no generation provenance`).not.toBeNull();
  return provenance!.guidelines.documents.some((document) =>
    sameDocument(document.documentId, documentId),
  );
}

/** The guideline's row on the knowledge page. */
function guidelineRow(page: Page, title: string) {
  return page.getByRole("row").filter({ hasText: title });
}

describe("Guideline assignment", () => {
  useE2eBrowser();

  it(
    "uploads a guideline from the upload page, indexes it and assigns it nowhere",
    async () => {
      const page = getE2ePage();
      const world = await provisionWorld(page);

      await openPage(
        page,
        organizationPath(world.slug, "/knowledge/upload"),
        "page-guideline-upload",
      );
      await dismissUpdateAnnouncer(page, 1_000);
      const upload = page.getByTestId("page-guideline-upload");
      const submit = upload.getByRole("button", {
        name: uiText(guidelineUploadMessages.uploadFile),
      });
      // The page renders before it hydrates, and a file chosen before that is ignored.
      await vi.waitFor(
        async () => {
          if (!(await submit.isEnabled())) {
            await upload.locator('input[type="file"]').setInputFiles({
              name: world.title,
              mimeType: "text/plain",
              buffer: Buffer.from(world.content),
            });
          }
          expect(await submit.isEnabled()).toBe(true);
        },
        { timeout: 30_000, interval: 500 },
      );
      await submit.click();

      // The page goes back to the list, which polls while the worker reads the file.
      await page.getByTestId("page-guidelines").waitFor({ state: "visible", timeout: 30_000 });
      await guidelineRow(page, world.title)
        .getByText(uiText(listMessages.ready), { exact: true })
        .waitFor({ state: "visible", timeout: INDEXED.timeout });

      const document = await findGuideline(world);
      expect(document).toMatchObject({ status: "ready", isGlobal: false });
      await waitUntilIndexed(document!.id, world.content);
      expect(await assignedProjectIds(document!.id)).toEqual([]);
      // Not assigned yet, so no project uses it.
      expect(await translationUses(world, world.projectA, document!.id)).toBe(false);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "uses a guideline only in the project it is assigned to",
    async () => {
      const page = getE2ePage();
      const world = await provisionWorld(page);
      const auth = await openKnowledge(page, world);
      const documentId = await seedGuideline(auth, world);

      await openPage(
        page,
        organizationPath(world.slug, `/knowledge/${documentId}`),
        "page-guideline-document",
      );
      await dismissUpdateAnnouncer(page, 1_000);
      const assignments = page.getByTestId("guideline-document-assignments");
      await assignments.getByRole("combobox").click();
      await page.getByRole("option", { name: world.projectA.projectName, exact: true }).click();
      await assignments
        .getByRole("button", {
          name: uiText(guidelineDocumentAssignmentsMessages.assign),
          exact: true,
        })
        .click();
      await assignments
        .getByRole("link", { name: world.projectA.projectName, exact: true })
        .waitFor({ state: "visible", timeout: 30_000 });
      expect(await assignedProjectIds(documentId)).toEqual([world.projectA.projectId]);

      expect(await translationUses(world, world.projectA, documentId)).toBe(true);
      expect(await translationUses(world, world.projectB, documentId)).toBe(false);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "stops using a guideline once it is deleted",
    async () => {
      const page = getE2ePage();
      const world = await provisionWorld(page);
      const auth = await openKnowledge(page, world);
      const documentId = await seedGuideline(auth, world);
      await seedAssignment(auth, world, documentId, world.projectA);
      expect(await translationUses(world, world.projectA, documentId)).toBe(true);

      await openPage(page, organizationPath(world.slug, "/knowledge"), "page-guidelines");
      await dismissUpdateAnnouncer(page, 1_000);
      const row = guidelineRow(page, world.title);
      await row.getByRole("button", { name: uiText(listMessages.delete) }).click();
      const confirm = page.getByRole("alertdialog", { name: uiText(listMessages.deleteTitle) });
      await confirm.waitFor({ state: "visible", timeout: 10_000 });
      await confirm.getByRole("button", { name: uiText(listMessages.delete) }).click();
      // The open dialog hides the page behind it from role lookups, so the row alone can look gone
      // before the guideline is.
      await vi.waitFor(async () => expect(await findGuideline(world)).toBeNull(), {
        timeout: 30_000,
        interval: 250,
      });
      await confirm.waitFor({ state: "detached", timeout: 10_000 });
      await row.waitFor({ state: "detached", timeout: 30_000 });

      await vi.waitFor(async () => expect(await indexedRows(documentId)).toEqual([]), INDEXED);
      expect(await translationUses(world, world.projectA, documentId)).toBe(false);
    },
    TEST_TIMEOUT_MS,
  );
});
