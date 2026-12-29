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
 * Creating, syncing and merging a branch that takes longer than a request: the `operations` worker
 * does it, and the page or the agent waits. The worker is paused, or stopped, to see the wait.
 */
import { and, eq, sql } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";
import { branchesPageMessages as messages } from "@/packages/projects/managing-branches/branches-page.messages";

import { getE2ePage, loginAsAdmin, openDialog, useE2eBrowser } from "../fixtures/browser";
import { seedLargeSourceFile } from "../helpers/content-editor-fixture";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { signInAgent } from "../helpers/mcp-agent";
import { callMcpTool, type McpToolAnswer } from "../helpers/mcp-client";
import {
  branchRow,
  createBranch,
  createBranchButton,
  fillBranchForm,
  mergeButton,
  openBranchesPage,
  openMergeDialog,
  readBranchStatus,
  readLastSyncedAt,
  readStrings,
  submitMerge,
  syncButton,
} from "../helpers/project-branches";
import { openOverview } from "../helpers/project-overview";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { uiPattern, uiText } from "../helpers/ui-text";
import {
  invokeFunction,
  waitForWaitingMessages,
  withWorkerPaused,
} from "../helpers/worker-lambdas";

const TEST_TIMEOUT_MS = 420_000;
const UI_TIMEOUT_MS = 30_000;
const WORKER = "operations";
const BRANCH = "release";
/** Enough for many batches, and quick to add. */
const STRING_COUNT = 3_000;

describe("branches that take a while", () => {
  useE2eBrowser();

  let page: Page;
  let identity: EmulatorIdentity;
  let project: NativeProjectFixture;

  beforeEach(async () => {
    page = getE2ePage();
    await page.context().clearCookies();
    identity = await loginAsAdmin(page);
    project = await provisionNativeProjectFixture(identity, "Large branch E2E");
  }, TEST_TIMEOUT_MS);

  const countStrings = async (branchName: string) =>
    Object.keys(await readStrings(project.projectId, branchName)).length;

  /** The project's operations of one type, and how each one stands. */
  const readOperations = (type: "branch.create" | "branch.sync" | "branch.merge") =>
    db
      .select({ status: schema.operations.status, attempts: schema.operations.attempts })
      .from(schema.operations)
      .where(
        and(eq(schema.operations.projectId, project.projectId), eq(schema.operations.type, type)),
      );

  const countMergeEvents = () =>
    db.$count(
      schema.organizationActivityEvents,
      and(
        eq(schema.organizationActivityEvents.organizationId, project.organizationId),
        eq(schema.organizationActivityEvents.eventType, "project_branch_merged"),
      ),
    );

  /** Waits until the dialog says what is going on, and after ten seconds what people can do. */
  async function expectWaiting(
    dialog: Locator,
    work: typeof messages.creating,
    hint: typeof messages.creatingSlow,
  ) {
    for (const message of [work, hint]) {
      await dialog
        .getByRole("status")
        .filter({ hasText: uiText(message) })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
    }
  }

  /** Waits until the dialog has closed by itself, which it does once the work has ended. */
  const waitUntilEnded = (dialog: Locator) =>
    dialog.waitFor({ state: "hidden", timeout: BACKGROUND_WORK.timeout });

  const waitForFact = (branchesPage: Locator, fact: string | RegExp) =>
    branchRow(branchesPage, BRANCH)
      .getByText(fact)
      .first()
      .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

  /** Makes a branch, adds a large file to it, and opens the dialog that merges it. */
  async function openLargeMerge() {
    await createBranch(page, project, BRANCH);
    await seedLargeSourceFile(project, STRING_COUNT, [], BRANCH);
    const branchesPage = await openBranchesPage(page, project);
    const dialog = await openMergeDialog(page, branchesPage, BRANCH, {
      added: STRING_COUNT,
      changed: 0,
      conflicted: 0,
    });
    return { branchesPage, dialog };
  }

  async function expectMerged(branchesPage: Locator) {
    await waitForFact(branchesPage, uiText(messages.mergedInto, { name: "main" }));
    expect(await mergeButton(branchesPage, BRANCH).count()).toBe(0);
    expect(await readBranchStatus(project.projectId, BRANCH)).toBe("merged");
    expect(await countStrings("main")).toBe(STRING_COUNT);
    expect(await countStrings(BRANCH)).toBe(0);
    expect(await countMergeEvents()).toBe(1);
  }

  // @journey branch.create.large
  it(
    "says that a large branch is being made, and shows it when it is ready",
    async () => {
      await seedLargeSourceFile(project, STRING_COUNT);
      const branchesPage = await openBranchesPage(page, project);
      const dialog = await fillBranchForm(page, branchesPage, { name: BRANCH });

      await withWorkerPaused(WORKER, async () => {
        await createBranchButton(dialog).click();
        await waitForWaitingMessages(WORKER, 1);
        await expectWaiting(dialog, messages.creating, messages.creatingSlow);
        expect(await readBranchStatus(project.projectId, BRANCH)).toBeNull();
      });

      await waitUntilEnded(dialog);
      await waitForFact(branchesPage, uiText(messages.stringCount, { count: STRING_COUNT }));
      expect(await readStrings(project.projectId, BRANCH)).toEqual(
        await readStrings(project.projectId, "main"),
      );
      expect(await readOperations("branch.create")).toEqual([{ status: "succeeded", attempts: 1 }]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey branch.sync.large
  it(
    "brings a large file in from the parent while the person waits",
    async () => {
      await createBranch(page, project, BRANCH);
      await seedLargeSourceFile(project, STRING_COUNT);
      const branchesPage = await openBranchesPage(page, project);
      const dialog = await openDialog(
        page,
        syncButton(branchesPage, BRANCH),
        uiText(messages.syncTitle, { name: BRANCH, parent: "main" }),
      );

      await withWorkerPaused(WORKER, async () => {
        await dialog
          .getByRole("button", { name: uiText(messages.confirmSync), exact: true })
          .click();
        await waitForWaitingMessages(WORKER, 1);
        await expectWaiting(dialog, messages.syncing, messages.syncingSlow);
        expect(await countStrings(BRANCH)).toBe(0);
        expect(await readLastSyncedAt(project.projectId, BRANCH)).toBeNull();
      });

      await waitUntilEnded(dialog);
      await waitForFact(branchesPage, uiPattern(messages.syncedAt));
      expect(await readStrings(project.projectId, BRANCH)).toEqual(
        await readStrings(project.projectId, "main"),
      );
      expect(await countStrings(BRANCH)).toBe(STRING_COUNT);
      expect(await readLastSyncedAt(project.projectId, BRANCH)).not.toBeNull();
    },
    TEST_TIMEOUT_MS,
  );

  // @journey branch.merge.large
  it(
    "finishes a large merge after the person has left the page",
    async () => {
      const { dialog } = await openLargeMerge();

      await withWorkerPaused(WORKER, async () => {
        await submitMerge(page, dialog, "use_base");
        await waitForWaitingMessages(WORKER, 1);
        await expectWaiting(dialog, messages.merging, messages.mergingSlow);
        expect(await readBranchStatus(project.projectId, BRANCH)).toBe("active");
        expect(await countStrings("main")).toBe(0);
        await openOverview(page, project);
      });

      await vi.waitFor(async () => {
        expect(await readBranchStatus(project.projectId, BRANCH)).toBe("merged");
      }, BACKGROUND_WORK);
      await expectMerged(await openBranchesPage(page, project));
    },
    TEST_TIMEOUT_MS,
  );

  // @journey branch.merge.large.agent
  it(
    "answers an agent when the merge has ended, and merges once when it asks again meanwhile",
    async () => {
      await openLargeMerge();
      const agent = await signInAgent(page, identity);
      const merge = () =>
        callMcpTool(agent, "merge_branch", {
          project: project.projectId,
          branch: BRANCH,
          strategy: "use_base",
        });

      let ended = false;
      const { answers } = await withWorkerPaused(WORKER, async () => {
        const calls: Array<Promise<McpToolAnswer>> = [merge()];
        await waitForWaitingMessages(WORKER, 1);
        // As after a lost connection. It joins the merge that is waiting.
        calls.push(merge());
        void Promise.race(calls).then(
          () => (ended = true),
          () => (ended = true),
        );
        await page.waitForTimeout(5_000);
        expect(ended).toBe(false);
        expect(await countStrings("main")).toBe(0);
        return { answers: Promise.all(calls) };
      });

      for (const { isError, body } of await answers) {
        expect({ isError, body }).toMatchObject({
          isError: false,
          body: { branch: { name: "main", keyCount: STRING_COUNT } },
        });
      }
      expect(await readOperations("branch.merge")).toEqual([{ status: "succeeded", attempts: 1 }]);
      await expectMerged(await openBranchesPage(page, project));
    },
    TEST_TIMEOUT_MS,
  );

  // @journey branch.merge.large.stopped
  it(
    "leaves nothing half merged when the worker loses the database, and tries again by itself",
    async () => {
      const { branchesPage, dialog } = await openLargeMerge();
      const { projectBranches: branches } = schema;

      await db.transaction(async (tx) => {
        // The merge marks the branch as merged after it has written the strings, so it waits there.
        await tx
          .select({ id: branches.id })
          .from(branches)
          .where(and(eq(branches.projectId, project.projectId), eq(branches.name, BRANCH)))
          .for("no key update");
        const self = await tx.execute<{ pid: number }>(sql`select pg_backend_pid() as pid`);
        const { pid } = self.rows[0]!;
        await submitMerge(page, dialog, "use_base");
        await vi.waitFor(async () => {
          const stopped = await db.execute(
            sql`select pg_terminate_backend(pid) from pg_stat_activity where ${pid}::int = any(pg_blocking_pids(pid))`,
          );
          expect(stopped.rows).toHaveLength(1);
        }, BACKGROUND_WORK);
        await vi.waitFor(async () => {
          expect(await readOperations("branch.merge")).toEqual([{ status: "queued", attempts: 1 }]);
        }, BACKGROUND_WORK);
        expect(await countStrings("main")).toBe(0);
        expect(await countStrings(BRANCH)).toBe(STRING_COUNT);
      });

      await waitUntilEnded(dialog);
      expect(await readOperations("branch.merge")).toEqual([{ status: "succeeded", attempts: 2 }]);
      await expectMerged(branchesPage);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey branch.merge.large.stopped
  it(
    "gives the merge of a worker that died to another one",
    async () => {
      const { branchesPage, dialog } = await openLargeMerge();
      const { operations } = schema;

      await withWorkerPaused(WORKER, async () => {
        await submitMerge(page, dialog, "use_base");
        await waitForWaitingMessages(WORKER, 1);
        // What a worker leaves that started a while ago and was killed. The waiting message then
        // finds nothing to do, so only the sweep can bring the merge back.
        await db
          .update(operations)
          .set({
            status: "running",
            attempts: 1,
            startedAt: sql`now() - interval '5 minutes'`,
            leaseExpiresAt: sql`now() - interval '4 minutes'`,
          })
          .where(
            and(eq(operations.projectId, project.projectId), eq(operations.type, "branch.merge")),
          );
      });
      await waitForWaitingMessages(WORKER, 0);
      expect(await readOperations("branch.merge")).toEqual([{ status: "running", attempts: 1 }]);

      // Production does this every minute.
      await invokeFunction(WORKER, {});

      await waitUntilEnded(dialog);
      expect(await readOperations("branch.merge")).toEqual([{ status: "succeeded", attempts: 2 }]);
      await expectMerged(branchesPage);
    },
    TEST_TIMEOUT_MS,
  );
});
