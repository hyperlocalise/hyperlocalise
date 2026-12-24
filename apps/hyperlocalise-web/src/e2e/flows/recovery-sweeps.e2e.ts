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
 * Uploads, guidelines and QA scans whose work got lost. Three scheduled jobs find them:
 * `source-ingest-sweep`, `guideline-ingest-sweep` and `translation-qa-scan`. Each must finish the
 * work once, and leave alone what is still being worked on or has already ended.
 *
 * The jobs look at every workspace, so these tests check their own rows and not the totals that a
 * job answers with.
 */
import { randomUUID } from "node:crypto";

import { and, asc, eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vite-plus/test";

import { guidelineDocumentsSectionMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/knowledge/_components/guideline-documents-section.messages";
import { db, schema } from "@/lib/database/client";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import { runCron } from "../helpers/cron";
import { startFileJob, waitForFileJob } from "../helpers/file-job-fixture";
import type { GoSvcAuth } from "../helpers/glossary-access-fixture";
import {
  guidelineRow,
  type GuidelineWorld,
  INDEXED,
  indexedRows,
  openKnowledge,
  provisionGuidelineWorld,
  seedAssignment,
  translationUses,
  uploadGuideline,
  waitUntilIndexed,
} from "../helpers/guideline-fixture";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { BACKGROUND_WORK, createApiKey, uploadSourceFile } from "../helpers/public-api";
import {
  countOpenFindings,
  expectListedFindings,
  openProjectQa,
  PROBLEM_KEYS,
  provisionQaProject,
  readRunFindings,
  readRuns,
  RESUMES_ALLOWED,
  runScan,
  seedStuckScan,
  waitForNextRun,
} from "../helpers/qa-findings-fixture";
import { uiText } from "../helpers/ui-text";
import {
  loseMessages,
  sendToWorker,
  waitForIdleWorker,
  waitForWaitingMessages,
  withWorkerPaused,
} from "../helpers/worker-lambdas";

const TEST_TIMEOUT_MS = 420_000;
const UI_TIMEOUT_MS = 30_000;
const MINUTE_MS = 60_000;
const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * MINUTE_MS);

/** Longer than any of the three jobs waits before it takes work for lost. */
const LOST_MINUTES = 60;

describe("source-ingest-sweep", () => {
  useE2eBrowser();

  type Workspace = { project: NativeProjectFixture; secret: string };

  async function provisionWorkspace(): Promise<Workspace> {
    const page = getE2ePage();
    await page.context().clearCookies();
    const identity = await loginAsAdmin(page);
    const project = await provisionNativeProjectFixture(identity, "Lost uploads E2E");
    const { secret } = await createApiKey(page, identity);
    return { project, secret };
  }

  /** The upload that stored this file. */
  async function readVersion(storedFileId: string) {
    const versions = schema.repositorySourceFileVersions;
    const [version] = await db
      .select({
        id: versions.id,
        fileId: versions.repositorySourceFileId,
        state: versions.ingestState,
        error: versions.ingestError,
        runId: versions.ingestWorkflowRunId,
      })
      .from(versions)
      .where(eq(versions.storedFileId, storedFileId));
    return version!;
  }

  async function waitForState(storedFileId: string, state: "ingested" | "failed") {
    return vi.waitFor(async () => {
      const version = await readVersion(storedFileId);
      expect(version.state).toBe(state);
      return version;
    }, BACKGROUND_WORK);
  }

  /** Uploads a file, waits until its import has ended in `state`, and returns its stored file. */
  async function upload(
    { project, secret }: Workspace,
    path: string,
    content: string,
    state: "ingested" | "failed" = "ingested",
  ) {
    const { id } = await uploadSourceFile(secret, project.projectId, path, content);
    await waitForState(id, state);
    return id;
  }

  /**
   * Puts an upload back to how it was stored, before anything read it. The app starts each import
   * itself, with no queue that a test could pause, so the import runs first and is then undone.
   */
  async function undoImport(
    storedFileId: string,
    change: Partial<typeof schema.repositorySourceFileVersions.$inferInsert>,
  ) {
    const {
      projectTranslationKeys: keys,
      repositorySourceFiles: files,
      repositorySourceFileVersions: versions,
    } = schema;
    const { id, fileId } = await readVersion(storedFileId);
    await db.transaction(async (tx) => {
      await tx.delete(keys).where(eq(keys.repositorySourceFileId, fileId));
      await tx
        .update(files)
        .set({ reconciledSourceFileVersionId: null })
        .where(eq(files.id, fileId));
      await tx
        .update(versions)
        .set({
          ingestState: "pending",
          ingestError: null,
          ingestedAt: null,
          ingestWorkflowRunId: null,
          ...change,
        })
        .where(eq(versions.id, id));
    });
  }

  /** Uploads a file whose import got lost. */
  async function uploadAndLose(
    workspace: Workspace,
    path: string,
    content: string,
    { endsAs = "ingested" as "ingested" | "failed", minutes = LOST_MINUTES } = {},
  ) {
    const storedFileId = await upload(workspace, path, content, endsAs);
    await undoImport(storedFileId, { createdAt: minutesAgo(minutes) });
    return storedFileId;
  }

  /**
   * Runs the job and waits until it has restarted another lost upload, the youngest one. An import
   * claims its upload before it reads the file, so by then any other upload the job had started
   * would show it.
   */
  async function sweepAndSettle(workspace: Workspace) {
    const path = `settle/${randomUUID().slice(0, 8)}.json`;
    const storedFileId = await uploadAndLose(workspace, path, JSON.stringify({ done: "Done" }), {
      minutes: LOST_MINUTES / 2,
    });
    await runCron("source-ingest-sweep");
    await waitForState(storedFileId, "ingested");
  }

  /** Every string stored for a file, hidden ones too, as `key: text`. */
  async function readStrings(projectId: string, path: string) {
    const { projectTranslationKeys: keys, repositorySourceFiles: files } = schema;
    const rows = await db
      .select({ key: keys.key, text: keys.sourceText })
      .from(keys)
      .innerJoin(files, eq(files.id, keys.repositorySourceFileId))
      .where(and(eq(files.projectId, projectId), eq(files.sourcePath, path)))
      .orderBy(asc(keys.key));
    return rows.map(({ key, text }) => `${key}: ${text}`);
  }

  // @journey files.upload.lost
  it(
    "imports a lost upload once, and it can be translated",
    async () => {
      const workspace = await provisionWorkspace();
      const { organizationId, projectId } = workspace.project;
      const path = "locales/lost.json";
      const storedFileId = await uploadAndLose(
        workspace,
        path,
        JSON.stringify({ signOut: "Sign out", welcome: "Welcome back" }),
      );
      expect(await readStrings(projectId, path)).toEqual([]);

      // The second run may find the upload still waiting for the first one's import to start.
      await runCron("source-ingest-sweep");
      await runCron("source-ingest-sweep");
      const imported = await waitForState(storedFileId, "ingested");
      const strings = ["signOut: Sign out", "welcome: Welcome back"];
      expect(await readStrings(projectId, path)).toEqual(strings);

      // Once more, now that it is imported.
      await sweepAndSettle(workspace);
      expect(await readVersion(storedFileId)).toEqual(imported);
      expect(await readStrings(projectId, path)).toEqual(strings);
      expect(
        await db.$count(
          schema.repositorySourceFileVersions,
          eq(schema.repositorySourceFileVersions.repositorySourceFileId, imported.fileId),
        ),
      ).toBe(1);

      const jobId = await startFileJob({
        secret: workspace.secret,
        organizationId,
        projectId,
        fileId: storedFileId,
        fileFormat: "json",
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
      });
      expect(await waitForFileJob(jobId)).toMatchObject({ status: "succeeded", lastError: null });
      const translations = await db
        .select({ text: schema.projectTranslations.text })
        .from(schema.projectTranslations)
        .where(eq(schema.projectTranslations.projectId, projectId))
        .orderBy(asc(schema.projectTranslations.text));
      expect(translations.map(({ text }) => text)).toEqual([
        "[fr-FR] Sign out",
        "[fr-FR] Welcome back",
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.upload.lost
  it(
    "does not start an upload again that is new or still being read",
    async () => {
      const workspace = await provisionWorkspace();
      const { projectId } = workspace.project;
      const content = JSON.stringify({ title: "Your cart" });
      const reading = await upload(workspace, "locales/reading.json", content);
      const runId = `run_${randomUUID()}`;
      await undoImport(reading, {
        ingestState: "ingesting",
        ingestWorkflowRunId: runId,
        createdAt: minutesAgo(LOST_MINUTES),
      });
      const fresh = await upload(workspace, "locales/fresh.json", content);
      await undoImport(fresh, { createdAt: new Date() });

      await sweepAndSettle(workspace);
      expect(await readVersion(reading)).toMatchObject({ state: "ingesting", runId });
      expect(await readVersion(fresh)).toMatchObject({ state: "pending", runId: null });
      expect(await readStrings(projectId, "locales/reading.json")).toEqual([]);
      expect(await readStrings(projectId, "locales/fresh.json")).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.upload.lost
  it(
    "ends a file that cannot be read as failed, and does not try it again",
    async () => {
      const workspace = await provisionWorkspace();
      const path = "locales/broken.json";
      const storedFileId = await uploadAndLose(workspace, path, '{\n  "title": "Your cart",\n', {
        endsAs: "failed",
      });

      await runCron("source-ingest-sweep");
      const failed = await waitForState(storedFileId, "failed");
      // The parser's own words, which `hl entries` prints.
      expect(failed.error).toContain("unexpected end of JSON input");
      expect(failed.runId).not.toBeNull();

      await sweepAndSettle(workspace);
      expect(await readVersion(storedFileId)).toEqual(failed);
      expect(await readStrings(workspace.project.projectId, path)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.upload.lost
  it(
    "keeps a newer version when the one before it was lost",
    async () => {
      const workspace = await provisionWorkspace();
      const path = "locales/cart.json";
      const older = await uploadAndLose(workspace, path, JSON.stringify({ title: "Your cart" }));
      const newer = await upload(workspace, path, JSON.stringify({ title: "Your basket" }));
      const imported = await readVersion(newer);
      expect(imported.fileId).toBe((await readVersion(older)).fileId);

      await sweepAndSettle(workspace);
      expect(await readStrings(workspace.project.projectId, path)).toEqual(["title: Your basket"]);
      expect(await readVersion(newer)).toEqual(imported);
      expect(await readVersion(older)).toMatchObject({ state: "pending", runId: null });
    },
    TEST_TIMEOUT_MS,
  );
});

describe("guideline-ingest-sweep", () => {
  useE2eBrowser();

  const WORKER = "guideline-ingest";
  /** `guidelineSweepMaxAttempts` in go-svc. */
  const SWEEPS_ALLOWED = 24;
  const documents = schema.guidelineDocuments;

  async function readDocument(documentId: string) {
    const [document] = await db
      .select({
        status: documents.status,
        errorCode: documents.errorCode,
        content: documents.content,
        revisionId: documents.revisionId,
        indexedRevisionId: documents.indexedRevisionId,
        enqueuedAt: documents.enqueuedAt,
        sweepAttempts: documents.sweepAttempts,
      })
      .from(documents)
      .where(eq(documents.id, documentId));
    return document!;
  }

  /** Makes a guideline's last message look an hour old. The job counts from there. */
  async function backdateMessage(documentId: string) {
    const enqueuedAt = minutesAgo(LOST_MINUTES);
    await db.update(documents).set({ enqueuedAt }).where(eq(documents.id, documentId));
    return enqueuedAt;
  }

  /** Uploads the world's guideline and loses the message that tells the worker about it. */
  async function uploadAndLose(auth: GoSvcAuth, world: GuidelineWorld, content?: string) {
    await waitForIdleWorker(WORKER);
    const documentId = await withWorkerPaused(WORKER, async () => {
      const id = await uploadGuideline(auth, world, { content });
      await waitForWaitingMessages(WORKER, 1);
      await loseMessages(WORKER);
      return id;
    });
    await backdateMessage(documentId);
    expect(await readDocument(documentId)).toMatchObject({
      status: "processing",
      indexedRevisionId: null,
    });
    return documentId;
  }

  // @journey guide.upload.lost
  it(
    "reads and indexes a lost guideline once, and translations use it",
    async () => {
      const page = getE2ePage();
      const world = await provisionGuidelineWorld(page);
      const auth = await openKnowledge(page, world);
      const documentId = await uploadAndLose(auth, world);
      await openKnowledge(page, world);
      const row = guidelineRow(page, world.title);
      await row
        .getByText(uiText(guidelineDocumentsSectionMessages.processing), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      // Two runs an hour apart, before the worker gets to either message.
      await withWorkerPaused(WORKER, async () => {
        const lostAt = (await readDocument(documentId)).enqueuedAt;
        await runCron("guideline-ingest-sweep");
        expect((await readDocument(documentId)).enqueuedAt.getTime()).toBeGreaterThan(
          lostAt.getTime(),
        );
        const sentAt = await backdateMessage(documentId);
        await runCron("guideline-ingest-sweep");
        expect((await readDocument(documentId)).enqueuedAt.getTime()).toBeGreaterThan(
          sentAt.getTime(),
        );
      });

      await row
        .getByText(uiText(guidelineDocumentsSectionMessages.ready), { exact: true })
        .waitFor({ state: "visible", timeout: INDEXED.timeout });
      await waitForIdleWorker(WORKER);
      await waitUntilIndexed(documentId, world.content);
      const document = await readDocument(documentId);
      expect(document).toMatchObject({ status: "ready", errorCode: null, content: world.content });
      expect(document.indexedRevisionId).toBe(document.revisionId);
      expect(await db.$count(documents, eq(documents.organizationId, world.organizationId))).toBe(
        1,
      );

      await seedAssignment(auth, world, documentId, world.projectA);
      expect(await translationUses(world, world.projectA, documentId)).toBe(true);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey guide.upload.lost
  it(
    "does not send a guideline again whose message still waits",
    async () => {
      const page = getE2ePage();
      const world = await provisionGuidelineWorld(page);
      const auth = await openKnowledge(page, world);
      const documentId = await withWorkerPaused(WORKER, async () => {
        const id = await uploadGuideline(auth, world);
        const before = await readDocument(id);
        expect(before.status).toBe("processing");
        await runCron("guideline-ingest-sweep");
        // The job writes down when it sends a message.
        expect(await readDocument(id)).toEqual(before);
        return id;
      });
      await waitUntilIndexed(documentId, world.content);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey guide.upload.lost
  it(
    "ends a guideline that has no text as failed, and does not try it again",
    async () => {
      const page = getE2ePage();
      const world = await provisionGuidelineWorld(page);
      const auth = await openKnowledge(page, world);
      const documentId = await uploadAndLose(auth, world, " \n\n ");

      await runCron("guideline-ingest-sweep");
      await vi.waitFor(async () => {
        expect(await readDocument(documentId)).toMatchObject({
          status: "failed",
          errorCode: "no_text",
        });
      }, INDEXED);

      const enqueuedAt = await backdateMessage(documentId);
      await runCron("guideline-ingest-sweep");
      expect(await readDocument(documentId)).toMatchObject({
        status: "failed",
        errorCode: "no_text",
        enqueuedAt,
      });
      expect(await indexedRows(documentId)).toEqual([]);
      await openKnowledge(page, world);
      await guidelineRow(page, world.title)
        .getByText(uiText(guidelineDocumentsSectionMessages.failed), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey guide.upload.lost
  it(
    "ends a guideline whose stored file is gone as failed, and a new file repairs it",
    async () => {
      const page = getE2ePage();
      const world = await provisionGuidelineWorld(page);
      const auth = await openKnowledge(page, world);
      const documentId = await uploadAndLose(auth, world);
      await db
        .update(documents)
        .set({ storageKey: `missing/${randomUUID()}.txt` })
        .where(eq(documents.id, documentId));

      await runCron("guideline-ingest-sweep");
      await vi.waitFor(async () => {
        expect(await readDocument(documentId)).toMatchObject({
          status: "failed",
          errorCode: "file_missing",
        });
      }, INDEXED);

      const enqueuedAt = await backdateMessage(documentId);
      await runCron("guideline-ingest-sweep");
      expect(await readDocument(documentId)).toMatchObject({
        status: "failed",
        errorCode: "file_missing",
        enqueuedAt,
      });
      await openKnowledge(page, world);
      await guidelineRow(page, world.title)
        .getByText(uiText(guidelineDocumentsSectionMessages.failed), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      const content = `${world.content} Never shorten it.`;
      await uploadGuideline(auth, world, { content, documentId });
      await waitUntilIndexed(documentId, content);
      expect(await readDocument(documentId)).toMatchObject({ status: "ready", errorCode: null });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey guide.upload.lost
  it(
    "gives up on a guideline that never finishes, and a new file starts over",
    async () => {
      const page = getE2ePage();
      const world = await provisionGuidelineWorld(page);
      const auth = await openKnowledge(page, world);
      const documentId = await uploadAndLose(auth, world);
      await db
        .update(documents)
        .set({ sweepAttempts: SWEEPS_ALLOWED - 1 })
        .where(eq(documents.id, documentId));

      // The last try is lost too.
      await withWorkerPaused(WORKER, async () => {
        await runCron("guideline-ingest-sweep");
        await waitForWaitingMessages(WORKER, 1);
        await loseMessages(WORKER);
      });
      expect(await readDocument(documentId)).toMatchObject({
        status: "processing",
        sweepAttempts: SWEEPS_ALLOWED,
      });

      const enqueuedAt = await backdateMessage(documentId);
      await runCron("guideline-ingest-sweep");
      expect(await readDocument(documentId)).toMatchObject({
        status: "failed",
        errorCode: "processing_stalled",
        enqueuedAt,
      });

      const content = `${world.content} Never shorten it.`;
      await uploadGuideline(auth, world, { content, documentId });
      await waitUntilIndexed(documentId, content);
      expect(await readDocument(documentId)).toMatchObject({
        status: "ready",
        errorCode: null,
        sweepAttempts: 0,
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey guide.upload.lost
  it(
    "keeps a newer file when the one before it was lost",
    async () => {
      const page = getE2ePage();
      const world = await provisionGuidelineWorld(page);
      const auth = await openKnowledge(page, world);
      const documentId = await uploadAndLose(auth, world);
      const older = await readDocument(documentId);

      const content = `${world.content} Never shorten it.`;
      await uploadGuideline(auth, world, { content, documentId });
      await waitUntilIndexed(documentId, content);
      await waitForIdleWorker(WORKER);
      const enqueuedAt = await backdateMessage(documentId);
      await runCron("guideline-ingest-sweep");
      // The lost message turns up after all.
      await sendToWorker(WORKER, world.organizationId, {
        schemaVersion: 1,
        operation: "extract_index",
        organizationId: world.organizationId,
        documentId,
        revisionId: older.revisionId,
      });
      await waitForIdleWorker(WORKER);

      const document = await readDocument(documentId);
      expect(document).toMatchObject({ status: "ready", content, enqueuedAt });
      expect(document.revisionId).not.toBe(older.revisionId);
      expect(document.indexedRevisionId).toBe(document.revisionId);
      expect((await indexedRows(documentId)).map((row) => row.text)).toEqual([content]);
    },
    TEST_TIMEOUT_MS,
  );
});

describe("translation-qa-scan", () => {
  useE2eBrowser();

  const PROBLEMS = Object.values(PROBLEM_KEYS);

  /** Each problem is open once, over all of the project's scans. */
  async function expectOpenOnce(projectId: string) {
    for (const key of PROBLEMS) {
      expect(await countOpenFindings(projectId, key), key).toBe(1);
    }
  }

  // @journey qa.scan.stop
  it(
    "finishes a stuck scan once, and a new scan can start",
    async () => {
      const { page, project } = await provisionQaProject();
      const stuckRunId = await seedStuckScan(project);

      await runCron("translation-qa-scan");
      await runCron("translation-qa-scan");
      const finished = await waitForNextRun(project.projectId, 0);
      expect(finished).toMatchObject({
        id: stuckRunId,
        resumeCount: 1,
        findingCount: PROBLEMS.length,
        errorCode: null,
      });
      expect((await readRunFindings(stuckRunId)).map(({ key }) => key).toSorted()).toEqual(
        PROBLEMS.toSorted(),
      );
      await openProjectQa(page, project);
      await expectListedFindings(page, PROBLEMS);

      const next = await runScan(page, project);
      expect(next.id).not.toBe(stuckRunId);
      expect(next.findingCount).toBe(PROBLEMS.length);
      // Each scan keeps its own findings, and only problems that are gone get resolved.
      expect((await readRunFindings(next.id)).map(({ key }) => key).toSorted()).toEqual(
        PROBLEMS.toSorted(),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.scan.stop
  it(
    "keeps the findings of a scan that stopped just before its end",
    async () => {
      const { page, project } = await provisionQaProject();
      const scan = await runScan(page, project);
      const findings = await readRunFindings(scan.id);
      expect(findings).toHaveLength(PROBLEMS.length);
      expect(scan.progress?.phase).toBe("finalizing");
      const { translationQaRuns: runs } = schema;
      await db
        .update(runs)
        .set({
          status: "running",
          completedAt: null,
          findingCount: 0,
          errorCount: 0,
          warningCount: 0,
          updatedAt: minutesAgo(LOST_MINUTES),
        })
        .where(eq(runs.id, scan.id));

      await runCron("translation-qa-scan");
      const finished = await waitForNextRun(project.projectId, 0);
      expect(finished).toMatchObject({
        id: scan.id,
        resumeCount: 1,
        findingCount: scan.findingCount,
        errorCount: scan.errorCount,
        warningCount: scan.warningCount,
      });
      expect(await readRunFindings(scan.id)).toEqual(findings);
      await expectOpenOnce(project.projectId);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.scan.stop
  it(
    "leaves a working scan alone, and fails one it has restarted too often",
    async () => {
      const { page, project } = await provisionQaProject();
      const { projectId } = project;
      const runId = await seedStuckScan(project, { lastProgressAt: new Date() });
      const [working] = await readRuns(projectId);
      await runCron("translation-qa-scan");
      expect(await readRuns(projectId)).toEqual([working]);

      const { translationQaRuns: runs } = schema;
      await db
        .update(runs)
        .set({ resumeCount: RESUMES_ALLOWED, updatedAt: minutesAgo(LOST_MINUTES) })
        .where(eq(runs.id, runId));
      await runCron("translation-qa-scan");
      const [failed] = await readRuns(projectId);
      expect(failed).toMatchObject({
        id: runId,
        status: "failed",
        errorCode: "qa_scan_stale",
        resumeCount: RESUMES_ALLOWED,
      });
      expect(failed!.errorMessage).toBeTruthy();
      await runCron("translation-qa-scan");
      expect(await readRuns(projectId)).toEqual([failed]);

      const next = await runScan(page, project);
      expect(next.findingCount).toBe(PROBLEMS.length);
      await expectOpenOnce(projectId);
    },
    TEST_TIMEOUT_MS,
  );
});
