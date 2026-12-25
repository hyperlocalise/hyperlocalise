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
 * What starts a published visual workflow, and which steps it then takes. The steps here change
 * nothing outside the app, so a run finishes in the request that starts it. Runs that wait, and
 * job changes, are in visual-workflow-events.e2e.ts.
 */
import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vite-plus/test";

import { visualWorkflowEditorMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/visual-workflow-editor/visual-workflow-editor.messages";
import { editingWorkflowsMessages as messages } from "@/packages/workflows/editing-workflows/editing-workflows.messages";
import { db, schema } from "@/lib/database/client";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import { SAVED } from "../helpers/content-editor-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { createApiKey, uploadSourceFile, waitForStrings } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";
import {
  openWorkflowEditor,
  patchWorkflow,
  readStepRuns,
  readStepStatuses,
  readWebhookUrl,
  readWorkflow,
  readWorkflowRuns,
  recordStep,
  seedPublishedWorkflow,
  seedWorkflow,
  sendWebhook,
  statusSwitch,
  stepCard,
  waitForWorkflowRuns,
  workflowDefinition,
} from "../helpers/visual-workflow-fixture";

const TEST_TIMEOUT_MS = 300_000;
const TOKEN_HEADER = "x-hyperlocalise-webhook-token";
/** The most a webhook body may hold: MAX_WEBHOOK_BODY_BYTES in the webhook's route. */
const MAX_BODY_BYTES = 256 * 1024;

async function provisionProject(targetLocales = ["fr-FR"]) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const owner = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(owner, "Workflow E2E", { targetLocales });
  return { page, owner, project };
}

describe("what starts a visual workflow", () => {
  useE2eBrowser();

  // @journey flow.webhook
  it(
    "starts once per webhook delivery, on the version that is published",
    async () => {
      const { page, project } = await provisionProject();
      const definition = (note: string) =>
        workflowDefinition(
          "Webhook E2E",
          [
            { id: "trigger", type: "trigger.webhook" },
            recordStep("record", { title: "{{ trigger.body.release.title }}", note }),
          ],
          [["trigger", "record"]],
        );
      const id = await seedWorkflow(project, definition("first version"));

      // The trigger's settings give the address, with its token.
      await openWorkflowEditor(page, project.organizationSlug, id);
      await stepCard(page, "trigger").click();
      const address = page.getByRole("textbox", {
        name: uiText(visualWorkflowEditorMessages.webhookUrl),
      });
      const url = await vi.waitFor(async () => {
        const value = await address.inputValue();
        expect(value).toContain(`/api/webhooks/visual-workflows/${id}?token=`);
        return new URL(value);
      }, SAVED);
      const release = JSON.stringify({ release: { title: "Spring release" } });

      // The address of a draft starts nothing. The switch publishes it.
      expect(await sendWebhook(url, release)).toMatchObject({ status: 404 });
      await statusSwitch(page, "draft").click();
      await statusSwitch(page, "active").waitFor({ state: "visible", timeout: 30_000 });
      expect(await readWorkflow(id)).toMatchObject({ status: "active", publishedVersion: 1 });

      // Without its token, or with a body over the limit, nothing starts.
      const bare = new URL(url.pathname, url);
      expect(await sendWebhook(bare, release)).toMatchObject({
        status: 401,
        error: "missing_webhook_token",
      });
      expect(await sendWebhook(bare, release, { [TOKEN_HEADER]: "wrong" })).toMatchObject({
        status: 401,
        error: "invalid_webhook_token",
      });
      expect(
        await sendWebhook(url, JSON.stringify({ text: "x".repeat(MAX_BODY_BYTES) })),
      ).toMatchObject({ status: 413, error: "payload_too_large" });
      expect(await readWorkflowRuns(id)).toEqual([]);

      // The same delivery twice is one run, whose later step reads the body.
      const delivery = { "Idempotency-Key": `delivery-${randomUUID()}` };
      const started = await sendWebhook(url, release, delivery);
      expect(started).toMatchObject({ status: 202, duplicate: false });
      expect(await sendWebhook(url, release, delivery)).toMatchObject({
        status: 202,
        runId: started.runId,
        duplicate: true,
      });
      const run = await waitForWorkflowRuns(id, 1);
      expect(run).toMatchObject({
        id: started.runId,
        status: "succeeded",
        mode: "live",
        triggerSource: "webhook",
      });
      expect((await readStepRuns(run.id)).record).toMatchObject([
        { status: "succeeded", output: { title: "Spring release", note: "first version" } },
      ]);

      // A changed draft does not change what runs. The token may also come in the header.
      await patchWorkflow(page, project, id, { definition: definition("second version") });
      const token = { [TOKEN_HEADER]: url.searchParams.get("token")! };
      expect(await sendWebhook(bare, release, token)).toMatchObject({ status: 202 });
      const beforePublish = await waitForWorkflowRuns(id, 2);
      expect((await readStepRuns(beforePublish.id)).record).toMatchObject([
        { output: { note: "first version" } },
      ]);

      // Saving an active workflow in the editor publishes the draft.
      await openWorkflowEditor(page, project.organizationSlug, id);
      await page.getByRole("button", { name: uiText(messages.save), exact: true }).click();
      await vi.waitFor(async () => {
        const { publishedDefinition } = await readWorkflow(id);
        expect(JSON.stringify(publishedDefinition)).toContain("second version");
      }, SAVED);
      expect(await sendWebhook(url, release)).toMatchObject({ status: 202 });
      const afterPublish = await waitForWorkflowRuns(id, 3);
      expect((await readStepRuns(afterPublish.id)).record).toMatchObject([
        { output: { note: "second version" } },
      ]);

      // Turned off, the address starts nothing.
      await openWorkflowEditor(page, project.organizationSlug, id);
      await statusSwitch(page, "active").click();
      await statusSwitch(page, "paused").waitFor({ state: "visible", timeout: 30_000 });
      expect(await sendWebhook(url, release)).toMatchObject({
        status: 404,
        error: "visual_workflow_not_found",
      });
      expect(await readWorkflowRuns(id)).toHaveLength(3);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.upload
  it(
    "starts for the uploads its trigger allows, and not while it is off",
    async () => {
      const { page, owner, project } = await provisionProject();
      const { secret } = await createApiKey(page, owner);
      const onUpload = (name: string, config: Record<string, unknown>) =>
        seedPublishedWorkflow(
          page,
          project,
          workflowDefinition(
            name,
            [
              {
                id: "trigger",
                type: "trigger.source_upload",
                config: { projectId: project.projectId, ...config },
              },
              recordStep("record", { path: "{{ trigger.sourcePath }}" }),
            ],
            [["trigger", "record"]],
          ),
        );
      const every = await onUpload("Every upload", { uploads: "new_and_updated" });
      const onlyNew = await onUpload("New files only", { uploads: "new" });
      const onlyMatching = await onUpload("Only files matching", {
        uploads: "new_and_updated",
        pathSyntax: "glob",
        pathPatterns: ["app/**/*.json"],
      });
      const off = await onUpload("Turned off", { uploads: "new_and_updated" });
      await patchWorkflow(page, project, off, { status: "paused" });

      const upload = async (path: string, strings: Record<string, string>) => {
        await uploadSourceFile(secret, project.projectId, path, JSON.stringify(strings));
        await waitForStrings(secret, project.projectId, path, Object.keys(strings).length);
      };
      const paths = async (workflowId: string) => {
        const runs = await readWorkflowRuns(workflowId);
        return Promise.all(
          runs.map(async (run) => {
            expect(run).toMatchObject({ status: "succeeded", triggerSource: "source_upload" });
            return (await readStepRuns(run.id)).record?.[0]?.output.path;
          }),
        );
      };

      // One at a time, so the runs come in this order. Every workflow but the last starts for the
      // final upload, so by then the ones before it have had their chance.
      await upload("app/menu.json", { menu: "Menu" });
      await waitForWorkflowRuns(every, 1);
      await upload("site/menu.json", { menu: "Menu" });
      await waitForWorkflowRuns(every, 2);
      await upload("app/menu.json", { menu: "Menu", close: "Close" });
      await waitForWorkflowRuns(every, 3);
      await upload("app/pages/home.json", { home: "Home" });
      await waitForWorkflowRuns(every, 4);
      await waitForWorkflowRuns(onlyNew, 3);
      await waitForWorkflowRuns(onlyMatching, 3);

      expect(await paths(every)).toEqual([
        "app/menu.json",
        "site/menu.json",
        "app/menu.json",
        "app/pages/home.json",
      ]);
      expect(await paths(onlyNew)).toEqual([
        "app/menu.json",
        "site/menu.json",
        "app/pages/home.json",
      ]);
      expect(await paths(onlyMatching)).toEqual([
        "app/menu.json",
        "app/menu.json",
        "app/pages/home.json",
      ]);
      expect(await readWorkflowRuns(off)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.upload
  it(
    "makes one task for each target language of the uploaded file",
    async () => {
      const { page, owner, project } = await provisionProject(["fr-FR", "de-DE", "ja-JP"]);
      const { secret } = await createApiKey(page, owner);
      const id = await seedPublishedWorkflow(
        page,
        project,
        workflowDefinition(
          "A task per language",
          [
            {
              id: "trigger",
              type: "trigger.source_upload",
              config: { projectId: project.projectId },
            },
            {
              id: "loop",
              type: "logic.for_each",
              config: { collection: "{{ trigger.targetLocales }}" },
              bodyNodeIds: ["task"],
            },
            {
              id: "task",
              type: "action.create_task",
              config: {
                projectId: "{{ trigger.projectId }}",
                sourceFileId: "{{ trigger.sourceFileId }}",
                targetLocales: "{{ nodes.loop.item }}",
                step: "translate",
              },
            },
          ],
          [
            ["trigger", "loop"],
            ["loop", "task", "each"],
          ],
        ),
      );
      const path = `locales/tasks-${randomUUID().slice(0, 8)}.json`;
      await uploadSourceFile(secret, project.projectId, path, JSON.stringify({ pay: "Pay now" }));

      const run = await waitForWorkflowRuns(id, 1);
      expect(run).toMatchObject({ status: "succeeded", error: null });
      const steps = await readStepRuns(run.id);
      expect(steps.task?.map(({ status }) => status)).toEqual([
        "succeeded",
        "succeeded",
        "succeeded",
      ]);
      const tasks = await db
        .select({ id: schema.jobs.id, inputPayload: schema.jobs.inputPayload })
        .from(schema.jobs)
        .where(eq(schema.jobs.projectId, project.projectId));
      const byLocale = tasks
        .map(({ inputPayload }) => inputPayload as Record<string, unknown>)
        .sort((a, b) => String(a.targetLocales).localeCompare(String(b.targetLocales)));
      expect(byLocale).toMatchObject(
        ["de-DE", "fr-FR", "ja-JP"].map((locale) => ({
          sourceFileId: run.input.sourceFileId,
          targetLocales: [locale],
        })),
      );
      expect(steps.task?.map(({ output }) => output.jobId).sort()).toEqual(
        tasks.map((task) => task.id).sort(),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.error
  it(
    "follows a failing step's error branch, and fails without one",
    async () => {
      const { page, project } = await provisionProject();
      const translate = (onError: "branch" | "stop") => ({
        id: "translate",
        type: "action.machine_translate" as const,
        config: {
          projectId: project.projectId,
          sourceFileId: "{{ trigger.body.fileId }}",
          targetLocales: "fr-FR",
          onError,
        },
      });
      const branching = await seedPublishedWorkflow(
        page,
        project,
        workflowDefinition(
          "Error branch",
          [
            { id: "trigger", type: "trigger.webhook" },
            translate("branch"),
            recordStep("translated", { outcome: "translated" }),
            recordStep("handled", { outcome: "handled" }),
          ],
          [
            ["trigger", "translate"],
            ["translate", "translated"],
            ["translate", "handled", "error"],
          ],
        ),
      );
      const stopping = await seedPublishedWorkflow(
        page,
        project,
        workflowDefinition(
          "No error branch",
          [
            { id: "trigger", type: "trigger.webhook" },
            translate("stop"),
            recordStep("translated", { outcome: "translated" }),
          ],
          [
            ["trigger", "translate"],
            ["translate", "translated"],
          ],
        ),
      );
      const body = JSON.stringify({ fileId: `file_missing_${randomUUID()}` });
      for (const workflowId of [branching, stopping]) {
        const url = await readWebhookUrl(page, project, workflowId);
        expect(await sendWebhook(url, body)).toMatchObject({ status: 202 });
      }

      const handled = await waitForWorkflowRuns(branching, 1);
      expect(handled.status).toBe("succeeded");
      expect(await readStepStatuses(handled.id)).toEqual({
        trigger: "succeeded",
        translate: "handled_error",
        translated: "skipped",
        handled: "succeeded",
      });
      const steps = await readStepRuns(handled.id);
      expect(steps.translate?.at(-1)?.error).toMatchObject({ code: "source_file_not_found" });
      expect(steps.handled).toMatchObject([{ output: { outcome: "handled" } }]);

      const failed = await waitForWorkflowRuns(stopping, 1);
      expect(failed).toMatchObject({
        status: "failed",
        error: { code: "source_file_not_found", failedNodeId: "translate" },
      });
      expect(await readStepStatuses(failed.id)).toEqual({
        trigger: "succeeded",
        translate: "failed",
        translated: "blocked",
      });

      // Neither made a job.
      expect(
        await db.select().from(schema.jobs).where(eq(schema.jobs.projectId, project.projectId)),
      ).toEqual([]);

      // The history shows the branch taken, with the statuses as the app stores them.
      await openWorkflowEditor(page, project.organizationSlug, branching);
      await page.getByRole("tab", { name: uiText(messages.executionsTab) }).click();
      await page.getByRole("button").filter({ hasText: "webhook" }).first().click();
      for (const [step, status] of [
        ["translate", "handled_error"],
        ["handled", "succeeded"],
      ] as const) {
        await page
          .getByRole("table")
          .getByRole("row")
          .filter({ hasText: step })
          .filter({ hasText: status })
          .first()
          .waitFor({ state: "visible", timeout: 30_000 });
      }
    },
    TEST_TIMEOUT_MS,
  );
});
