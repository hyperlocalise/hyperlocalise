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
 * What happens to the work on a branch when something goes wrong, who may ask for it, and what an
 * agent hears: lost answers, a server that is gone for a while, a worker that stops, a branch that
 * is deleted meanwhile, two syncs at once, and work that outlasts an MCP call.
 */
import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";
import type { Locator, Page, Route } from "playwright";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";
import { branchesPageMessages as messages } from "@/packages/projects/managing-branches/branches-page.messages";

import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  openDialog,
  provisionWorkspaceIdentity,
  useE2eBrowser,
} from "../fixtures/browser";
import { REFUSED_STATUSES } from "../helpers/access-fixture";
import {
  BRANCH_WORKER,
  expectWaiting,
  loseDatabaseHalfway,
  readBranchOperations,
} from "../helpers/branch-operations";
import { signInMember } from "../helpers/content-editor-fixture";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import { failRequests } from "../helpers/failing-requests";
import { expectFailure, failureNotice } from "../helpers/failure-notice";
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
import { addAgentTeammate, expectRefusals, signInAgent } from "../helpers/mcp-agent";
import { callMcpTool, mcpToolJson, type McpToolAnswer } from "../helpers/mcp-client";
import { openMembersPage, orgRequest } from "../helpers/members";
import {
  branchRow,
  createBranch,
  createBranchButton,
  fillBranchForm,
  openBranchesPage,
  readBranches,
  readBranchStatus,
  readLastSyncedAt,
  readStringRows,
  readStrings,
  syncButton,
  uploadSource,
  type Strings,
} from "../helpers/project-branches";
import { openOverview } from "../helpers/project-overview";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { uiPattern, uiText } from "../helpers/ui-text";
import {
  deliverToWorker,
  waitForIdleWorker,
  waitForWaitingMessages,
  withWorkerPaused,
} from "../helpers/worker-lambdas";

const TEST_TIMEOUT_MS = 420_000;
const UI_TIMEOUT_MS = 30_000;
/** A tool answers after four minutes that the work goes on. The agent waits a little longer. */
const AGENT_WAIT_MS = 290_000;
const LONG_WAIT_TEST_TIMEOUT_MS = 720_000;
const BRANCH = "release";

const untranslated = (sourceText: string) => ({ sourceText, text: null, status: null });
const BEFORE: Strings = {
  title: untranslated("Your basket"),
  pay: untranslated("Pay now"),
};
/** One string changed and one added. */
const AFTER: Strings = {
  ...BEFORE,
  title: untranslated("Your bag"),
  coupon: untranslated("Add a coupon"),
};

describe("work on branches when something goes wrong", () => {
  useE2eBrowser();

  let page: Page;
  let identity: EmulatorIdentity;
  let project: NativeProjectFixture;

  beforeEach(async () => {
    page = getE2ePage();
    await page.context().clearCookies();
    identity = await loginAsAdmin(page);
    project = await provisionNativeProjectFixture(identity, "Branch recovery E2E");
  }, TEST_TIMEOUT_MS);

  /** Makes a branch, and then changes main, so that a sync has something to bring in. */
  async function makeBranchBehindMain() {
    await uploadSource(page, project, "main", BEFORE);
    await createBranch(page, project, BRANCH);
    await uploadSource(page, project, "main", AFTER);
  }

  const readSyncs = () => readBranchOperations(project.projectId, "branch.sync");
  const countOperations = () =>
    db.$count(schema.operations, eq(schema.operations.projectId, project.projectId));

  /** The branch has each of main's changes, once. */
  async function expectSynced() {
    const rows = await readStringRows(project.projectId, BRANCH);
    expect(rows.map(({ key }) => key)).toEqual(Object.keys(AFTER).sort());
    expect(await readStrings(project.projectId, BRANCH)).toEqual(AFTER);
    expect(await readLastSyncedAt(project.projectId, BRANCH)).not.toBeNull();
  }

  async function expectNotSynced() {
    expect(await readStrings(project.projectId, BRANCH)).toEqual(BEFORE);
    expect(await readLastSyncedAt(project.projectId, BRANCH)).toBeNull();
  }

  /** Opens the Branches page and the dialog that syncs the branch. `sync` presses its button. */
  async function openSync() {
    const branchesPage = await openBranchesPage(page, project);
    const dialog = await openDialog(
      page,
      syncButton(branchesPage, BRANCH),
      uiText(messages.syncTitle, { name: BRANCH, parent: "main" }),
    );
    const sync = () =>
      dialog.getByRole("button", { name: uiText(messages.confirmSync), exact: true }).click();
    return { branchesPage, dialog, sync };
  }

  const waitUntilEnded = (dialog: Locator) =>
    dialog.waitFor({ state: "hidden", timeout: BACKGROUND_WORK.timeout });

  const waitForSyncedRow = (branchesPage: Locator) =>
    branchRow(branchesPage, BRANCH)
      .getByText(uiPattern(messages.syncedAt))
      .first()
      .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

  /** Opens the Branches page as whoever is signed in, and keeps what it calls go-svc with. */
  const openAsCaller = () =>
    captureGoSvcAuth(page, /\/branches$/, () => openBranchesPage(page, project));

  /** Calls a route of the project's branches as this person. */
  const callBranches = (
    auth: GoSvcAuth,
    method: "POST" | "DELETE",
    segments: string[],
    body?: unknown,
  ) =>
    callGoSvc(
      auth,
      method,
      goSvcOrgUrl(
        auth,
        project.organizationSlug,
        "projects",
        project.projectId,
        "branches",
        ...segments,
      ),
      body,
    );

  /** Asks for the work to be done in the background, as the Branches page does. */
  function startWork(auth: GoSvcAuth, segments: string[], body: unknown) {
    const headers = { ...auth.headers, Prefer: "respond-async", "Idempotency-Key": randomUUID() };
    return callBranches({ ...auth, headers }, "POST", segments, body);
  }

  /** Starts a sync and returns the id of its operation. */
  async function startSync(auth: GoSvcAuth) {
    const { status, text } = await startWork(auth, [BRANCH, "sync"], { strategy: "use_base" });
    expect(status, text).toBe(202);
    return (JSON.parse(text) as { operation: { id: string } }).operation.id;
  }

  // @journey branch.roles.background
  it.each(["reviewer", "translator"] as const)(
    "refuses a %s at once, and saves no work to do later",
    async (role) => {
      await makeBranchBehindMain();
      const operations = await countOperations();
      const branches = await readBranches(project.projectId);
      await signInMember(page, identity, role);
      const auth = await openAsCaller();

      for (const [segments, body] of [
        [[], { name: "hotfix" }],
        [[BRANCH, "sync"], { strategy: "use_base" }],
        [[BRANCH, "merge"], { strategy: "use_base" }],
      ] as const) {
        const { status, text } = await startWork(auth, [...segments], body);
        expect({ status, body: JSON.parse(text) as unknown }).toMatchObject({
          status: 403,
          body: { error: "forbidden" },
        });
      }
      expect(await countOperations()).toBe(operations);
      expect(await readBranches(project.projectId)).toEqual(branches);
      await expectNotSynced();
    },
    TEST_TIMEOUT_MS,
  );

  // @journey branch.roles.background
  it(
    "keeps the work from people of another workspace",
    async () => {
      await makeBranchBehindMain();
      const auth = await openAsCaller();
      const outsider = await provisionWorkspaceIdentity();

      await withWorkerPaused(BRANCH_WORKER, async () => {
        const path = `/operations/${await startSync(auth)}`;
        const own = await callGoSvc(
          auth,
          "GET",
          goSvcOrgUrl(auth, project.organizationSlug, ...path.slice(1).split("/")),
        );
        expect(own.status, own.text).toBe(200);

        await page.context().clearCookies();
        await loginAsIdentity(page, outsider);
        const authorization = await openMembersPage(page, outsider);
        for (const [method, route] of [
          ["GET", path],
          ["POST", `${path}/cancel`],
        ] as const) {
          // In their own workspace it does not exist, and the other workspace does not let them in.
          expect(
            await orgRequest(authorization, outsider.organizationSlug, method, route),
          ).toMatchObject({ status: 404, body: { error: "operation_not_found" } });
          const { status } = await orgRequest(
            authorization,
            project.organizationSlug,
            method,
            route,
          );
          expect(REFUSED_STATUSES).toContain(status);
        }
        expect(await readSyncs()).toEqual([{ status: "queued", attempts: 0 }]);
      });

      await vi.waitFor(async () => {
        expect(await readSyncs()).toEqual([{ status: "succeeded", attempts: 1 }]);
      }, BACKGROUND_WORK);
      await expectSynced();
    },
    TEST_TIMEOUT_MS,
  );

  // @journey branch.create.large.lost
  it(
    "makes one branch when the answer to the first request is lost",
    async () => {
      await uploadSource(page, project, "main", BEFORE);
      const branchesPage = await openBranchesPage(page, project);
      const dialog = await fillBranchForm(page, branchesPage, { name: BRANCH });

      const keys: Array<string | undefined> = [];
      const isBranches = (url: URL) => url.pathname.endsWith("/branches");
      const loseFirstAnswer = async (route: Route) => {
        if (route.request().method() !== "POST") return route.fallback();
        keys.push(route.request().headers()["idempotency-key"]);
        if (keys.length > 1) return route.fallback();
        // go-svc gets the request and starts the work, and the page never hears of it.
        const response = await route.fetch();
        expect(response.status()).toBe(202);
        await route.abort("connectionreset");
      };
      await page.route(isBranches, loseFirstAnswer);
      try {
        await createBranchButton(dialog).click();
        await waitUntilEnded(dialog);
      } finally {
        await page.unroute(isBranches, loseFirstAnswer);
      }

      expect(keys).toHaveLength(2);
      expect(keys[0]).toBeTruthy();
      expect(keys[1]).toBe(keys[0]);
      await branchRow(branchesPage, BRANCH).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await readBranchOperations(project.projectId, "branch.create")).toEqual([
        { status: "succeeded", attempts: 1 },
      ]);
      expect(Object.keys(await readBranches(project.projectId)).sort()).toEqual(["main", BRANCH]);
      expect(await readStrings(project.projectId, BRANCH)).toEqual(BEFORE);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey branch.sync.large.offline
  it(
    "keeps waiting while the server cannot be reached, and then shows the result",
    async () => {
      await makeBranchBehindMain();
      const { branchesPage, dialog, sync } = await openSync();
      const reads = await failRequests(
        page,
        "GET",
        ({ pathname }) => pathname.includes("/operations/"),
        { unreachable: true },
      );
      try {
        await sync();
        await vi.waitFor(async () => {
          expect(reads.failed()).toBeGreaterThanOrEqual(2);
          expect(await readSyncs()).toEqual([{ status: "succeeded", attempts: 1 }]);
        }, BACKGROUND_WORK);
        // The work is done, and the page could not hear of it. It neither fails nor gives up.
        await expectWaiting(dialog, messages.syncing);
        expect(await failureNotice(page).count()).toBe(0);
        reads.recover();
        await waitUntilEnded(dialog);
      } finally {
        await reads.stop();
      }
      await waitForSyncedRow(branchesPage);
      await expectSynced();
      expect(await readSyncs()).toHaveLength(1);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey branch.sync.large.left
  it(
    "finishes a sync after the person has left the page, and shows it when they are back",
    async () => {
      await makeBranchBehindMain();
      const { dialog, sync } = await openSync();

      await withWorkerPaused(BRANCH_WORKER, async () => {
        await sync();
        await waitForWaitingMessages(BRANCH_WORKER, 1);
        await expectWaiting(dialog, messages.syncing);
        await openOverview(page, project);
        await expectNotSynced();
      });

      await vi.waitFor(async () => {
        expect(await readSyncs()).toEqual([{ status: "succeeded", attempts: 1 }]);
      }, BACKGROUND_WORK);
      await waitForSyncedRow(await openBranchesPage(page, project));
      await expectSynced();
    },
    TEST_TIMEOUT_MS,
  );

  // @journey branch.sync.large.stopped
  it(
    "leaves nothing half synced when the worker loses the database, and tries again by itself",
    async () => {
      await makeBranchBehindMain();
      const { branchesPage, dialog, sync } = await openSync();

      await loseDatabaseHalfway(project.projectId, BRANCH, {
        start: sync,
        meanwhile: async () => {
          await vi.waitFor(async () => {
            expect(await readSyncs()).toEqual([{ status: "queued", attempts: 1 }]);
          }, BACKGROUND_WORK);
          await expectNotSynced();
        },
      });

      await waitUntilEnded(dialog);
      expect(await readSyncs()).toEqual([{ status: "succeeded", attempts: 2 }]);
      await waitForSyncedRow(branchesPage);
      await expectSynced();
    },
    TEST_TIMEOUT_MS,
  );

  // @journey branch.sync.large.gone
  it.each(["deleted", "merged"] as const)(
    "says why a sync failed when the branch was %s while it waited",
    async (change) => {
      await makeBranchBehindMain();
      const auth = await openAsCaller();
      const { dialog, sync } = await openSync();

      await withWorkerPaused(BRANCH_WORKER, async () => {
        await sync();
        await waitForWaitingMessages(BRANCH_WORKER, 1);
        // Another person does this meanwhile. Without `Prefer` it is done when go-svc answers.
        const { status, text } = await (change === "deleted"
          ? callBranches(auth, "DELETE", [BRANCH])
          : callBranches(auth, "POST", [BRANCH, "merge"], { strategy: "use_base" }));
        expect(status, text).toBeLessThan(300);
        expect(await readBranchStatus(project.projectId, BRANCH)).toBe(
          change === "deleted" ? null : "merged",
        );
      });

      await expectFailure(page, uiText(messages.syncFailed), BACKGROUND_WORK);
      const { operations } = schema;
      const failed = await db
        .select({
          status: operations.status,
          errorCode: operations.errorCode,
          errorMessage: operations.errorMessage,
        })
        .from(operations)
        .where(
          and(eq(operations.projectId, project.projectId), eq(operations.type, "branch.sync")),
        );
      expect(failed).toMatchObject([{ status: "failed", errorCode: "branch_not_found" }]);
      const reason = failed[0]!.errorMessage;
      expect(reason).toBeTruthy();
      await expectFailure(page, reason!);
      expect(await dialog.isVisible()).toBe(true);

      expect(await readStrings(project.projectId, BRANCH)).toEqual({});
      expect(await readStrings(project.projectId, "main")).toEqual(AFTER);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey branch.sync.large.twice
  it(
    "brings each change in once when two people sync a branch at the same time",
    async () => {
      await makeBranchBehindMain();
      const auth = await openAsCaller();

      await withWorkerPaused(BRANCH_WORKER, async () => {
        const ids = [await startSync(auth), await startSync(auth)];
        expect(new Set(ids).size).toBe(2);
        // Handed over together, so that neither sync waits for the other one's message.
        const accepted = await Promise.all(
          ids.map((operationId) =>
            deliverToWorker(BRANCH_WORKER, { schemaVersion: 1, operationId }),
          ),
        );
        expect(accepted).toEqual([true, true]);
        expect(await readSyncs()).toEqual([
          { status: "succeeded", attempts: 1 },
          { status: "succeeded", attempts: 1 },
        ]);
        await expectSynced();
      });

      // The messages of the queue come after that, and find nothing left to do.
      const rows = await readStringRows(project.projectId, BRANCH);
      await waitForIdleWorker(BRANCH_WORKER);
      expect(await readStringRows(project.projectId, BRANCH)).toEqual(rows);
      expect(await readSyncs()).toHaveLength(2);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey branch.create.large.agent
  it(
    "answers an agent with the new branch and its counts once it is made",
    async () => {
      await uploadSource(page, project, "main", AFTER);
      const agent = await signInAgent(page, identity);

      const { answer } = await withWorkerPaused(BRANCH_WORKER, async () => {
        const created = callMcpTool(agent, "create_branch", {
          project: project.projectId,
          name: BRANCH,
        });
        await waitForWaitingMessages(BRANCH_WORKER, 1);
        expect(await readBranchStatus(project.projectId, BRANCH)).toBeNull();
        return { answer: created };
      });

      expect(await answer).toMatchObject({
        isError: false,
        body: { branch: { name: BRANCH, status: "active", fileCount: 1, keyCount: 3 } },
      });
      expect(await readStrings(project.projectId, BRANCH)).toEqual(AFTER);
      expect(await readBranchOperations(project.projectId, "branch.create")).toEqual([
        { status: "succeeded", attempts: 1 },
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey branch.sync.large.agent
  it(
    "answers an agent with the time of the sync once it has ended",
    async () => {
      await makeBranchBehindMain();
      const agent = await signInAgent(page, identity);

      const { answer } = await withWorkerPaused(BRANCH_WORKER, async () => {
        const synced = callMcpTool(agent, "sync_branch", {
          project: project.projectId,
          branch: BRANCH,
        });
        await waitForWaitingMessages(BRANCH_WORKER, 1);
        await expectNotSynced();
        return { answer: synced };
      });

      expect(await answer).toMatchObject({
        isError: false,
        body: {
          branch: {
            name: BRANCH,
            fileCount: 1,
            keyCount: 3,
            lastSyncedAt: expect.any(String) as string,
          },
        },
      });
      expect(await readSyncs()).toEqual([{ status: "succeeded", attempts: 1 }]);
      await expectSynced();
    },
    TEST_TIMEOUT_MS,
  );

  // @journey branch.merge.large.agent.slow
  it(
    "tells an agent that long work goes on, and lists its result later",
    async () => {
      const added = "autumn";
      const merged = "hotfix";
      const withGift: Strings = { ...AFTER, gift: untranslated("Wrap it as a gift") };
      await makeBranchBehindMain();
      await createBranch(page, project, merged);
      await uploadSource(page, project, merged, withGift);
      const agent = await signInAgent(page, identity);
      const target = { project: project.projectId };

      await withWorkerPaused(BRANCH_WORKER, async () => {
        // All at once, so the test waits the tools' four minutes only once.
        const calls: Array<Promise<McpToolAnswer>> = [];
        for (const [tool, args] of [
          ["create_branch", { ...target, name: added }],
          ["sync_branch", { ...target, branch: BRANCH }],
          ["merge_branch", { ...target, branch: merged, strategy: "use_base" }],
        ] as const) {
          calls.push(callMcpTool(agent, tool, args, { timeout: AGENT_WAIT_MS }));
          await waitForWaitingMessages(BRANCH_WORKER, calls.length);
        }
        expect(await Promise.all(calls)).toMatchObject([
          { isError: true, body: { error: "branch_create_running" } },
          { isError: true, body: { error: "branch_sync_running" } },
          { isError: true, body: { error: "branch_merge_running" } },
        ]);
        expect(await readBranchStatus(project.projectId, added)).toBeNull();
        await expectNotSynced();
        expect(await readBranchStatus(project.projectId, merged)).toBe("active");
      });

      await vi.waitFor(async () => {
        const { branches } = await mcpToolJson<{
          branches: Array<{ name: string; status: string; lastSyncedAt: string | null }>;
        }>(agent, "branches", target);
        const find = (name: string) => branches.find((branch) => branch.name === name);
        expect(find(added)).toMatchObject({ status: "active" });
        expect(find(BRANCH)?.lastSyncedAt).toBeTruthy();
        expect(find(merged)).toMatchObject({ status: "merged" });
      }, BACKGROUND_WORK);
      expect(await readStrings(project.projectId, "main")).toEqual(withGift);
      // The merge may have reached main before or after these two read it.
      expect(await readStrings(project.projectId, added)).toMatchObject(AFTER);
      expect(await readStrings(project.projectId, BRANCH)).toMatchObject(AFTER);
      for (const type of ["branch.sync", "branch.merge"] as const) {
        expect(await readBranchOperations(project.projectId, type)).toEqual([
          { status: "succeeded", attempts: 1 },
        ]);
      }
    },
    LONG_WAIT_TEST_TIMEOUT_MS,
  );

  // @journey branch.roles.background
  it(
    "refuses the agent of a translator, and saves no work to do later",
    async () => {
      await makeBranchBehindMain();
      const operations = await countOperations();
      const { agent } = await addAgentTeammate(
        page,
        identity,
        project.organizationId,
        "translator",
      );

      const target = { project: project.projectId, branch: BRANCH };
      await expectRefusals(agent, "translator", [
        ["create_branch", { project: project.projectId, name: "hotfix" }, "forbidden"],
        ["sync_branch", target, "forbidden"],
        ["merge_branch", { ...target, strategy: "use_base" }, "forbidden"],
      ]);
      expect(await countOperations()).toBe(operations);
      await expectNotSynced();
    },
    TEST_TIMEOUT_MS,
  );
});
