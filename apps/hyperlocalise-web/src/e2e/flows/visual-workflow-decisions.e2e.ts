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
 * The Decide step of a visual workflow, which asks a decision model about files, images and values, and
 * the two templates built on it. The AI mock answers what a test writes in the step's inputs, or in an
 * image's text: MOCK_AI_ANSWER_<question id>=<answer>@<likelihood>.
 */
import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vite-plus/test";

import { automationsCreatePageViewMessages as createPageMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/automations-create-page-view.messages";
import { WORKSPACE_DECIDE_MEDIA_FLAG } from "@/lib/flags/workos-flag-entities";

import { useE2eBrowser } from "../fixtures/browser";
import { pngWithText } from "../helpers/image-file";
import { createApiKey, uploadSourceFile } from "../helpers/public-api";
import {
  readStepRuns,
  readStepStatuses,
  recordStep,
  waitForWorkflowRuns,
  type WorkflowNode,
} from "../helpers/visual-workflow-fixture";
import { provisionWorkflowWorkspace } from "../helpers/workflow-run-fixture";
import {
  finishTemplate,
  readMessages,
  startFromTemplate,
  TEMPLATE_SLACK_CHANNEL,
} from "../helpers/workflow-template-fixture";
import { enableWorkspaceFlag } from "../helpers/workspace-flags";

const TEST_TIMEOUT_MS = 300_000;
const IMAGE_LIMIT_BYTES = 5 * 1024 * 1024;

const newPath = (name: string, extension: string) =>
  `${name}-${randomUUID().slice(0, 8)}.${extension}`;

/** A Decide step that reads this value, with these questions. */
function decideStep(
  type: "text" | "media",
  value: string,
  config: Record<string, unknown>,
): WorkflowNode {
  return {
    id: "decide",
    type: "ai.decide",
    config: {
      inputs: [{ id: randomUUID(), name: "Copy", type, value }],
      // A new step branches on its own first question, which these replace.
      branchOn: undefined,
      ...config,
    },
  };
}

const READY = {
  id: "ready",
  type: "boolean",
  instructions: "Is it ready to publish?",
  yesThreshold: 0.8,
  noThreshold: 0.8,
};
const CONTENT_TYPE = {
  id: "content_type",
  type: "choice",
  instructions: "What kind of copy is it?",
  options: [
    { id: "ui", description: "Product interface text" },
    { id: "legal", description: "Legal text" },
  ],
};
const TONE = {
  id: "tone",
  type: "score",
  instructions: "How friendly is it?",
  levels: ["Cold", "Neutral", "Friendly"].map((description) => ({ description })),
};

describe("workflows that let AI decide", () => {
  useE2eBrowser();

  // @journey flow.decide > flow.build.template > flow.upload
  it(
    "sends interface, marketing and legal files down their own branches",
    async () => {
      const { page, owner, project } = await provisionWorkflowWorkspace("Content types E2E");
      const { secret } = await createApiKey(page, owner);
      const workflowId = await startFromTemplate(
        page,
        project,
        createPageMessages.workflowTemplateRouteByContentTypeTitle,
      );
      await finishTemplate(page, project, workflowId);

      const branches = {
        ui: "machine_translate",
        marketing: "notify_slack",
        legal: "notify_slack_2",
        unsure: "notify_slack_3",
      };
      const expected = [];
      for (const [answer, taken, text] of [
        ["ui@0.95", "ui", null],
        ["marketing@0.9", "marketing", "is marketing copy"],
        ["legal@0.8", "legal", "is legal text"],
        // The template wants 70%, so a person decides.
        ["legal@0.6", "unsure", "Could not tell"],
      ] as const) {
        const path = newPath(taken, "json");
        await uploadSourceFile(
          secret,
          project.projectId,
          path,
          JSON.stringify({ title: `MOCK_AI_ANSWER_content_type=${answer} Track your parcel` }),
          path,
        );
        const run = await waitForWorkflowRuns(workflowId, expected.length + 1);
        expect(run, answer).toMatchObject({ status: "succeeded", error: null });
        const statuses = await readStepStatuses(run.id);
        for (const [branch, step] of Object.entries(branches)) {
          expect(statuses[step], `${answer}: ${step}`).toBe(
            branch === taken ? "succeeded" : "skipped",
          );
        }
        expected.push({ path, step: branches[taken], text, runId: run.id });
      }
      // The interface file goes to translation, and the others to a person each.
      const messages = await readMessages(workflowId);
      const announced = expected.filter(({ text }) => text !== null);
      expect(messages).toHaveLength(announced.length);
      for (const [index, { path, step, text, runId }] of announced.entries()) {
        expect(messages[index]).toMatchObject({
          runId,
          step,
          target: { channelId: TEMPLATE_SLACK_CHANNEL },
        });
        expect(messages[index]!.text).toContain(path);
        expect(messages[index]!.text).toContain(text);
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.decide > flow.build.template > flow.upload
  it(
    "approves a good image, and leaves a bad or doubtful one to a person",
    async () => {
      const { page, owner, project } = await provisionWorkflowWorkspace("Image approval E2E");
      const { secret } = await createApiKey(page, owner);
      const workflowId = await startFromTemplate(
        page,
        project,
        createPageMessages.workflowTemplateApproveImageTitle,
      );
      await finishTemplate(page, project, workflowId);
      const upload = async (text: string) => {
        const path = newPath("images/banner", "png");
        await uploadSourceFile(secret, project.projectId, path, pngWithText(text), "banner.png");
        return path;
      };

      // Image inputs are off until the workspace gets them.
      await upload("Summer sale\nMOCK_AI_ANSWER_approved=yes");
      const refused = await waitForWorkflowRuns(workflowId, 1);
      expect(refused.status).toBe("failed");
      expect((await readStepRuns(refused.id)).decide?.at(-1)).toMatchObject({
        status: "failed",
        error: { code: "decide_media_not_enabled" },
      });
      expect(await readMessages(workflowId)).toEqual([]);

      await enableWorkspaceFlag(owner, WORKSPACE_DECIDE_MEDIA_FLAG);
      let runs = 1;
      for (const [answer, decision, step] of [
        ["yes@0.95", "yes", "notify_slack"],
        ["no@0.9", "no", "notify_slack_2"],
        // The template wants 80%, for Yes and for No.
        ["yes@0.7", "uncertain", "notify_slack_3"],
        ["no@0.7", "uncertain", "notify_slack_3"],
      ] as const) {
        const path = await upload(`Summer sale\nMOCK_AI_ANSWER_approved=${answer}`);
        runs += 1;
        const run = await waitForWorkflowRuns(workflowId, runs);
        expect(run, answer).toMatchObject({ status: "succeeded", error: null });
        expect((await readStepRuns(run.id)).decide).toMatchObject([
          { output: { decision, uncertain: decision === "uncertain" } },
        ]);
        const messages = (await readMessages(workflowId)).filter(({ runId }) => runId === run.id);
        expect(messages.map(({ step }) => step)).toEqual([step]);
        expect(messages[0]!.text).toContain(path);
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.decide > flow.data
  it(
    "answers a yes or no question, a choice and a score, for later steps to read",
    async () => {
      const { publish } = await provisionWorkflowWorkspace("Decisions E2E");
      const { run } = await publish(
        "Judge a text",
        [
          decideStep("text", "{{ trigger.body.copy }}", {
            questions: [READY, CONTENT_TYPE, TONE],
          }),
          recordStep("after", {
            ready: "{{ nodes.decide.answers.ready.choice }}",
            contentType: "{{ nodes.decide.answers.content_type.choice }}",
            likelihood: "{{ nodes.decide.answers.content_type.probability }}",
            tone: "{{ nodes.decide.answers.tone.score }}",
          }),
        ],
        [
          ["trigger", "decide"],
          ["decide", "after"],
        ],
      );
      for (const [ready, contentType, likelihood, tone] of [
        ["yes", "legal", "0.9", "2"],
        ["no", "ui", "0.75", "0"],
      ] as const) {
        const { status, steps } = await run({
          copy: `MOCK_AI_ANSWER_ready=${ready} MOCK_AI_ANSWER_content_type=${contentType}@${likelihood} MOCK_AI_ANSWER_tone=${tone}`,
        });
        expect(status, JSON.stringify(steps)).toBe("succeeded");
        expect(steps.after).toMatchObject([
          { status: "succeeded", output: { ready, contentType, likelihood, tone } },
        ]);
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.decide > flow.error
  it(
    "asks a busy model again, and takes the error branch when there is no usable answer",
    async () => {
      const { publish } = await provisionWorkflowWorkspace("Decisions E2E");
      const { run } = await publish(
        "Ask for a decision",
        [
          decideStep("text", "{{ trigger.body.copy }}", {
            questions: [CONTENT_TYPE],
            branchOn: "content_type",
            onError: "branch",
          }),
          recordStep("interface", { reviewer: "Anyone" }),
          recordStep("lawyer", { reviewer: "Legal reviewer" }),
          recordStep("unsure", { reviewer: "Localization manager" }),
          recordStep("person", { reviewer: "Whoever is on duty" }),
        ],
        [
          ["trigger", "decide"],
          ["decide", "interface", "ui"],
          ["decide", "lawyer", "legal"],
          ["decide", "unsure", "uncertain"],
          ["decide", "person", "error"],
        ],
      );
      const unique = () => randomUUID().slice(0, 8);

      const recovered = await run({
        copy: `Terms ${unique()} MOCK_AI_BUSY_2 MOCK_AI_ANSWER_content_type=legal`,
      });
      expect(recovered).toMatchObject({ status: "succeeded", error: null });
      expect(await readStepStatuses(recovered.runId)).toMatchObject({
        decide: "succeeded",
        interface: "skipped",
        lawyer: "succeeded",
        unsure: "skipped",
        person: "skipped",
      });

      for (const [copy, reason] of [
        ["MOCK_AI_REFUSE", "decide_refused"],
        ["MOCK_AI_FAIL", "decide_failed"],
        // An answer that is not one of the options.
        ["MOCK_AI_ANSWER_content_type=poetry", "decide_failed"],
        // Nothing to decide on.
        ["", "decide_missing_input"],
      ] as const) {
        const failed = await run({ copy });
        expect(failed, copy).toMatchObject({ status: "succeeded", error: null });
        expect(await readStepStatuses(failed.runId), copy).toMatchObject({
          interface: "skipped",
          lawyer: "skipped",
          unsure: "skipped",
          person: "succeeded",
        });
        expect(failed.steps.decide?.at(-1), copy).toMatchObject({ error: { code: reason } });
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.decide
  it(
    "refuses an image over 5 MB, and a file that is not an image or a video",
    async () => {
      const { page, owner, project, publish } =
        await provisionWorkflowWorkspace("Large images E2E");
      const { secret } = await createApiKey(page, owner);
      await enableWorkspaceFlag(owner, WORKSPACE_DECIDE_MEDIA_FLAG);
      const { run } = await publish(
        "Look at a file",
        [
          decideStep("media", "{{ trigger.body.fileId }}", {
            questions: [READY],
            branchOn: "ready",
          }),
          recordStep("ready", { outcome: "approved" }),
          recordStep("person", { outcome: "looked at" }),
        ],
        [
          ["trigger", "decide"],
          ["decide", "ready", "yes"],
          ["decide", "person", "no"],
          ["decide", "person", "uncertain"],
        ],
      );
      const answer = "MOCK_AI_ANSWER_ready=yes\n";
      const image = (byteSize: number) =>
        pngWithText(answer.padEnd(byteSize - pngWithText("").length, "."));
      for (const [name, content, expected] of [
        ["limit.png", image(IMAGE_LIMIT_BYTES), null],
        ["large.png", image(IMAGE_LIMIT_BYTES + 1), "file_too_large"],
        ["notes.json", JSON.stringify({ note: answer }), "decide_unsupported_media_type"],
      ] as const) {
        const file = await uploadSourceFile(
          secret,
          project.projectId,
          newPath("media", name),
          content,
          name,
        );
        const { status, steps } = await run({ fileId: file.id });
        expect(status, name).toBe(expected ? "failed" : "succeeded");
        expect(steps.decide?.at(-1), name).toMatchObject(
          expected ? { error: { code: expected } } : { output: { decision: "yes" } },
        );
      }
    },
    TEST_TIMEOUT_MS,
  );
});
