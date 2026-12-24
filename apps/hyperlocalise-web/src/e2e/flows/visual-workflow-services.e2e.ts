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
 * The steps of a visual workflow that reach other services: an AI agent, a customer's own server, Slack and
 * email. Each answers from its stand-in, which also shows what it was sent.
 */
import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vite-plus/test";

import { visualWorkflowEditorMessages as editorMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/visual-workflow-editor/visual-workflow-editor.messages";

import { useE2eBrowser } from "../fixtures/browser";
import { connectEmailProvider, emailsTo } from "../helpers/emails";
import { seedGlossary } from "../helpers/library-fixture";
import { readPlaywrightDownload } from "../helpers/project-files";
import {
  connectSlack,
  createSlackWorkspace,
  inviteSlackBot,
  readSlackChannel,
} from "../helpers/slack-fixture";
import { uiText } from "../helpers/ui-text";
import {
  openWorkflowEditor,
  patchWorkflow,
  readStepStatuses,
  readWorkflow,
  recordStep,
  requestPublish,
  waitForWorkflowRuns,
  workflowRequest,
  type WorkflowDefinition,
} from "../helpers/visual-workflow-fixture";
import { openWebhookInbox, readWebhooks, setWebhookAnswers } from "../helpers/webhook-fixture";
import { provisionWorkflowWorkspace } from "../helpers/workflow-run-fixture";

const TEST_TIMEOUT_MS = 300_000;

const unique = () => randomUUID().slice(0, 8);
const jsonAnswer = (body: unknown, status = 200) => ({
  status,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

describe("workflow steps that reach other services", () => {
  useE2eBrowser();

  // @journey flow.agent > flow.data
  it(
    "passes an AI agent's answer on, after it looked a term up in the glossary",
    async () => {
      const { project, publish } = await provisionWorkflowWorkspace("AI agent E2E");
      await seedGlossary(project.organizationId, {
        concepts: { harbour: { "en-US": "harbour", "fr-FR": "port" } },
      });
      const { run } = await publish(
        "Ask an agent",
        [
          {
            id: "agent",
            type: "ai.agent",
            config: {
              prompt: "{{ trigger.body.task }}",
              tools: ["search_glossary"],
              onError: "branch",
            },
          },
          recordStep("after", { answer: "{{ nodes.agent.text }}" }),
          recordStep("person", { reviewer: "Localization manager" }),
        ],
        [
          ["trigger", "agent"],
          ["agent", "after"],
          ["agent", "person", "error"],
        ],
      );
      const lookup = JSON.stringify({
        sourceText: "harbour",
        sourceLocale: "en-US",
        targetLocale: "fr-FR",
      });
      for (const [task, answer] of [
        [`${unique()} MOCK_AI_AGENT_ANSWER Friendly and short`, "Friendly and short"],
        // The service turns the step away twice, then answers.
        [`${unique()} MOCK_AI_BUSY_2 MOCK_AI_AGENT_ANSWER Formal`, "Formal"],
        [`${unique()} MOCK_AI_CALL_TOOL search_glossary ${lookup}`, '"targetTerm":"port"'],
      ] as const) {
        const { status, steps } = await run({ task });
        expect(status, task).toBe("succeeded");
        expect(steps.after, task).toMatchObject([
          { status: "succeeded", output: { answer: expect.stringContaining(answer) } },
        ]);
      }

      const failed = await run({ task: "MOCK_AI_FAIL" });
      expect(failed).toMatchObject({ status: "succeeded", error: null });
      expect(failed.steps.agent?.at(-1)).toMatchObject({ error: { code: "ai_agent_failed" } });
      expect(await readStepStatuses(failed.runId)).toMatchObject({
        after: "skipped",
        person: "succeeded",
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.http
  it(
    "calls a server with a saved credential, and never shows its value again",
    async () => {
      const { page, project, publish } = await provisionWorkflowWorkspace("Credentials E2E");
      const secret = `tms-${randomUUID()}`;
      const created = await workflowRequest(page, project, "POST", "credentials", {
        name: "Translation vendor",
        value: secret,
      });
      expect(created.status, JSON.stringify(created.body)).toBe(201);
      const { id: credentialId } = created.body.credential as { id: string };
      const { id: workflowId, run } = await publish(
        "Order from the vendor",
        [
          {
            id: "order",
            type: "action.http",
            config: {
              method: "POST",
              url: "{{ trigger.body.address }}",
              bodyType: "json",
              body: '{"file":"{{ trigger.body.file }}"}',
              auth: { type: "bearer", credentialId },
            },
          },
          recordStep("after", {
            order: "{{ nodes.order.json.order }}",
            echo: "{{ nodes.order.json.you }}",
          }),
        ],
        [
          ["trigger", "order"],
          ["order", "after"],
        ],
      );
      // The server sends the credential back, as a careless one may.
      const vendor = await openWebhookInbox([jsonAnswer({ order: "A-17", you: secret })]);
      const { runId, status, steps } = await run({ address: vendor.url, file: "terms.json" });
      expect(status, JSON.stringify(steps)).toBe("succeeded");
      expect(steps.after).toMatchObject([{ output: { order: "A-17", echo: "[redacted]" } }]);
      const requests = await readWebhooks(vendor);
      expect(requests).toHaveLength(1);
      expect(requests[0]).toMatchObject({
        method: "POST",
        headers: { authorization: `Bearer ${secret}` },
      });
      expect(JSON.parse(requests[0]!.body)).toEqual({ file: "terms.json" });

      expect(JSON.stringify(steps)).not.toContain(secret);
      for (const path of [
        "credentials",
        workflowId,
        `${workflowId}/runs`,
        `${workflowId}/runs/${runId}`,
      ]) {
        const answer = await workflowRequest(page, project, "GET", path);
        expect(answer.status, path).toBe(200);
        expect(JSON.stringify(answer.body), path).not.toContain(secret);
      }
      await openWorkflowEditor(page, project.organizationSlug, workflowId);
      await page
        .getByRole("button", { name: uiText(editorMessages.exportMenu), exact: true })
        .click();
      const [download] = await Promise.all([
        page.waitForEvent("download"),
        page
          .getByRole("menuitem", { name: uiText(editorMessages.exportJson), exact: true })
          .click(),
      ]);
      const exported = (await readPlaywrightDownload(download)).toString("utf8");
      expect(exported).toContain(credentialId);
      expect(exported).not.toContain(secret);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.http > flow.error
  it(
    "says why a call failed: an error, no answer in time, or a private address",
    async () => {
      const { publish } = await provisionWorkflowWorkspace("Failed calls E2E");
      const { run } = await publish(
        "Ask a service",
        [
          {
            id: "ask",
            type: "action.http",
            config: { method: "GET", url: "{{ trigger.body.address }}", onError: "branch" },
          },
          recordStep("after", { outcome: "answered" }),
          recordStep("person", { outcome: "told" }),
        ],
        [
          ["trigger", "ask"],
          ["ask", "after"],
          ["ask", "person", "error"],
        ],
      );
      const broken = await openWebhookInbox(Array.from({ length: 5 }, () => ({ status: 500 })));
      const silent = await openWebhookInbox(
        Array.from({ length: 5 }, () => ({ hang: true }) as const),
      );
      for (const [address, code, message] of [
        [broken.url, "http_error", "HTTP 500"],
        [silent.url, "http_request_failed", "timeout"],
        // The app itself, and where cloud servers keep their own credentials.
        ["http://127.0.0.1:3000/api/health", "http_request_failed", "Check the URL"],
        ["http://169.254.169.254/latest/meta-data/", "http_request_failed", "Check the URL"],
      ] as const) {
        const failed = await run({ address });
        expect(failed, address).toMatchObject({ status: "succeeded", error: null });
        expect(failed.steps.ask?.at(-1), address).toMatchObject({
          error: { code, message: expect.stringContaining(message) },
        });
        expect(await readStepStatuses(failed.runId), address).toMatchObject({
          after: "skipped",
          person: "succeeded",
        });
      }
      expect((await readWebhooks(silent)).length).toBeGreaterThan(0);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.notify.slack > flow.notify.email > flow.history
  it(
    "sends one Slack message and one email, also when a run that failed later is run again",
    async () => {
      const { page, owner, project, publish } = await provisionWorkflowWorkspace("Messages E2E");
      const recipient = `launch-${unique()}@harbour-tea.test`;
      const slack = await createSlackWorkspace({
        name: "Harbour Tea",
        people: [{ name: "ann", email: owner.email }],
        channels: ["launches", "quiet"],
      });
      const [ann] = slack.people;
      const [launches, quiet] = ["launches", "quiet"].map((name) =>
        slack.channels.find((channel) => channel.name === name)!,
      );
      const { id: workflowId, run } = await publish(
        "Announce a launch",
        [
          {
            id: "slack",
            type: "action.notify_slack",
            config: {
              channelId: "{{ trigger.body.channel }}",
              message: "{{ trigger.body.file }} is ready in {{ trigger.body.languages }}",
            },
          },
          {
            id: "email",
            type: "action.notify_email",
            config: {
              provider: "resend",
              from: "launches@harbour-tea.test",
              recipients: recipient,
              subject: "{{ trigger.body.file }} is ready",
              message: "Translated into {{ trigger.body.languages }}.",
            },
          },
          {
            id: "publish",
            type: "action.http",
            config: { method: "GET", url: "{{ trigger.body.address }}" },
          },
        ],
        [
          ["trigger", "slack"],
          ["slack", "email"],
          ["email", "publish"],
        ],
      );
      // An email goes out through the connection of the person who last saved the step.
      const { definition } = await readWorkflow(workflowId);
      await patchWorkflow(page, project, workflowId, {
        definition: definition as WorkflowDefinition,
      });
      expect(await requestPublish(page, project, workflowId)).toMatchObject({ status: 200 });

      const site = await openWebhookInbox();
      const body = {
        channel: launches!.id,
        file: "menu.json",
        languages: ["fr-FR", "de-DE"],
        address: site.url,
      };
      const failure = async (step: string, input: Record<string, unknown>) => {
        const failed = await run(input);
        expect(failed.status, step).toBe("failed");
        return failed.steps[step]?.at(-1)?.error;
      };

      expect(await failure("slack", body)).toMatchObject({
        code: "slack_message_refused",
        message: expect.stringContaining("not connected"),
      });
      await connectSlack(page, owner, slack, ann!);
      expect(await failure("slack", body)).toMatchObject({
        code: "slack_message_refused",
        message: expect.stringContaining("not_in_channel"),
      });
      await inviteSlackBot(slack, ann!, launches!.id);
      expect(await failure("email", body)).toMatchObject({ code: "email_provider_not_connected" });
      const before = (await readSlackChannel(ann!, launches!.id)).length;
      await connectEmailProvider(owner, "resend");

      // Both messages go out, then the site is down.
      await setWebhookAnswers(
        site,
        Array.from({ length: 3 }, () => ({ status: 503 })),
      );
      const failed = await run(body);
      expect(failed.status, JSON.stringify(failed.steps)).toBe("failed");
      expect(await readStepStatuses(failed.runId)).toMatchObject({
        slack: "succeeded",
        email: "succeeded",
        publish: "failed",
      });
      const retried = await workflowRequest(
        page,
        project,
        "POST",
        `${workflowId}/runs/${failed.runId}/retry`,
        { acknowledgePossibleDuplication: true },
      );
      expect(retried.status, JSON.stringify(retried.body)).toBeLessThan(300);
      expect(await waitForWorkflowRuns(workflowId, 4)).toMatchObject({ status: "succeeded" });

      const messages = (await readSlackChannel(ann!, launches!.id)).slice(before);
      expect(messages).toMatchObject([
        { user: slack.botUserId, text: "menu.json is ready in fr-FR, de-DE" },
      ]);
      expect(await readSlackChannel(ann!, quiet!.id)).toEqual([]);
      const emails = await emailsTo(recipient);
      expect(emails).toHaveLength(1);
      expect(emails[0]).toMatchObject({ subject: "menu.json is ready" });
      expect(emails[0]!.html + emails[0]!.text).toContain("Translated into fr-FR, de-DE.");
    },
    TEST_TIMEOUT_MS,
  );
});
