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
 * How a visual workflow's run goes from step to step: branches that part and join, steps that are tried
 * again or fail, workflows that call each other, and values passed on between steps. Each run is
 * started by a webhook, so the test chooses what the steps read.
 */
import { describe, expect, it } from "vite-plus/test";

import { visualWorkflowEditorMessages as messages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/visual-workflow-editor/visual-workflow-editor.messages";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { uiText } from "../helpers/ui-text";
import {
  outputOf,
  openWorkflowEditor,
  patchWorkflow,
  readStepRuns,
  readStepStatuses,
  readWebhookUrl,
  readWorkflow,
  readWorkflowRuns,
  recordStep,
  requestPublish,
  seedPublishedWorkflow,
  seedWorkflow,
  sendWebhook,
  waitForWorkflowRuns,
  workflowDefinition,
  type WorkflowEdge,
  type WorkflowNode,
} from "../helpers/visual-workflow-fixture";
import { openWebhookInbox, readWebhooks } from "../helpers/webhook-fixture";

const TEST_TIMEOUT_MS = 300_000;
const WEBHOOK: WorkflowNode = { id: "trigger", type: "trigger.webhook" };

async function provisionWorkspace() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const owner = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(owner, "Workflow steps E2E");

  /** Publishes a workflow that a webhook starts, and returns what runs it with a body. */
  const publish = async (name: string, nodes: WorkflowNode[], edges: WorkflowEdge[]) => {
    const id = await seedPublishedWorkflow(
      page,
      project,
      workflowDefinition(name, [WEBHOOK, ...nodes], edges),
    );
    const url = await readWebhookUrl(page, project, id);
    let runs = 0;
    const run = async (body: Record<string, unknown> = {}) => {
      expect(await sendWebhook(url, JSON.stringify(body))).toMatchObject({ status: 202 });
      runs += 1;
      const { id: runId, status, error } = await waitForWorkflowRuns(id, runs);
      return { runId, status, error, steps: await readStepRuns(runId) };
    };
    return { id, run };
  };
  return { page, project, publish };
}

describe("the steps of a visual workflow", () => {
  useE2eBrowser();

  // @journey flow.path
  it(
    "follows the matching case of a switch, or the default, and joins the branches again",
    async () => {
      const { publish } = await provisionWorkspace();
      const { run } = await publish(
        "Route by content type",
        [
          {
            id: "route",
            type: "logic.switch",
            config: {
              expression: "{{ trigger.body.contentType }}",
              cases: [
                { id: "legal", value: "legal" },
                { id: "marketing", value: "marketing" },
              ],
            },
          },
          recordStep("lawyer", { reviewer: "Legal reviewer" }),
          recordStep("copywriter", { reviewer: "Copywriter" }),
          recordStep("anyone", { reviewer: "Any linguist" }),
          {
            id: "join",
            type: "logic.merge",
            config: {
              mode: "any",
              inputs: [
                { id: "legal", name: "Legal" },
                { id: "marketing", name: "Marketing" },
                { id: "other", name: "Other" },
              ],
            },
          },
          recordStep("after", { taken: "{{ nodes.join.selectedInputId }}" }),
        ],
        [
          ["trigger", "route"],
          ["route", "lawyer", "legal"],
          ["route", "copywriter", "marketing"],
          ["route", "anyone", "default"],
          ["lawyer", "join", "success", "legal"],
          ["copywriter", "join", "success", "marketing"],
          ["anyone", "join", "success", "other"],
          ["join", "after", "completed"],
        ],
      );

      const branches = { legal: "lawyer", marketing: "copywriter", other: "anyone" };
      for (const [contentType, taken] of [
        ["legal", "legal"],
        ["marketing", "marketing"],
        // No case matches these: a case is the whole value.
        ["support", "other"],
        ["marketing brief", "other"],
        ["", "other"],
      ] as const) {
        const { runId, status, steps } = await run({ contentType });
        expect(status, contentType).toBe("succeeded");
        const statuses = await readStepStatuses(runId);
        for (const [branch, step] of Object.entries(branches)) {
          expect(statuses[step], `${contentType}: ${step}`).toBe(
            branch === taken ? "succeeded" : "skipped",
          );
        }
        expect(steps.after).toMatchObject([{ status: "succeeded", output: { taken } }]);
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.path
  it(
    "waits at a merge for every branch, and passes on the value of each",
    async () => {
      const { publish } = await provisionWorkspace();
      const { run } = await publish(
        "Join two branches",
        [
          recordStep("french", { file: "home.fr.json" }),
          recordStep("german", { file: "home.de.json" }),
          {
            id: "join",
            type: "logic.merge",
            config: {
              mode: "all",
              inputs: [
                { id: "fr", name: "French" },
                { id: "de", name: "German" },
              ],
            },
            inputs: {
              "value.fr": { ...outputOf("french", "file"), optional: true },
              "value.de": { ...outputOf("german", "file"), optional: true },
            },
          },
          recordStep("after", { files: "{{ nodes.join.values }}" }),
        ],
        [
          ["trigger", "french"],
          ["trigger", "german"],
          ["french", "join", "success", "fr"],
          ["german", "join", "success", "de"],
          ["join", "after", "completed"],
        ],
      );
      const { status, steps } = await run();
      expect(status).toBe("succeeded");
      expect(steps.join).toMatchObject([
        {
          status: "succeeded",
          output: { status: "completed", values: { fr: "home.fr.json", de: "home.de.json" } },
        },
      ]);
      // The step after the merge runs once, not once for each branch.
      expect(steps.after).toMatchObject([
        { output: { files: JSON.stringify({ fr: "home.fr.json", de: "home.de.json" }) } },
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.error > flow.http
  it(
    "tries a failing step again, and says why when no try worked",
    async () => {
      const { publish } = await provisionWorkspace();
      const { run } = await publish(
        "Ask a busy service",
        [
          {
            id: "retry",
            type: "logic.retry",
            config: { maxAttempts: 3, initialDelayMs: 0, backoffMultiplier: 1, jitter: false },
            bodyNodeIds: ["ask"],
          },
          {
            id: "ask",
            type: "action.http",
            config: { method: "GET", url: "{{ trigger.body.address }}" },
          },
          recordStep("worked", { outcome: "answered" }),
          recordStep("gaveUp", { reason: "{{ nodes.retry.lastErrorMessage }}" }),
        ],
        [
          ["trigger", "retry"],
          ["retry", "ask", "attempt"],
          ["retry", "worked", "succeeded"],
          ["retry", "gaveUp", "exhausted"],
        ],
      );
      // The service is busy twice, then answers.
      const recovering = await openWebhookInbox([{ status: 503 }, { status: 503 }]);
      const recovered = await run({ address: recovering.url });
      expect(recovered).toMatchObject({ status: "succeeded", error: null });
      expect(await readWebhooks(recovering)).toHaveLength(3);
      expect(recovered.steps.ask?.map(({ status }) => status)).toEqual([
        "failed",
        "failed",
        "succeeded",
      ]);
      expect(recovered.steps.retry).toMatchObject([
        { output: { attemptNumber: 3, exhausted: false } },
      ]);
      expect(await readStepStatuses(recovered.runId)).toMatchObject({
        worked: "succeeded",
        gaveUp: "skipped",
      });

      // The service never answers. The workflow stops asking after the last try.
      const down = await openWebhookInbox(Array.from({ length: 10 }, () => ({ status: 503 })));
      const exhausted = await run({ address: down.url });
      expect(exhausted).toMatchObject({ status: "succeeded", error: null });
      expect(await readWebhooks(down)).toHaveLength(3);
      expect(exhausted.steps.ask?.map(({ status }) => status)).toEqual([
        "failed",
        "failed",
        "failed",
      ]);
      expect(exhausted.steps.retry).toMatchObject([
        { output: { attemptNumber: 3, exhausted: true, lastErrorCode: "http_error" } },
      ]);
      expect(await readStepStatuses(exhausted.runId)).toMatchObject({ worked: "skipped" });
      expect(exhausted.steps.gaveUp).toMatchObject([
        { status: "succeeded", output: { reason: expect.stringContaining("HTTP 503") } },
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.error > flow.http
  it(
    "goes on at the catch branch of a step that fails",
    async () => {
      const { publish } = await provisionWorkspace();
      const { run } = await publish(
        "Catch a failure",
        [
          { id: "guard", type: "logic.try_catch", bodyNodeIds: ["ask"] },
          {
            id: "ask",
            type: "action.http",
            config: { method: "GET", url: "{{ trigger.body.address }}" },
          },
          recordStep("worked", { outcome: "answered" }),
          recordStep("caught", {
            step: "{{ nodes.guard.failedNodeId }}",
            code: "{{ nodes.guard.errorCode }}",
          }),
          recordStep("always", { outcome: "cleaned up" }),
        ],
        [
          ["trigger", "guard"],
          ["guard", "ask", "try"],
          ["guard", "worked", "success"],
          ["guard", "caught", "catch"],
          ["guard", "always", "finally"],
        ],
      );
      const up = await openWebhookInbox();
      const answered = await run({ address: up.url });
      expect(answered).toMatchObject({ status: "succeeded", error: null });
      expect(await readStepStatuses(answered.runId)).toMatchObject({
        ask: "succeeded",
        worked: "succeeded",
        caught: "skipped",
        always: "succeeded",
      });

      const down = await openWebhookInbox(Array.from({ length: 10 }, () => ({ status: 500 })));
      const caught = await run({ address: down.url });
      // The failure was dealt with, so the run did not fail.
      expect(caught).toMatchObject({ status: "succeeded", error: null });
      expect(await readStepStatuses(caught.runId)).toMatchObject({
        ask: "failed",
        worked: "skipped",
        caught: "succeeded",
        always: "succeeded",
      });
      expect(caught.steps.caught).toMatchObject([{ output: { step: "ask", code: "http_error" } }]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.call
  it(
    "calls another workflow and reads what it returns, but never itself",
    async () => {
      const { page, project, publish } = await provisionWorkspace();
      const name = { id: "language", path: "language", name: "language", type: "string" } as const;
      const greeting = { id: "greeting", name: "greeting", type: "string" } as const;
      const inputFields = [{ id: "language", name: "language", type: "string", required: true }];
      const outputFields = [{ ...greeting, required: true }];
      /** A workflow that others may call: a manual trigger that names its inputs, and a return. */
      const reusable = (title: string, steps: WorkflowNode[] = [], edges: WorkflowEdge[] = []) =>
        workflowDefinition(
          title,
          [
            {
              id: "trigger",
              type: "trigger.manual",
              outputFields: [{ path: name.path, type: name.type }],
            },
            ...steps,
            recordStep("greet", { text: "Hello in {{ trigger.language }}" }),
            {
              id: "return",
              type: "flow.return",
              config: { outputs: [greeting] },
              inputs: { "value.greeting": outputOf("greet", "text") },
            },
          ],
          [...edges, [steps.at(-1)?.id ?? "trigger", "greet"], ["greet", "return"]],
        );
      const call = (workflowId: string, language: string): WorkflowNode => ({
        id: "call",
        type: "flow.call_workflow",
        config: { workflowId, version: 1, inputFields, outputFields },
        inputs: { "value.language": { kind: "template", template: language } },
      });

      const calledId = await seedPublishedWorkflow(page, project, reusable("Greeting"));
      const { run } = await publish(
        "Caller",
        [
          call(calledId, "{{ trigger.body.language }}"),
          recordStep("after", { answer: "{{ nodes.call.value.greeting }}" }),
        ],
        [
          ["trigger", "call"],
          ["call", "after"],
        ],
      );
      const { runId, status, steps } = await run({ language: "fr-FR" });
      expect(status).toBe("succeeded");
      expect(steps.after).toMatchObject([{ output: { answer: "Hello in fr-FR" } }]);
      const [child, ...others] = await readWorkflowRuns(calledId);
      expect(others).toEqual([]);
      expect(child).toMatchObject({ status: "succeeded", mode: "live" });
      expect(steps.call).toMatchObject([{ output: { childRunId: child!.id } }]);
      expect(runId).not.toBe(child!.id);

      // A workflow that calls itself, or calls one that calls it, would never end.
      const callerId = await seedPublishedWorkflow(
        page,
        project,
        reusable("Calls the greeting", [call(calledId, "fr-FR")], [["trigger", "call"]]),
      );
      for (const target of [calledId, callerId]) {
        await patchWorkflow(page, project, calledId, {
          definition: reusable("Greeting", [call(target, "fr-FR")], [["trigger", "call"]]),
        });
        const refused = await requestPublish(page, project, calledId);
        expect(refused, target).toMatchObject({
          status: 400,
          body: {
            error: "invalid_graph",
            details: { issues: [{ code: "recursive_subworkflow", nodeId: "call" }] },
          },
        });
      }
      // What others call is still the version from before.
      expect(await readWorkflow(calledId)).toMatchObject({ status: "active", publishedVersion: 1 });
      expect(await run({ language: "de-DE" })).toMatchObject({
        status: "succeeded",
        steps: { after: [{ output: { answer: "Hello in de-DE" } }] },
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.data
  it(
    "reads, checks and changes a list of files, one path after the other",
    async () => {
      const { publish } = await provisionWorkspace();
      const inbox = await openWebhookInbox();
      const tell = (id: string, body: string): WorkflowNode => ({
        id,
        type: "action.http",
        config: { method: "POST", url: inbox.url, bodyType: "text", body },
      });
      const { run } = await publish(
        "Prepare a batch",
        [
          { id: "parse", type: "logic.json_parse", config: { text: "{{ trigger.body.batch }}" } },
          {
            id: "check",
            type: "logic.schema_validate",
            inputs: { value: outputOf("parse", "value") },
            config: {
              schema: {
                type: "object",
                required: ["files"],
                properties: {
                  files: {
                    type: "array",
                    items: {
                      type: "object",
                      required: ["path"],
                      properties: { path: { type: "string" } },
                    },
                  },
                },
              },
            },
          },
          {
            id: "paths",
            type: "logic.array_transform",
            config: { operation: "map", itemType: "object", resultType: "string" },
            inputs: { collection: outputOf("check", "value", "files") },
            bodyNodeIds: ["rename"],
            collect: { result: outputOf("rename", "path") },
          },
          recordStep("rename", { path: "done/{{ nodes.paths.item.path }}" }),
          {
            id: "order",
            type: "logic.sequence",
            config: {
              outputs: [
                { id: "first", label: "Tell the translators" },
                { id: "second", label: "Tell the client" },
              ],
            },
          },
          tell("translators", "{{ nodes.paths.items }}"),
          tell("client", "{{ nodes.paths.count }} files are ready"),
          recordStep("notJson", { outcome: "not JSON" }),
          recordStep("notABatch", { outcome: "not a batch" }),
        ],
        [
          ["trigger", "parse"],
          ["parse", "check"],
          ["parse", "notJson", "invalid"],
          ["check", "paths"],
          ["check", "notABatch", "invalid"],
          ["paths", "rename", "each"],
          ["paths", "order", "done"],
          ["order", "translators", "first"],
          ["order", "client", "second"],
        ],
      );

      const batch = JSON.stringify({ files: [{ path: "home.json" }, { path: "menu.json" }] });
      const good = await run({ batch });
      expect(good).toMatchObject({ status: "succeeded", error: null });
      expect(good.steps.rename).toMatchObject([
        { output: { path: "done/home.json" } },
        { output: { path: "done/menu.json" } },
      ]);
      // The value stays a list on the way, and prints as JSON in a text.
      expect(good.steps.paths?.at(-1)?.output).toMatchObject({
        count: 2,
        items: ["done/home.json", "done/menu.json"],
      });
      // The second path starts when the first has ended.
      const sent = async () => (await readWebhooks(inbox)).map(({ body }) => body);
      const told = ['["done/home.json","done/menu.json"]', "2 files are ready"];
      expect(await sent()).toEqual(told);

      // Text that is not JSON takes the other branch, and so does no text at all.
      for (const notJson of ['{ "files": [', ""]) {
        const bad = await run({ batch: notJson });
        expect(bad, notJson).toMatchObject({ status: "succeeded", error: null });
        expect(bad.steps.parse).toMatchObject([
          { output: { error: { code: "invalid_json_syntax" } } },
        ]);
        expect(await readStepStatuses(bad.runId)).toMatchObject({
          notJson: "succeeded",
          check: "skipped",
          translators: "skipped",
        });
      }

      // JSON of another shape is stopped by the check, which says what is missing.
      const wrong = await run({ batch: JSON.stringify({ files: [{ name: "home.json" }] }) });
      expect(wrong).toMatchObject({ status: "succeeded", error: null });
      expect(wrong.steps.check).toMatchObject([
        {
          output: { valid: false, errors: [{ code: "schema_required", path: "$.files[0].path" }] },
        },
      ]);
      expect(await readStepStatuses(wrong.runId)).toMatchObject({
        notABatch: "succeeded",
        rename: "skipped",
        translators: "skipped",
      });
      expect(await sent()).toEqual(told);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.stop
  it(
    "ends a run as done at Stop, and as failed with its message at Fail",
    async () => {
      const { page, project, publish } = await provisionWorkspace();
      const { id, run } = await publish(
        "Stop or fail",
        [
          {
            id: "route",
            type: "logic.switch",
            config: {
              expression: "{{ trigger.body.strings }}",
              cases: [
                { id: "none", value: "0" },
                { id: "unknown", value: "unknown" },
              ],
            },
          },
          {
            id: "stop",
            type: "flow.stop",
            config: { outcome: "completed", reason: "Nothing to translate" },
          },
          {
            id: "fail",
            type: "flow.fail",
            config: { errorCode: "NO_COUNT", message: "The batch says nothing about its size" },
          },
          recordStep("translate", { outcome: "translated" }),
        ],
        [
          ["trigger", "route"],
          ["route", "stop", "none"],
          ["route", "fail", "unknown"],
          ["route", "translate", "default"],
        ],
      );
      const stopped = await run({ strings: "0" });
      expect(stopped).toMatchObject({ status: "succeeded", error: null });
      expect(stopped.steps.stop).toMatchObject([
        { status: "succeeded", output: { outcome: "completed", reason: "Nothing to translate" } },
      ]);
      const failed = await run({ strings: "unknown" });
      expect(failed).toMatchObject({
        status: "failed",
        error: {
          code: "NO_COUNT",
          message: "The batch says nothing about its size",
          failedNodeId: "fail",
        },
      });
      // Neither run went on to the translation. A batch with strings does.
      for (const { steps } of [stopped, failed]) {
        expect(steps.translate?.map(({ status }) => status)).not.toContain("succeeded");
      }
      const translated = await run({ strings: "3" });
      expect(translated).toMatchObject({ status: "succeeded" });
      expect(translated.steps.translate).toMatchObject([{ status: "succeeded" }]);

      // The run page says the same.
      await openWorkflowEditor(page, project.organizationSlug, id);
      await page.getByRole("tab", { name: uiText(messages.executionsTab) }).click();
      // Statuses and trigger names have no messages.
      await page
        .getByRole("button")
        .filter({ hasText: "webhook" })
        .filter({ hasText: "failed" })
        .click();
      for (const name of ["route succeeded", "fail failed", "translate cancelled"]) {
        await page
          .getByRole("table")
          .getByRole("row", { name, exact: true })
          .waitFor({ state: "visible", timeout: 30_000 });
      }
      await page
        .getByText("The batch says nothing about its size")
        .last()
        .waitFor({ state: "visible" });
    },
    TEST_TIMEOUT_MS,
  );
});
