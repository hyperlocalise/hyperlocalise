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
 * How a medical device maker has its texts released: a linguist translates, a second linguist
 * reviews, an in-country expert reviews again, and the quality manager signs off in the workflow's
 * Human approval step. No one may do two of the reviews. In the serial group: the scheduled jobs that
 * open tasks and go on with waiting runs work for every workspace.
 */
import { and, asc, eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { humanApprovalPanelMessages as approvalMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/inbox/_components/human-approval-panel.messages";
import { inboxBellMessages } from "@/components/app-shell/inbox-bell/inbox-bell.messages";
import { db, schema } from "@/lib/database/client";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import { DEFAULT_QA_SCORING_POLICY } from "@/packages/qa/setting-checks/qa-scoring";

import { e2eUrl } from "../constants";
import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import {
  editorRow,
  openRow,
  openTaskContentEditor,
  readApprovals,
  readRevisions,
} from "../helpers/content-editor-fixture";
import { runCron } from "../helpers/cron";
import { openPanel } from "../helpers/editor-actions";
import { openInbox, showInboxView } from "../helpers/inbox-fixture";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { addTeammate, switchTo, type Teammate } from "../helpers/job-template-fixture";
import { readStatuses } from "../helpers/job-page-fixture";
import { createTeam } from "../helpers/library-fixture";
import {
  announceChanges,
  joinTeam,
  requestAs,
  trySaveTranslationAs,
} from "../helpers/person-task-fixture";
import {
  BACKGROUND_WORK,
  createApiKey,
  publicApiRequest,
  uploadSourceFile,
  waitForStrings,
} from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";
import {
  readStepRuns,
  readStepStatuses,
  readWebhookUrl,
  readWorkflowRuns,
  recordStep,
  seedPublishedWorkflow,
  sendWebhook,
  waitForWorkflowRuns,
  workflowDefinition,
  type WorkflowEdge,
  type WorkflowNode,
} from "../helpers/visual-workflow-fixture";

const TEST_TIMEOUT_MS = 600_000;
const UI_TIMEOUT_MS = 30_000;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
/** The scheduled job that goes on with waiting runs. */
const RESUME_CRON = "github-repository-automation-dispatch";
const FRENCH = "fr-FR";
const PATH = "labels/pump.json";
const SOURCE = { dose: "Take one dose a day", scanner: "Keep away from MRI scanners" };
const DONE = { status: 200 };
const WORKFLOW_NAME = "Release labels";
const PROMPT = "Release the French pump labels?";

type Decision = "approved" | "rejected" | "changes_requested";

/** A signed-in admin with a Medical project, and what adds people to it. */
async function setUp() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const owner = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(owner, "Infusion pump E2E", {
    targetLocales: [FRENCH],
  });
  await db
    .update(schema.projects)
    .set({ qaScoringPolicy: { ...DEFAULT_QA_SCORING_POLICY, domain: "medical" } })
    .where(eq(schema.projects.id, project.projectId));
  const add = (firstName: string, role: OrganizationMembershipRole) =>
    addTeammate(owner, project.organizationId, role, { firstName, lastName: "Medtest" });
  return { page, owner, project, add };
}

/** The Human approval step, with the step it goes on to after each decision. */
function approvalSteps(
  reviewer: { type: "user" | "team"; id: string },
  time: { deadline: string } | { dueInHours: number },
) {
  const nodes: WorkflowNode[] = [
    {
      id: "signoff",
      type: "flow.human_approval",
      config: {
        reviewerType: reviewer.type,
        reviewerId: reviewer.id,
        prompt: PROMPT,
        artifactReference: PATH,
        ...time,
      },
    },
    recordStep("release", { outcome: "released" }),
    recordStep("stop", { outcome: "stopped" }),
    recordStep("fix", { outcome: "sent back" }),
    recordStep("late", { outcome: "nobody decided" }),
  ];
  const edges: WorkflowEdge[] = [
    ["signoff", "release", "approved"],
    ["signoff", "stop", "rejected"],
    ["signoff", "fix", "changes_requested"],
    ["signoff", "late", "timed_out"],
  ];
  return { nodes, edges };
}

/** Publishes a workflow that a webhook starts, starts it, and returns its id. */
async function start(
  page: Page,
  project: NativeProjectFixture,
  nodes: readonly WorkflowNode[],
  edges: readonly WorkflowEdge[],
) {
  const id = await seedPublishedWorkflow(
    page,
    project,
    workflowDefinition(
      WORKFLOW_NAME,
      [{ id: "trigger", type: "trigger.webhook" }, ...nodes],
      edges,
    ),
  );
  const url = await readWebhookUrl(page, project, id);
  const restart = async () => {
    expect(await sendWebhook(url, "{}")).toMatchObject({ status: 202 });
  };
  await restart();
  return { id, restart };
}

/** Waits until the workflow's `count`th run asks for its approval, and returns the request. */
async function waitForApproval(workflowId: string, count = 1) {
  return vi.waitFor(async () => {
    const runs = await readWorkflowRuns(workflowId);
    expect(runs).toHaveLength(count);
    const requests = await db
      .select()
      .from(schema.visualWorkflowApprovalRequests)
      .where(eq(schema.visualWorkflowApprovalRequests.runId, runs.at(-1)!.id));
    expect(requests).toHaveLength(1);
    return requests[0]!;
  }, BACKGROUND_WORK);
}

async function readApproval(requestId: string) {
  const [request] = await db
    .select()
    .from(schema.visualWorkflowApprovalRequests)
    .where(eq(schema.visualWorkflowApprovalRequests.id, requestId));
  return request!;
}

/** Sends a decision as the person signed in on this page, past what the Inbox shows them. */
async function decide(
  page: Page,
  { organizationSlug }: NativeProjectFixture,
  requestId: string,
  decision: Decision,
) {
  const response = await page.request.post(
    e2eUrl(`/api/orgs/${organizationSlug}/workflow-approvals/${requestId}/decision`),
    { data: { decision } },
  );
  const { error } = (await response.json()) as { error?: string };
  return { status: response.status(), error };
}

/** What told people about an approval request: one notification for each who may decide it. */
async function readApprovalNotices(requestId: string) {
  return db
    .select({
      id: schema.issueNotifications.id,
      recipientUserId: schema.issueNotifications.recipientUserId,
    })
    .from(schema.issueNotifications)
    .where(eq(schema.issueNotifications.approvalRequestId, requestId));
}

/** The row of an approval request in this person's Inbox. */
async function approvalRow(page: Page, person: Teammate, requestId: string) {
  const notices = await readApprovalNotices(requestId);
  const notice = notices.find(({ recipientUserId }) => recipientUserId === person.userId);
  expect(notice).toBeDefined();
  return page.locator(`[data-inbox-row="notification:${notice!.id}"]`);
}

/** Opens the request from this person's Inbox, where it waits for them, and presses a button. */
async function decideInInbox(
  page: Page,
  { organizationSlug }: NativeProjectFixture,
  person: Teammate,
  requestId: string,
  button: Parameters<typeof uiText>[0],
) {
  await openInbox(page, organizationSlug);
  await showInboxView(page, "needsYou");
  await (await approvalRow(page, person, requestId)).click();
  await page.getByText(PROMPT, { exact: true }).waitFor({ state: "visible", timeout: 60_000 });
  await page.getByRole("button", { name: uiText(button), exact: true }).click();
}

const claim = async (person: Teammate, taskId: string) => {
  const { status, body } = await requestAs(person, "POST", `/jobs/${taskId}/claim`);
  return { status, error: body.error };
};

const finish = async (person: Teammate, taskId: string) => {
  const { status, body } = await requestAs(person, "POST", `/jobs/${taskId}/mark-done`);
  return { status, error: body.error };
};

const save = (
  person: Teammate,
  project: NativeProjectFixture,
  key: keyof typeof SOURCE,
  text: string,
  approve = false,
) => trySaveTranslationAs(person, project, { key, targetLocale: FRENCH, text, approve });

describe("medical device texts with two reviews and a sign-off", () => {
  useE2eBrowser();

  // @journey project.domain > edit.done > review.done > flow.approval
  it(
    "needs a translator, two other reviewers and the quality manager before the text is released",
    async () => {
      const { page, owner, project, add } = await setUp();
      const tess = await add("Tess", "reviewer");
      const remy = await add("Remy", "reviewer");
      const ines = await add("Ines", "reviewer");
      const quinn = await add("Quinn", "localization_manager");
      const deskId = await createTeam(project.organizationId, "French medical desk");
      await joinTeam(deskId, [tess, remy, ines]);
      const { secret } = await createApiKey(page, owner);
      const { id: sourceFileId } = await uploadSourceFile(
        secret,
        project.projectId,
        PATH,
        JSON.stringify(SOURCE),
      );
      await waitForStrings(secret, project.projectId, PATH, 2);

      const review = (id: string, title: string, afterJobId: string): WorkflowNode => ({
        id,
        type: "action.create_task",
        config: {
          projectId: project.projectId,
          sourceFileId,
          targetLocales: FRENCH,
          step: "proofread",
          title,
          afterJobId,
          assignmentMode: "claim",
          assignTo: [{ id: "desk", kind: "team", value: deskId }],
          differentReviewer: "all_earlier",
        },
      });
      const signoff = approvalSteps(
        { type: "user", id: quinn.identity.workosUserId },
        { dueInHours: 24 },
      );
      const { id: workflowId } = await start(
        page,
        project,
        [
          {
            id: "translate",
            type: "action.create_task",
            config: {
              projectId: project.projectId,
              sourceFileId,
              targetLocales: FRENCH,
              step: "translate",
              title: "Translate the labels",
              assigneeWorkosUserId: tess.identity.workosUserId,
            },
          },
          review("first", "First review", "{{ nodes.translate.jobId }}"),
          review("second", "In-country review", "{{ nodes.first.jobId }}"),
          {
            id: "progress",
            type: "action.check_progress",
            config: {
              projectId: project.projectId,
              sourceFileId,
              jobId: "{{ nodes.second.jobId }}",
            },
          },
          {
            id: "wait",
            type: "flow.wait",
            config: {
              mode: "condition",
              condition: "{{ nodes.progress.jobFinished }}",
              timeoutMs: DAY_MS,
              pollingIntervalMs: 1_000,
            },
          },
          ...signoff.nodes,
        ],
        [
          ["trigger", "translate"],
          ["translate", "first"],
          ["first", "second"],
          ["second", "progress"],
          ["progress", "wait"],
          ["wait", "signoff", "completed"],
          ...signoff.edges,
        ],
      );
      const [run] = await readWorkflowRuns(workflowId);
      const [translateId, firstId, secondId] = await vi.waitFor(async () => {
        const steps = await readStepRuns(run!.id);
        return ["translate", "first", "second"].map((step) => {
          const jobId = steps[step]?.at(-1)?.output.jobId;
          expect(jobId).toBeTruthy();
          return String(jobId);
        }) as [string, string, string];
      }, BACKGROUND_WORK);
      const tasks = [translateId, firstId, secondId].map((id) => ({ id, title: "" }));
      const statuses = () => readStatuses(tasks.map(({ id }) => id));
      expect(await statuses()).toEqual(["waiting_for_review", "queued", "queued"]);
      /** What a download gives of the French file, with every translation or only approved ones. */
      const download = async (approvedOnly: boolean) => {
        const query = new URLSearchParams({
          sourcePath: PATH,
          locale: FRENCH,
          approvedOnly: String(approvedOnly),
        });
        const response = await publicApiRequest(
          secret,
          `/v1/projects/${project.projectId}/translations/download?${query}`,
        );
        const text = await response.text();
        expect(response.status, text).toBe(200);
        return JSON.parse(text) as Record<string, string>;
      };

      // Tess translates. She may review too, but not her own work.
      const translated = { dose: "Prenez une dose", scanner: "Tenir loin des scanners IRM" };
      expect(await save(tess, project, "dose", translated.dose)).toMatchObject(DONE);
      expect(await save(tess, project, "scanner", translated.scanner)).toMatchObject(DONE);
      expect(await finish(tess, translateId)).toMatchObject(DONE);
      await announceChanges(tasks);
      expect(await statuses()).toEqual(["succeeded", "waiting_for_review", "queued"]);
      expect(await claim(tess, firstId)).toMatchObject({ status: 403 });

      // Remy takes the second review ahead of time. It has not opened, and with it Remy may not do
      // the first one.
      expect(await claim(remy, secondId)).toMatchObject(DONE);
      expect(await finish(remy, secondId)).toMatchObject({ status: 409 });
      expect(await claim(remy, firstId)).toMatchObject({ status: 403 });
      const released = await requestAs(remy, "POST", `/jobs/${secondId}/release`);
      expect(released.status, JSON.stringify(released.body)).toBe(200);

      // Remy corrects a dose that would have been wrong, and may not do the second review as well.
      const dose = "Prenez une dose par jour";
      expect(await claim(remy, firstId)).toMatchObject(DONE);
      expect(await save(remy, project, "dose", dose)).toMatchObject(DONE);
      expect(await finish(remy, firstId)).toMatchObject(DONE);
      await announceChanges(tasks);
      expect(await statuses()).toEqual(["succeeded", "succeeded", "waiting_for_review"]);
      expect(await claim(tess, secondId)).toMatchObject({ status: 403 });
      expect(await claim(remy, secondId)).toMatchObject({ status: 403 });

      // A download has the text before anyone approved it, unless it asks for approved text only. The
      // domain does not change that.
      expect(await download(false)).toEqual({ dose, scanner: translated.scanner });
      expect(await download(true)).toEqual(SOURCE);
      // The run is still waiting, and has asked nobody to sign off.
      await runCron(RESUME_CRON);
      expect(await readWorkflowRuns(workflowId)).toMatchObject([{ status: "running" }]);
      expect((await readStepStatuses(run!.id)).signoff).toBeUndefined();

      expect(await claim(ines, secondId)).toMatchObject(DONE);
      expect(await save(ines, project, "dose", dose, true)).toMatchObject(DONE);
      expect(await save(ines, project, "scanner", translated.scanner, true)).toMatchObject(DONE);
      expect(await finish(ines, secondId)).toMatchObject(DONE);
      expect(await readApprovals(project.projectId)).toMatchObject({
        dose: { text: dose, status: "approved", reviewedByUserId: ines.userId },
        scanner: { status: "approved", reviewedByUserId: ines.userId },
      });

      const request = await vi.waitFor(async () => {
        await runCron(RESUME_CRON);
        return waitForApproval(workflowId);
      }, BACKGROUND_WORK);
      expect(request).toMatchObject({ status: "pending", decidedByUserId: null });
      expect((await readStepStatuses(run!.id)).release).toBeUndefined();

      // Neither the last reviewer nor the workspace's admin can sign off in the quality manager's place.
      expect(await decide(page, project, request.id, "approved")).toEqual({
        status: 403,
        error: "approval_reviewer_forbidden",
      });
      await switchTo(page, ines);
      expect(await decide(page, project, request.id, "approved")).toEqual({
        status: 403,
        error: "approval_reviewer_forbidden",
      });
      // Only the quality manager was told.
      expect(await readApprovalNotices(request.id)).toMatchObject([
        { recipientUserId: quinn.userId },
      ]);
      await openInbox(page, project.organizationSlug);
      const rows = page.locator("[data-inbox-row]");
      expect(await rows.filter({ hasText: WORKFLOW_NAME }).count()).toBe(0);
      expect(await readApproval(request.id)).toMatchObject({ status: "pending" });

      await switchTo(page, quinn);
      await decideInInbox(page, project, quinn, request.id, approvalMessages.approve);
      expect(await waitForWorkflowRuns(workflowId, 1)).toMatchObject({ status: "succeeded" });
      const decided = await readApproval(request.id);
      expect(decided).toMatchObject({ status: "approved", decidedByUserId: quinn.userId });
      const steps = await readStepRuns(run!.id);
      expect(steps.signoff!.at(-1)).toMatchObject({
        status: "succeeded",
        output: {
          decision: "approved",
          reviewerId: quinn.identity.workosUserId,
          decidedAt: decided.decidedAt!.toISOString(),
        },
      });
      expect(await readStepStatuses(run!.id)).toMatchObject({
        release: "succeeded",
        stop: "skipped",
        fix: "skipped",
        late: "skipped",
      });
      expect(await download(true)).toEqual({ dose, scanner: translated.scanner });

      // Someone edits the text after the sign-off. The string is not approved any more, so an
      // approved-only download goes back to the source text.
      const edited = "Prenez deux doses par jour";
      expect(await save(quinn, project, "dose", edited)).toMatchObject(DONE);
      expect((await readApprovals(project.projectId)).dose).toMatchObject({
        text: edited,
        status: expect.not.stringMatching("approved"),
        reviewedByUserId: null,
      });
      expect(await download(true)).toEqual({ dose: SOURCE.dose, scanner: translated.scanner });

      // The string's history names each person, in order.
      const [{ id: doseId }] = (await db
        .select({ id: schema.projectTranslationKeys.id })
        .from(schema.projectTranslationKeys)
        .where(
          and(
            eq(schema.projectTranslationKeys.projectId, project.projectId),
            eq(schema.projectTranslationKeys.key, "dose"),
          ),
        )
        .orderBy(asc(schema.projectTranslationKeys.position))) as [{ id: string }];
      expect(await readRevisions(doseId)).toMatchObject([
        { actorUserId: tess.userId, text: translated.dose },
        { actorUserId: remy.userId, text: dose },
        { actorUserId: ines.userId, text: dose, status: "approved" },
        { actorUserId: quinn.userId, text: edited },
      ]);
      await openTaskContentEditor(page, project, secondId);
      await openRow(editorRow(page, SOURCE.dose));
      await openPanel(page, "activity");
      for (const { displayName } of [tess, remy, ines, quinn]) {
        await page
          .locator("li[data-activity-kind]")
          .filter({ hasText: displayName })
          .first()
          .waitFor({ state: "visible", timeout: 30_000 });
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.approval
  it(
    "takes another path for a rejection, asked-for changes and a missed deadline",
    async () => {
      const { page, project, add } = await setUp();
      const quinn = await add("Quinn", "localization_manager");
      const mara = await add("Mara", "reviewer");
      const outsider = await add("Olga", "reviewer");
      const teamId = await createTeam(project.organizationId, "Regulatory affairs");
      await joinTeam(teamId, [quinn, mara]);
      const ask = async (time: Parameters<typeof approvalSteps>[1]) => {
        const { nodes, edges } = approvalSteps({ type: "team", id: teamId }, time);
        return start(page, project, nodes, [["trigger", "signoff"], ...edges]);
      };
      const expectTaken = async (workflowId: string, count: number, taken: string) => {
        const run = await waitForWorkflowRuns(workflowId, count);
        expect(run).toMatchObject({ status: "succeeded", error: null });
        const statuses = await readStepStatuses(run.id);
        for (const step of ["release", "stop", "fix", "late"]) {
          expect(statuses[step], step).toBe(step === taken ? "succeeded" : "skipped");
        }
      };
      const expectTwoDays = (request: Awaited<ReturnType<typeof waitForApproval>>) => {
        const hours = (request.expiresAt.getTime() - request.createdAt.getTime()) / HOUR_MS;
        expect(hours).toBeCloseTo(48, 1);
      };
      const late = await ask({ deadline: new Date(Date.now() - 60_000).toISOString() });
      await expectTaken(late.id, 1, "late");
      expect(await waitForApproval(late.id)).toMatchObject({
        status: "timed_out",
        decidedByUserId: null,
      });

      const { id: workflowId, restart } = await ask({ dueInHours: 48 });
      const first = await waitForApproval(workflowId);
      expectTwoDays(first);
      await switchTo(page, outsider);
      expect(await decide(page, project, first.id, "rejected")).toEqual({
        status: 403,
        error: "approval_reviewer_forbidden",
      });
      // Anyone in the team can decide, and the first decision stands.
      await switchTo(page, mara);
      await decideInInbox(page, project, mara, first.id, approvalMessages.requestChanges);
      await expectTaken(workflowId, 1, "fix");
      expect(await decide(page, project, first.id, "approved")).toEqual({
        status: 409,
        error: "approval_already_decided",
      });
      expect(await readApproval(first.id)).toMatchObject({
        status: "changes_requested",
        decidedByUserId: mara.userId,
      });

      await restart();
      const second = await waitForApproval(workflowId, 2);
      // The second run has its own two days, not what the first one left.
      expectTwoDays(second);
      expect(second.expiresAt.getTime()).toBeGreaterThan(first.expiresAt.getTime());
      await switchTo(page, quinn);
      await decideInInbox(page, project, quinn, second.id, approvalMessages.reject);
      await expectTaken(workflowId, 2, "stop");
      expect(await readApproval(second.id)).toMatchObject({
        status: "rejected",
        decidedByUserId: quinn.userId,
      });
      // Nothing is left to decide. The request stays among the other updates, with its outcome.
      await openInbox(page, project.organizationSlug);
      await showInboxView(page, "needsYou");
      await page
        .getByText(uiText(inboxBellMessages.nothingNeedsYou), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await showInboxView(page, "other");
      const decidedRow = await approvalRow(page, quinn, second.id);
      await decidedRow
        .getByText(uiText(inboxBellMessages.rejected), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
    },
    TEST_TIMEOUT_MS,
  );
});
