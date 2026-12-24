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
import { describe, expect, it } from "vite-plus/test";

import { createMockWorkflowExecutor } from "../runtime/mock-executor";
import { runVisualWorkflowInterpreter } from "../runtime/interpreter";
import { parseVisualWorkflowV3Definition } from "../schema/definition-migration";
import {
  compileVisualWorkflowV3Definition,
  toVisualWorkflowExecutionDefinition,
} from "../validation/compile-workflow-v3";
import { validateVisualWorkflowV3Definition } from "../validation/validate-workflow-v3";
import type { VisualWorkflowV3Definition } from "../schema/types";
import {
  buildVisualWorkflowTemplate,
  VISUAL_WORKFLOW_TEMPLATE_IDS,
  type VisualWorkflowTemplateId,
} from "./visual-workflow-templates";

const PROJECT_ID = "00000000-0000-4000-8000-000000000001";
const ORGANIZATION_ID = "00000000-0000-4000-8000-000000000099";

/** Fills in what a person picks before publishing, as they would on the Configuration tab. */
function withPersonChoices(definition: VisualWorkflowV3Definition): VisualWorkflowV3Definition {
  return {
    ...definition,
    nodes: definition.nodes.map((node) => {
      if (node.config.kind === "action.notify_slack") {
        return { ...node, config: { ...node.config, channelId: "C0123" } };
      }
      if (
        node.config.kind === "action.tms_create_job" ||
        node.config.kind === "action.tms_check_progress" ||
        node.config.kind === "action.tms_get_translations"
      ) {
        return {
          ...node,
          config: { ...node.config, provider: "phrase", tmsProjectId: "tms_project" },
        };
      }
      if (node.config.kind === "action.pick_assignee") {
        return { ...node, config: { ...node.config, fallbackAssigneeIds: ["user_mock"] } };
      }
      if (node.config.kind === "action.create_task" && node.config.assignmentMode === "rules") {
        return { ...node, config: { ...node.config, fallbackAssigneeIds: ["user_mock"] } };
      }
      if (node.config.kind === "action.create_task" && node.config.assignTo) {
        return {
          ...node,
          config: {
            ...node.config,
            assignTo: node.config.assignTo.map((row) => ({ ...row, value: "team_mock" })),
          },
        };
      }
      return node;
    }),
  };
}

async function runTemplate(
  id: VisualWorkflowTemplateId,
  input: {
    triggerInput: Record<string, unknown>;
    mockOutputs?: Record<string, Record<string, unknown>>;
  },
) {
  const compiled = compileVisualWorkflowV3Definition(
    parseVisualWorkflowV3Definition(withPersonChoices(buildVisualWorkflowTemplate(id))),
  );
  const mockExecutor = createMockWorkflowExecutor(input.mockOutputs);
  const executed: { id: string; config: Record<string, unknown> }[] = [];
  const result = await runVisualWorkflowInterpreter({
    definition: toVisualWorkflowExecutionDefinition(compiled),
    organizationId: ORGANIZATION_ID,
    triggerInput: { ...input.triggerInput, triggeredAt: "2026-11-24T00:00:00.000Z" },
    mockMode: true,
    executeNode: async (args) => {
      executed.push({
        id: args.node.id,
        config: args.node.config as unknown as Record<string, unknown>,
      });
      return mockExecutor(args);
    },
  });
  return { result, executed, ran: executed.map((node) => node.id) };
}

const sourceUpload = {
  projectId: PROJECT_ID,
  sourceFileId: "file_1",
  sourcePath: "locales/en/app.json",
  fileName: "app.json",
  targetLocales: ["fr-FR", "de-DE"],
};

/** What each template leaves for the person: Slack channels and who does the work. */
const PERSON_CHOICES: Record<VisualWorkflowTemplateId, string[]> = {
  "ai-translate-on-upload": [
    "notify_slack.channelId",
    "notify_slack_2.channelId",
    "notify_slack_3.channelId",
  ],
  "mtpe-on-upload": ["create_task.rules", "notify_slack.channelId"],
  "tep-on-upload": [
    "create_task.assignTo",
    "create_task_2.assignTo",
    "create_task_3.assignTo",
    "notify_slack.channelId",
  ],
  "two-step-review-on-upload": [
    "create_task.assignTo",
    "create_task_2.assignTo",
    "notify_slack.channelId",
  ],
  "review-done-qa": ["notify_slack.channelId", "notify_slack_2.channelId"],
  "ai-translate-qa-gate": [
    "notify_slack.channelId",
    "pick_assignee.rules",
    "notify_slack_2.channelId",
    "notify_slack_3.channelId",
  ],
  "route-by-content-type": [
    "notify_slack.channelId",
    "notify_slack_2.channelId",
    "notify_slack_3.channelId",
  ],
  "approve-image-before-publish": [
    "notify_slack.channelId",
    "notify_slack_2.channelId",
    "notify_slack_3.channelId",
  ],
  "translate-in-tms": [
    "tms_create_job.tmsProjectId",
    "tms_create_job.provider",
    "tms_check_progress.tmsProjectId",
    "tms_check_progress.provider",
    "tms_get_translations.tmsProjectId",
    "tms_get_translations.provider",
    "notify_slack.channelId",
    "notify_slack_2.channelId",
    "notify_slack_3.channelId",
  ],
  "late-tms-jobs": [
    "tms_check_progress.tmsProjectId",
    "tms_check_progress.provider",
    "notify_slack.channelId",
  ],
};

describe("visual workflow templates", () => {
  it.each(VISUAL_WORKFLOW_TEMPLATE_IDS)(
    "%s saves as a draft and asks only for the person's choices before publishing",
    (id) => {
      const definition = parseVisualWorkflowV3Definition(buildVisualWorkflowTemplate(id));

      expect(compileVisualWorkflowV3Definition(definition).issues).toEqual([]);
      const issues = validateVisualWorkflowV3Definition(definition);
      expect(issues.every((issue) => issue.reason === "required")).toBe(true);
      expect(issues.map((issue) => `${issue.nodeId}.${issue.field}`)).toEqual(PERSON_CHOICES[id]);
    },
  );

  // A schedule belongs to no project.
  const startsInProject = VISUAL_WORKFLOW_TEMPLATE_IDS.filter((id) => id !== "late-tms-jobs");
  it.each(startsInProject)("%s fills the trigger's project when given one", (id) => {
    const definition = buildVisualWorkflowTemplate(id, { projectId: PROJECT_ID });
    const trigger = definition.nodes.find((node) => node.type.startsWith("trigger."));

    expect(trigger?.config).toMatchObject({ projectId: PROJECT_ID });
  });

  it("AI translation waits for the job, checks its work and reports a pass", async () => {
    const { result, ran, executed } = await runTemplate("ai-translate-on-upload", {
      triggerInput: sourceUpload,
      mockOutputs: {
        machine_translate: { jobId: "job_mt", status: "queued", targetLocales: ["fr-FR"] },
      },
    });

    expect(result.ok).toBe(true);
    expect(ran).toEqual(
      expect.arrayContaining([
        "machine_translate",
        "check_progress",
        "wait",
        "run_qa",
        "notify_slack",
      ]),
    );
    expect(ran).not.toContain("notify_slack_2");
    const configOf = (id: string) => executed.find((node) => node.id === id)?.config;
    expect(configOf("machine_translate")).toMatchObject({
      projectId: PROJECT_ID,
      sourceFileId: "file_1",
    });
    expect(configOf("run_qa")).toMatchObject({ projectId: PROJECT_ID, jobId: "job_mt" });
    expect(configOf("notify_slack")?.message).toContain("locales/en/app.json");
  });

  it("AI translation reports QA errors", async () => {
    const { result, ran } = await runTemplate("ai-translate-on-upload", {
      triggerInput: sourceUpload,
      mockOutputs: {
        run_qa: {
          runId: "qa_1",
          passed: false,
          errorCount: 3,
          warningCount: 0,
          findingCount: 3,
          targetLocales: ["fr-FR"],
        },
      },
    });

    expect(result.ok).toBe(true);
    expect(ran).toContain("notify_slack_2");
    expect(ran).not.toContain("notify_slack");
  });

  const sourceBatch = {
    projectId: PROJECT_ID,
    batch: { id: "run_1", source: "content_sync", commit: "abc123", branch: "main" },
    files: [
      { sourceFileId: "file_1", path: "locales/en/app.json", name: "app.json" },
      { sourceFileId: "file_2", path: "locales/en/checkout.json", name: "checkout.json" },
    ],
    count: 2,
    targetLocales: ["fr-FR", "de-DE"],
  };
  const work = {
    branch: "main",
    files: sourceBatch.files,
    languages: ["fr-FR", "de-DE"],
    counts: { files: 2, languages: 2, strings: 40, words: 320 },
  };
  const tasksOf = (jobIds: string[]) => ({
    work,
    step: "edit",
    assigned: true,
    targetLocales: ["fr-FR", "de-DE"],
    jobId: jobIds[0],
    jobIds,
    count: 2,
    tasks: [
      { language: "fr-FR", fileCount: 2 },
      { language: "de-DE", fileCount: 2 },
    ],
  });

  it.each(["mtpe-on-upload", "tep-on-upload", "two-step-review-on-upload"] as const)(
    "%s is a straight line: one run for a sync, no loops and no branches",
    (id) => {
      const definition = buildVisualWorkflowTemplate(id);
      const kinds = definition.nodes.map((node) => node.type);

      expect(kinds.filter((kind) => kind.startsWith("logic.") || kind.startsWith("flow."))).toEqual(
        [],
      );
      expect(definition.nodes.every((node) => !node.bodyNodeIds)).toBe(true);
      // Every step has one step after it, the last has none.
      expect(definition.edges.map((edge) => [edge.source, edge.target])).toEqual(
        definition.nodes
          .slice(0, -1)
          .map((node, index) => [node.id, definition.nodes[index + 1]!.id]),
      );
      expect(new Set(Object.values(definition.editor.positions).map((at) => at.y)).size).toBe(1);
      expect(definition.nodes[0]?.config).toMatchObject({ startRun: "batch", skipUnchanged: true });
    },
  );

  it("MTPE translates what arrived, gives each language one post-edit task and posts once", async () => {
    const { result, executed } = await runTemplate("mtpe-on-upload", {
      triggerInput: sourceBatch,
      mockOutputs: {
        machine_translate: {
          work,
          jobId: "job_mt",
          status: "queued",
          targetLocales: ["fr-FR", "de-DE"],
          jobIds: ["job_mt", "job_mt_2"],
          count: 2,
        },
        create_task: tasksOf(["job_fr", "job_de"]),
      },
    });

    expect(result).toMatchObject({ ok: true });
    expect(executed.map((node) => node.id)).toEqual([
      "trigger",
      "machine_translate",
      "create_task",
      "notify_slack",
    ]);
    expect(executed[2]?.config).toMatchObject({
      step: "edit",
      split: "language",
      assignmentMode: "rules",
      afterJobId: JSON.stringify(["job_mt", "job_mt_2"]),
      scope: { files: { mode: "trigger" }, languages: { mode: "project" } },
      dueInHours: 48,
    });
    expect(executed[3]?.config.message).toBe(
      "2 files are being translated with AI. 2 post-edit tasks open when it is done:\n• fr-FR: 2 files\n• de-DE: 2 files",
    );
  });

  it("TEP chains translate, edit and proofread, each after the step before it", async () => {
    const { result, executed } = await runTemplate("tep-on-upload", {
      triggerInput: sourceBatch,
      mockOutputs: {
        create_task: tasksOf(["job_t1", "job_t2"]),
        create_task_2: tasksOf(["job_e1", "job_e2"]),
        create_task_3: tasksOf(["job_p1", "job_p2"]),
      },
    });

    expect(result).toMatchObject({ ok: true });
    expect(executed.map((node) => node.id)).toEqual([
      "trigger",
      "create_task",
      "create_task_2",
      "create_task_3",
      "notify_slack",
    ]);
    expect(executed[1]?.config).toMatchObject({ step: "translate", afterJobId: "" });
    expect(executed[2]?.config).toMatchObject({
      step: "edit",
      afterJobId: JSON.stringify(["job_t1", "job_t2"]),
      differentReviewer: "previous",
    });
    expect(executed[3]?.config).toMatchObject({
      step: "proofread",
      afterJobId: JSON.stringify(["job_e1", "job_e2"]),
      dueInHours: 72,
      assignmentMode: "claim",
      differentReviewer: "all_earlier",
    });
  });

  it("two-step review has a second person review after the first, once AI has translated", async () => {
    const { result, executed } = await runTemplate("two-step-review-on-upload", {
      triggerInput: sourceBatch,
      mockOutputs: {
        machine_translate: {
          work,
          jobId: "job_mt",
          status: "queued",
          targetLocales: ["fr-FR", "de-DE"],
          jobIds: ["job_mt"],
          count: 1,
        },
        create_task: tasksOf(["job_a1", "job_a2"]),
        create_task_2: tasksOf(["job_b1", "job_b2"]),
      },
    });

    expect(result).toMatchObject({ ok: true });
    expect(executed.map((node) => node.id)).toEqual([
      "trigger",
      "machine_translate",
      "create_task",
      "create_task_2",
      "notify_slack",
    ]);
    const review = { step: "proofread", split: "language", assignmentMode: "claim" };
    expect(executed[2]?.config).toMatchObject({
      ...review,
      title: "First review",
      dueInHours: 72,
      afterJobId: JSON.stringify(["job_mt"]),
    });
    expect(executed[2]?.config.differentReviewer).toBeUndefined();
    expect(executed[3]?.config).toMatchObject({
      ...review,
      title: "Second review",
      dueInHours: 144,
      afterJobId: JSON.stringify(["job_a1", "job_a2"]),
      differentReviewer: "all_earlier",
    });
    expect(executed[4]?.config.message).toBe(
      "2 files are being translated with AI. Two people then review each language, one after the other:\n• fr-FR: 2 files\n• de-DE: 2 files",
    );
  });

  it("translate in your TMS opens a job, brings its translations back and checks them", async () => {
    const { result, executed } = await runTemplate("translate-in-tms", {
      triggerInput: sourceUpload,
      mockOutputs: {
        tms_create_job: {
          jobIds: ["job_fr", "job_de"],
          languageIds: ["fr", "de"],
          dueAt: null,
          projectUrl: null,
        },
      },
    });

    expect(result).toMatchObject({ ok: true });
    const configOf = (id: string) => executed.find((node) => node.id === id)?.config;
    const jobIds = JSON.stringify(["job_fr", "job_de"]);
    expect(configOf("tms_create_job")).toMatchObject({
      sourceFileId: "file_1",
      title: "app.json",
      dueAt: "+5d",
      languageIds: "",
    });
    expect(configOf("tms_check_progress")).toMatchObject({ jobIds });
    expect(configOf("tms_get_translations")).toMatchObject({
      jobIds,
      sourceFileId: "file_1",
      importMode: "needs_review",
    });
    expect(configOf("run_qa")).toMatchObject({
      projectId: PROJECT_ID,
      sourceFileId: "file_1",
      targetLocales: ["fr"],
    });
    expect(configOf("notify_slack")?.message).toContain("12 translations were imported");
    expect(configOf("notify_slack_2")).toBeUndefined();
  });

  it("translate in your TMS imports nothing of a cancelled job", async () => {
    const { result, ran } = await runTemplate("translate-in-tms", {
      triggerInput: sourceUpload,
      mockOutputs: {
        tms_check_progress: {
          openCount: 0,
          lateCount: 0,
          lateJobs: [],
          projectUrl: null,
          jobsDone: false,
          jobsEnded: true,
        },
      },
    });

    expect(result).toMatchObject({ ok: true });
    expect(ran).toContain("notify_slack_2");
    expect(ran).not.toContain("tms_get_translations");
  });

  const lateJob = { title: "home.json", languages: "fr, de", daysLate: 2 };

  it("late TMS jobs lists what is late", async () => {
    const { executed } = await runTemplate("late-tms-jobs", {
      triggerInput: { scheduledRunAt: "2026-11-24T09:00:00.000Z" },
      mockOutputs: {
        tms_check_progress: {
          openCount: 4,
          lateCount: 2,
          lateJobs: [lateJob, { title: "faq.json", languages: "fr", daysLate: 0 }],
          projectUrl: null,
        },
      },
    });

    expect(executed.at(-1)?.config.message).toBe(
      "Late jobs in the TMS: 2\n• home.json (fr, de), days late: 2\n• faq.json (fr), days late: 0",
    );
  });

  it("late TMS jobs says nothing when no job is late", async () => {
    const { result, ran } = await runTemplate("late-tms-jobs", {
      triggerInput: { scheduledRunAt: "2026-11-24T09:00:00.000Z" },
    });

    expect(result).toMatchObject({ ok: true });
    expect(ran).not.toContain("notify_slack");
  });

  const reviewDone = {
    jobId: "job_1",
    jobKind: "proofread",
    taskStep: "edit",
    status: "succeeded",
    projectId: PROJECT_ID,
    sourceFileId: "file_1",
    targetLocales: ["fr-FR"],
    assigneeId: "user_editor",
  };

  it("review done checks the finished task's work and announces a pass", async () => {
    const { result, ran, executed } = await runTemplate("review-done-qa", {
      triggerInput: reviewDone,
    });

    expect(result.ok).toBe(true);
    expect(executed.find((node) => node.id === "run_qa")?.config).toMatchObject({
      projectId: PROJECT_ID,
      jobId: "job_1",
    });
    expect(ran).toContain("notify_slack");
    expect(ran).not.toContain("create_task");
  });

  it("review done sends failing work back to the same person", async () => {
    const { result, executed } = await runTemplate("review-done-qa", {
      triggerInput: reviewDone,
      mockOutputs: {
        run_qa: {
          runId: "qa_1",
          passed: false,
          errorCount: 2,
          warningCount: 0,
          findingCount: 2,
          targetLocales: ["fr-FR"],
        },
      },
    });

    expect(result.ok).toBe(true);
    expect(executed.find((node) => node.id === "create_task")?.config).toMatchObject({
      step: "edit",
      sourceFileId: "file_1",
      targetLocales: '["fr-FR"]',
      assigneeWorkosUserId: "user_editor",
      title: "Fix 2 QA errors",
      dueInHours: 24,
      split: "all",
    });
    expect(executed.map((node) => node.id)).toContain("notify_slack_2");
  });

  it("QA gate announces work that needs no review", async () => {
    const { result, ran } = await runTemplate("ai-translate-qa-gate", {
      triggerInput: sourceUpload,
      mockOutputs: {
        machine_translate: { jobId: "job_mt", status: "queued", targetLocales: ["fr-FR"] },
      },
    });

    expect(result.ok).toBe(true);
    expect(ran).toContain("notify_slack");
    expect(ran).not.toContain("create_task");
  });

  it("QA gate assigns a review task per language when QA asks for review", async () => {
    const { result, ran, executed } = await runTemplate("ai-translate-qa-gate", {
      triggerInput: sourceUpload,
      mockOutputs: {
        machine_translate: { jobId: "job_mt", status: "queued", targetLocales: ["fr-FR", "de-DE"] },
        run_qa: {
          runId: "qa_1",
          passed: true,
          errorCount: 0,
          warningCount: 1,
          findingCount: 1,
          reviewSegmentCount: 3,
          needsHumanReview: true,
          reviewReasons: ["low_estimated_quality"],
          targetLocales: ["fr-FR", "de-DE"],
        },
      },
    });

    expect(result.ok).toBe(true);
    expect(executed.find((node) => node.id === "run_qa")?.config).toMatchObject({
      jobId: "job_mt",
    });
    const tasks = executed.filter((node) => node.id === "create_task");
    expect(tasks.map((task) => task.config.targetLocales)).toEqual(["fr-FR", "de-DE"]);
    expect(tasks[0]?.config).toMatchObject({
      step: "edit",
      assigneeWorkosUserId: "user_mock",
      title: "Review app.json (fr-FR)",
      dueInHours: 48,
    });
    expect(ran).toContain("notify_slack_2");
    expect(ran).not.toContain("notify_slack");
    expect(executed.find((node) => node.id === "notify_slack_2")?.config.message).toContain(
      "3 segments flagged",
    );
  });

  it("content type routing sends UI copy to AI translation", async () => {
    const { result, ran, executed } = await runTemplate("route-by-content-type", {
      triggerInput: sourceUpload,
      mockOutputs: {
        file_read: { fileId: "file_1", content: '{"save":"Save"}', encoding: "utf-8" },
        decide: {
          answers: { content_type: { type: "choice", choice: "ui", probability: 0.92 } },
          model: "typesafe-ai/jev",
          decision: "ui",
          uncertain: false,
        },
      },
    });

    expect(result.ok).toBe(true);
    expect(ran).toContain("machine_translate");
    for (const flagged of ["notify_slack", "notify_slack_2", "notify_slack_3"]) {
      expect(ran).not.toContain(flagged);
    }
    const decide = executed.find((node) => node.id === "decide")?.config as {
      inputs: { name: string; value: string }[];
    };
    expect(decide.inputs.map((input) => input.value)).toEqual([
      "locales/en/app.json",
      '{"save":"Save"}',
    ]);
  });

  it("content type routing flags files the model is unsure about", async () => {
    const { ran } = await runTemplate("route-by-content-type", {
      triggerInput: sourceUpload,
      mockOutputs: {
        decide: {
          answers: { content_type: { type: "choice", choice: "legal", probability: 0.4 } },
          model: "typesafe-ai/jev",
          decision: "uncertain",
          uncertain: true,
        },
      },
    });

    expect(ran).toContain("notify_slack_3");
    expect(ran).not.toContain("notify_slack_2");
    expect(ran).not.toContain("machine_translate");
  });

  it("image approval reports a confident Yes as approved", async () => {
    const { ran, executed } = await runTemplate("approve-image-before-publish", {
      triggerInput: { ...sourceUpload, sourcePath: "images/hero.png" },
    });

    // The mock answers Yes at 0.9, above the 0.8 threshold.
    expect(ran).toContain("notify_slack");
    expect(ran).not.toContain("notify_slack_2");
    expect(ran).not.toContain("notify_slack_3");
    const decide = executed.find((node) => node.id === "decide")?.config as {
      inputs: { value: string }[];
    };
    expect(decide.inputs[0]?.value).toBe("file_1");
  });
});
