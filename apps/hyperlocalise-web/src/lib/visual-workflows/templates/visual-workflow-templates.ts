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
import { createDefaultConfig } from "../catalog/node-catalog";
import type {
  CanonicalVisualWorkflowNode,
  VisualCatalogType,
  VisualNodeConfig,
  VisualWorkScope,
  VisualWorkflowV3Definition,
  VisualWorkflowV3Edge,
} from "../schema/types";
import { VISUAL_WORKFLOW_SCHEMA_V3_VERSION } from "../schema/types";

/**
 * Starting points for common localisation workflows. A template fills in everything with one
 * obvious value and leaves what only the person can choose (the project, Slack channel and who
 * does the work) empty, so the editor's issue list walks them through it before they publish.
 */
/** Listed in the order the new automation page shows them; the recommended template comes first. */
export const VISUAL_WORKFLOW_TEMPLATE_IDS = [
  "ai-translate-qa-gate",
  "ai-translate-on-upload",
  "mtpe-on-upload",
  "tep-on-upload",
  "two-step-review-on-upload",
  "review-done-qa",
  "route-by-content-type",
  "approve-image-before-publish",
  "translate-in-tms",
  "late-tms-jobs",
] as const;

/** Templates that need an external TMS, for a workspace that can connect one. */
export const TMS_VISUAL_WORKFLOW_TEMPLATE_IDS: ReadonlySet<string> = new Set([
  "translate-in-tms",
  "late-tms-jobs",
]);

export type VisualWorkflowTemplateId = (typeof VISUAL_WORKFLOW_TEMPLATE_IDS)[number];

/**
 * The template teams should start from: AI translation where QA, the quality estimate or a
 * regulated content domain decides when people review, rather than shipping unreviewed work.
 */
export const RECOMMENDED_VISUAL_WORKFLOW_TEMPLATE_ID: VisualWorkflowTemplateId =
  "ai-translate-qa-gate";

export type VisualWorkflowTemplateOptions = {
  /** Fills the trigger's project when the person starts from a project's page. */
  projectId?: string;
};

const COLUMN_WIDTH = 320;
const ROW_HEIGHT = 180;
const WAIT_POLL_INTERVAL_MS = 60_000;
const WAIT_TIMEOUT_MS = 90 * 60_000;
const GATHER_MINUTES = 5;
/** People work on a TMS job for days, so looking twice an hour is often enough. */
const TMS_POLL_INTERVAL_MS = 30 * 60_000;
const TMS_WAIT_DAYS = 30;
const TMS_JOB_DUE_IN_DAYS = 5;

type TemplateNode = {
  id: string;
  type: VisualCatalogType;
  config?: Partial<VisualNodeConfig>;
  bodyNodeIds?: string[];
  /** Grid cell on the canvas: column left to right, row top to bottom. */
  at: [column: number, row: number];
};

type TemplateEdge = [source: string, target: string, sourcePortId?: string];

function buildDefinition(
  name: string,
  nodes: readonly TemplateNode[],
  edges: readonly TemplateEdge[],
): VisualWorkflowV3Definition {
  const positions: VisualWorkflowV3Definition["editor"]["positions"] = {};
  const canonicalNodes: CanonicalVisualWorkflowNode[] = nodes.map((node) => {
    positions[node.id] = {
      x: 40 + node.at[0] * COLUMN_WIDTH,
      y: 160 + node.at[1] * ROW_HEIGHT,
    };
    return {
      id: node.id,
      type: node.type,
      config: { ...createDefaultConfig(node.type), ...node.config } as VisualNodeConfig,
      ...(node.bodyNodeIds ? { bodyNodeIds: node.bodyNodeIds } : {}),
    };
  });
  const canonicalEdges: VisualWorkflowV3Edge[] = edges.map(([source, target, sourcePortId]) => ({
    id: `${source}-${sourcePortId ?? "success"}-${target}`,
    kind: "execution",
    source,
    target,
    sourcePortId: sourcePortId ?? "success",
    targetPortId: "input",
  }));

  return {
    schemaVersion: VISUAL_WORKFLOW_SCHEMA_V3_VERSION,
    name,
    nodes: canonicalNodes,
    edges: canonicalEdges,
    editor: { positions },
  };
}

const POST_EDIT_DUE_IN_HOURS = 48;
const TEP_STEP_DUE_IN_HOURS = 72;
const REVIEW_STEP_DUE_IN_HOURS = 72;
const QA_FIX_DUE_IN_HOURS = 24;
const QA_GATE_REVIEW_DUE_IN_HOURS = 48;

function sourceUploadTrigger(options: VisualWorkflowTemplateOptions): TemplateNode {
  return {
    id: "trigger",
    type: "trigger.source_upload",
    config: options.projectId ? { projectId: options.projectId } : {},
    at: [0, 0],
  };
}

function notifySlack(id: string, message: string, at: TemplateNode["at"]): TemplateNode {
  // The channel is the person's to pick; publish lists it until they do.
  // Runs close together (a sync of many files in a per-file workflow) post one message.
  return {
    id,
    type: "action.notify_slack",
    config: { channelId: "", message, send: { mode: "gather", minutes: GATHER_MINUTES } },
    at,
  };
}

/** Run QA on the file and languages of one job, the work this run produced or reviewed. */
function runQaForJob(jobId: string, at: TemplateNode["at"]): TemplateNode {
  return {
    id: "run_qa",
    type: "action.run_qa",
    config: { projectId: "{{ trigger.projectId }}", jobId },
    at,
  };
}

/** Translate each new source file with AI, wait for it, run QA on it and report the result. */
function aiTranslateOnUpload(options: VisualWorkflowTemplateOptions) {
  return buildDefinition(
    "AI translation on upload",
    [
      sourceUploadTrigger(options),
      {
        id: "machine_translate",
        type: "action.machine_translate",
        config: {
          projectId: "{{ trigger.projectId }}",
          sourceFileId: "{{ trigger.sourceFileId }}",
          targetLocales: "",
          useTranslationMemory: true,
        },
        at: [1, 0],
      },
      {
        id: "check_progress",
        type: "action.check_progress",
        config: {
          projectId: "{{ trigger.projectId }}",
          sourceFileId: "{{ trigger.sourceFileId }}",
          jobId: "{{ nodes.machine_translate.jobId }}",
        },
        at: [2, 0],
      },
      {
        id: "wait",
        type: "flow.wait",
        config: {
          mode: "condition",
          condition: "{{ nodes.check_progress.jobFinished }}",
          pollingIntervalMs: WAIT_POLL_INTERVAL_MS,
          timeoutMs: WAIT_TIMEOUT_MS,
        },
        at: [3, 0],
      },
      runQaForJob("{{ nodes.machine_translate.jobId }}", [4, 0]),
      {
        id: "if",
        type: "logic.if",
        config: { condition: "{{ nodes.run_qa.passed }}" },
        at: [5, 0],
      },
      notifySlack(
        "notify_slack",
        "{{ trigger.sourcePath }} is translated with AI and passed QA ({{ nodes.run_qa.warningCount }} warnings).",
        [6, 0],
      ),
      notifySlack(
        "notify_slack_2",
        "{{ trigger.sourcePath }} is translated with AI, but QA found {{ nodes.run_qa.errorCount }} errors. Review them on the project's QA tab.",
        [6, 1],
      ),
      notifySlack(
        "notify_slack_3",
        "The AI translation of {{ trigger.sourcePath }} did not finish within 90 minutes.",
        [4, 2],
      ),
    ],
    [
      ["trigger", "machine_translate"],
      ["machine_translate", "check_progress"],
      ["check_progress", "wait"],
      ["wait", "run_qa", "completed"],
      ["wait", "notify_slack_3", "timed_out"],
      ["run_qa", "if"],
      ["if", "notify_slack", "true"],
      ["if", "notify_slack_2", "false"],
    ],
  );
}

/** A trigger that starts one run for everything a sync or upload brought, not one for each file. */
function sourceBatchTrigger(options: VisualWorkflowTemplateOptions): TemplateNode {
  return {
    id: "trigger",
    type: "trigger.source_upload",
    config: {
      ...(options.projectId ? { projectId: options.projectId } : {}),
      startRun: "batch",
      skipUnchanged: true,
    },
    at: [0, 0],
  };
}

/** Every file of the run, in every language of the project. */
const ARRIVED_FILES: VisualWorkScope = {
  files: { mode: "trigger" },
  languages: { mode: "project" },
  strings: { state: "all" },
};

/** One line for each task: its language and how many files it covers. */
const TASK_LINES =
  "{{#each nodes.create_task.tasks limit=10}}• {{ item.language }}: {{ item.fileCount }} files{{/each}}";

/**
 * Translate what a sync or upload brought with AI, then give each language to a post-editor. Four
 * steps in a line: the files, languages and people are settings of the steps, not branches.
 */
function mtpeOnUpload(options: VisualWorkflowTemplateOptions) {
  return buildDefinition(
    "MTPE: AI translation, then post-edit",
    [
      sourceBatchTrigger(options),
      {
        id: "machine_translate",
        type: "action.machine_translate",
        config: {
          projectId: "{{ trigger.projectId }}",
          sourceFileId: "",
          targetLocales: "",
          useTranslationMemory: true,
          scope: ARRIVED_FILES,
        },
        at: [1, 0],
      },
      {
        id: "create_task",
        type: "action.create_task",
        config: {
          projectId: "{{ trigger.projectId }}",
          sourceFileId: "",
          targetLocales: "",
          scope: ARRIVED_FILES,
          split: "language",
          step: "edit",
          assigneeWorkosUserId: "",
          // The person says who post-edits which languages before publishing.
          assignmentMode: "rules",
          rules: [],
          fallbackAssigneeIds: [],
          title: "",
          afterJobId: "{{ nodes.machine_translate.jobIds }}",
          dueInHours: POST_EDIT_DUE_IN_HOURS,
        },
        at: [2, 0],
      },
      notifySlack(
        "notify_slack",
        `{{ trigger.count }} files are being translated with AI. {{ nodes.create_task.count }} post-edit jobs open when it is done:\n${TASK_LINES}`,
        [3, 0],
      ),
    ],
    [
      ["trigger", "machine_translate"],
      ["machine_translate", "create_task"],
      ["create_task", "notify_slack"],
    ],
  );
}

type ChainStep = Pick<
  Extract<VisualNodeConfig, { kind: "action.create_task" }>,
  "step" | "title" | "dueInHours" | "differentReviewer"
>;

/**
 * One task per language for each step, each opening when the one before it, for the same file and
 * language, is done. Each task goes to a team, and the first of them to claim it does it.
 */
function claimTaskChain(
  steps: readonly ChainStep[],
  { afterJobId, column }: { afterJobId: string; column: number },
): TemplateNode[] {
  const idOf = (index: number) => (index === 0 ? "create_task" : `create_task_${index + 1}`);
  return steps.map((step, index) => ({
    id: idOf(index),
    type: "action.create_task",
    config: {
      projectId: "{{ trigger.projectId }}",
      sourceFileId: "",
      targetLocales: "",
      scope: ARRIVED_FILES,
      split: "language",
      assigneeWorkosUserId: "",
      assignmentMode: "claim",
      // The person picks the team before publishing.
      assignTo: [{ id: "team", kind: "team", value: "" }],
      ...step,
      afterJobId: index === 0 ? afterJobId : `{{ nodes.${idOf(index - 1)}.jobIds }}`,
    },
    at: [column + index, 0],
  }));
}

/**
 * Translate, edit and proofread what a sync or upload brought, with people. Five steps in a line.
 * The editor and the proofreader are never whoever had the task before.
 */
function tepOnUpload(options: VisualWorkflowTemplateOptions) {
  return buildDefinition(
    "TEP: translate, edit, proofread",
    [
      sourceBatchTrigger(options),
      ...claimTaskChain(
        [
          { step: "translate", title: "", dueInHours: TEP_STEP_DUE_IN_HOURS },
          // The editor is not the translator; the proofreader is neither of them.
          {
            step: "edit",
            title: "",
            dueInHours: TEP_STEP_DUE_IN_HOURS,
            differentReviewer: "previous",
          },
          {
            step: "proofread",
            title: "",
            dueInHours: TEP_STEP_DUE_IN_HOURS,
            differentReviewer: "all_earlier",
          },
        ],
        { afterJobId: "", column: 1 },
      ),
      notifySlack(
        "notify_slack",
        `{{ trigger.count }} files are ready for translation. Translate, edit and proofread jobs are open to claim:\n${TASK_LINES}`,
        [4, 0],
      ),
    ],
    [
      ["trigger", "create_task"],
      ["create_task", "create_task_2"],
      ["create_task_2", "create_task_3"],
      ["create_task_3", "notify_slack"],
    ],
  );
}

/**
 * Translate what a sync or upload brought with AI, then have two different people review each
 * language, one after the other, as medical device rules ask. Five steps in a line. Both reviews
 * are proofread tasks, so their titles tell them apart.
 */
function twoStepReviewOnUpload(options: VisualWorkflowTemplateOptions) {
  return buildDefinition(
    "Two-step review: AI translation, then two reviewers",
    [
      sourceBatchTrigger(options),
      {
        id: "machine_translate",
        type: "action.machine_translate",
        config: {
          projectId: "{{ trigger.projectId }}",
          sourceFileId: "",
          targetLocales: "",
          useTranslationMemory: true,
          scope: ARRIVED_FILES,
        },
        at: [1, 0],
      },
      ...claimTaskChain(
        [
          { step: "proofread", title: "First review", dueInHours: REVIEW_STEP_DUE_IN_HOURS },
          // Counted from when both tasks are made, so the second reviewer has as long as the first.
          {
            step: "proofread",
            title: "Second review",
            dueInHours: 2 * REVIEW_STEP_DUE_IN_HOURS,
            differentReviewer: "all_earlier",
          },
        ],
        {
          afterJobId: "{{ nodes.machine_translate.jobIds }}",
          column: 2,
        },
      ),
      notifySlack(
        "notify_slack",
        `{{ trigger.count }} files are being translated with AI. Two people then review each language, one after the other:\n${TASK_LINES}`,
        [4, 0],
      ),
    ],
    [
      ["trigger", "machine_translate"],
      ["machine_translate", "create_task"],
      ["create_task", "create_task_2"],
      ["create_task_2", "notify_slack"],
    ],
  );
}

/**
 * When a post-edit or proofread task is marked done, run QA on its file and languages. Passing
 * work is announced. Failing work goes back to the same person as a new post-edit task; when they
 * mark it done, this workflow runs again, until QA passes.
 */
function reviewDoneQa(options: VisualWorkflowTemplateOptions) {
  return buildDefinition(
    "Review done: QA, then fix or deliver",
    [
      {
        id: "trigger",
        type: "trigger.job_changed",
        config: {
          ...(options.projectId ? { projectId: options.projectId } : {}),
          eventTypes: ["job.status_changed"],
          jobKinds: ["post_edit", "proofread"],
          toStatuses: ["succeeded"],
        },
        at: [0, 0],
      },
      runQaForJob("{{ trigger.jobId }}", [1, 0]),
      {
        id: "if",
        type: "logic.if",
        config: { condition: "{{ nodes.run_qa.passed }}" },
        at: [2, 0],
      },
      notifySlack(
        "notify_slack",
        "A review job is done and its translations passed QA ({{ nodes.run_qa.warningCount }} warnings). They are ready to ship.",
        [3, 0],
      ),
      {
        id: "create_task",
        type: "action.create_task",
        config: {
          projectId: "{{ trigger.projectId }}",
          sourceFileId: "{{ trigger.sourceFileId }}",
          targetLocales: "{{ trigger.targetLocales }}",
          // A task that covered several files comes back as one task, not one per file.
          split: "all",
          step: "edit",
          assigneeWorkosUserId: "{{ trigger.assigneeId }}",
          title: "Fix {{ nodes.run_qa.errorCount }} QA errors",
          dueInHours: QA_FIX_DUE_IN_HOURS,
        },
        at: [3, 1],
      },
      notifySlack(
        "notify_slack_2",
        "QA found {{ nodes.run_qa.errorCount }} errors in a finished review job. It went back to the reviewer to fix.",
        [4, 1],
      ),
    ],
    [
      ["trigger", "run_qa"],
      ["run_qa", "if"],
      ["if", "notify_slack", "true"],
      ["if", "create_task", "false"],
      ["create_task", "notify_slack_2"],
    ],
  );
}

/**
 * Translate each new file with AI, then let QA decide whether people need to see it. Work that
 * passes, has no segment the quality estimate flagged, and is not in a domain that always needs
 * review is announced as ready. Anything else gets a review task per language.
 */
function aiTranslateQaGate(options: VisualWorkflowTemplateOptions) {
  return buildDefinition(
    "AI translation with a QA gate: review only when needed",
    [
      sourceUploadTrigger(options),
      {
        id: "machine_translate",
        type: "action.machine_translate",
        config: {
          projectId: "{{ trigger.projectId }}",
          sourceFileId: "{{ trigger.sourceFileId }}",
          targetLocales: "",
          useTranslationMemory: true,
        },
        at: [1, 0],
      },
      {
        id: "check_progress",
        type: "action.check_progress",
        config: {
          projectId: "{{ trigger.projectId }}",
          sourceFileId: "{{ trigger.sourceFileId }}",
          jobId: "{{ nodes.machine_translate.jobId }}",
        },
        at: [2, 0],
      },
      {
        id: "wait",
        type: "flow.wait",
        config: {
          mode: "condition",
          condition: "{{ nodes.check_progress.jobFinished }}",
          pollingIntervalMs: WAIT_POLL_INTERVAL_MS,
          timeoutMs: WAIT_TIMEOUT_MS,
        },
        at: [3, 0],
      },
      runQaForJob("{{ nodes.machine_translate.jobId }}", [4, 0]),
      {
        id: "if",
        type: "logic.if",
        config: { condition: "{{ nodes.run_qa.needsHumanReview }}" },
        at: [5, 0],
      },
      notifySlack(
        "notify_slack",
        "{{ trigger.sourcePath }} is translated with AI and passed the QA gate. It is ready to ship without review.",
        [6, 0],
      ),
      {
        id: "for_each",
        type: "logic.for_each",
        config: { collection: "{{ nodes.run_qa.targetLocales }}" },
        bodyNodeIds: ["pick_assignee", "create_task"],
        at: [6, 1],
      },
      {
        id: "pick_assignee",
        type: "action.pick_assignee",
        config: { locale: "{{ nodes.for_each.item }}", jobType: "edit" },
        at: [7, 2],
      },
      {
        id: "create_task",
        type: "action.create_task",
        config: {
          projectId: "{{ trigger.projectId }}",
          sourceFileId: "{{ trigger.sourceFileId }}",
          targetLocales: "{{ nodes.for_each.item }}",
          step: "edit",
          assigneeWorkosUserId: "{{ nodes.pick_assignee.assigneeId }}",
          title: "Review {{ trigger.fileName }} ({{ nodes.for_each.item }})",
          dueInHours: QA_GATE_REVIEW_DUE_IN_HOURS,
        },
        at: [8, 2],
      },
      notifySlack(
        "notify_slack_2",
        "{{ trigger.sourcePath }} is translated with AI and needs human review ({{ nodes.run_qa.reviewSegmentCount }} segments flagged by the quality estimate, {{ nodes.run_qa.errorCount }} QA errors). Review jobs are assigned for {{ nodes.for_each.count }} languages.",
        [7, 1],
      ),
      notifySlack(
        "notify_slack_3",
        "The AI translation of {{ trigger.sourcePath }} did not finish within 90 minutes.",
        [4, 2],
      ),
    ],
    [
      ["trigger", "machine_translate"],
      ["machine_translate", "check_progress"],
      ["check_progress", "wait"],
      ["wait", "run_qa", "completed"],
      ["wait", "notify_slack_3", "timed_out"],
      ["run_qa", "if"],
      ["if", "for_each", "true"],
      ["if", "notify_slack", "false"],
      ["for_each", "pick_assignee", "each"],
      ["pick_assignee", "create_task"],
      ["for_each", "notify_slack_2", "done"],
    ],
  );
}

/** Fixed ids so a template builds the same definition every time. */
const ROUTE_PATH_INPUT_ID = "8f0c2a4e-5b1d-4c3a-9e7f-1a2b3c4d5e01";
const ROUTE_CONTENT_INPUT_ID = "8f0c2a4e-5b1d-4c3a-9e7f-1a2b3c4d5e02";
const APPROVE_IMAGE_INPUT_ID = "8f0c2a4e-5b1d-4c3a-9e7f-1a2b3c4d5e03";
const DECIDE_THRESHOLD = 0.7;

/**
 * Read each new source file, let a decision model say whether it is UI, marketing or legal
 * copy, and route it: UI goes straight to AI translation, marketing and legal are flagged for
 * the right people, and files the model is unsure about are flagged for a person to sort.
 */
function routeByContentType(options: VisualWorkflowTemplateOptions) {
  return buildDefinition(
    "Route source files by content type",
    [
      sourceUploadTrigger(options),
      {
        id: "file_read",
        type: "action.file_read",
        config: { fileId: "{{ trigger.sourceFileId }}", encoding: "utf-8" },
        at: [1, 0],
      },
      {
        id: "decide",
        type: "ai.decide",
        config: {
          inputs: [
            {
              id: ROUTE_PATH_INPUT_ID,
              name: "File path",
              type: "text",
              value: "{{ trigger.sourcePath }}",
            },
            {
              id: ROUTE_CONTENT_INPUT_ID,
              name: "Source strings",
              type: "text",
              value: "{{ nodes.file_read.content }}",
            },
          ],
          questions: [
            {
              id: "content_type",
              type: "choice",
              instructions:
                "What kind of copy are the source strings? Use the file path and the strings themselves.",
              options: [
                {
                  id: "ui",
                  description:
                    "Product interface text: buttons, labels, menus, errors and short system messages.",
                  threshold: DECIDE_THRESHOLD,
                },
                {
                  id: "marketing",
                  description:
                    "Marketing copy: headlines, campaigns, landing pages and emails meant to persuade.",
                  threshold: DECIDE_THRESHOLD,
                },
                {
                  id: "legal",
                  description:
                    "Legal text: terms, privacy policies, consent, disclaimers and contracts.",
                  threshold: DECIDE_THRESHOLD,
                },
              ],
            },
          ],
          branchOn: "content_type",
        },
        at: [2, 0],
      },
      {
        id: "machine_translate",
        type: "action.machine_translate",
        config: {
          projectId: "{{ trigger.projectId }}",
          sourceFileId: "{{ trigger.sourceFileId }}",
          targetLocales: "",
          useTranslationMemory: true,
        },
        at: [3, 0],
      },
      notifySlack(
        "notify_slack",
        "{{ trigger.sourcePath }} is marketing copy. Brief a transcreator before it is translated.",
        [3, 1],
      ),
      notifySlack(
        "notify_slack_2",
        "{{ trigger.sourcePath }} is legal text. Send it to the legal translation vendor.",
        [3, 2],
      ),
      notifySlack(
        "notify_slack_3",
        "Could not tell what kind of copy {{ trigger.sourcePath }} is. Decide how to translate it.",
        [3, 3],
      ),
    ],
    [
      ["trigger", "file_read"],
      ["file_read", "decide"],
      ["decide", "machine_translate", "ui"],
      ["decide", "notify_slack", "marketing"],
      ["decide", "notify_slack_2", "legal"],
      ["decide", "notify_slack_3", "uncertain"],
    ],
  );
}

/**
 * Check each new image before it ships: a decision model looks at it and says whether it is
 * ready, and only a confident Yes is reported as approved. Image inputs need the workspace's
 * image and video inputs turned on.
 */
function approveImageBeforePublish(options: VisualWorkflowTemplateOptions) {
  return buildDefinition(
    "Approve images before publish",
    [
      sourceUploadTrigger(options),
      {
        id: "decide",
        type: "ai.decide",
        config: {
          inputs: [
            {
              id: APPROVE_IMAGE_INPUT_ID,
              name: "Image",
              type: "media",
              value: "{{ trigger.sourceFileId }}",
            },
          ],
          questions: [
            {
              id: "approved",
              type: "boolean",
              instructions: "Is this image ready to publish?",
              trueCriteria:
                "All text is legible, spelled correctly and fits its space; nothing is cut off or overlapping; no placeholder or untranslated text remains.",
              falseCriteria:
                "Any text is clipped, overlapping, misspelled, unreadable, still a placeholder, or in the wrong language.",
              yesThreshold: 0.8,
              noThreshold: 0.8,
            },
          ],
          branchOn: "approved",
        },
        at: [1, 0],
      },
      notifySlack("notify_slack", "{{ trigger.sourcePath }} passed the image check.", [2, 0]),
      notifySlack(
        "notify_slack_2",
        "{{ trigger.sourcePath }} failed the image check. Fix it before it is published.",
        [2, 1],
      ),
      notifySlack(
        "notify_slack_3",
        "The image check is unsure about {{ trigger.sourcePath }}. Look at it before it is published.",
        [2, 2],
      ),
    ],
    [
      ["trigger", "decide"],
      ["decide", "notify_slack", "yes"],
      ["decide", "notify_slack_2", "no"],
      ["decide", "notify_slack_3", "uncertain"],
    ],
  );
}

/**
 * Send each new source file to the team's TMS, wait until its people are done, and bring the
 * translations back for review. The TMS and its project are the person's to pick.
 */
function translateInTms(options: VisualWorkflowTemplateOptions) {
  return buildDefinition(
    "Translate in your TMS",
    [
      sourceUploadTrigger(options),
      {
        id: "tms_create_job",
        type: "action.tms_create_job",
        config: {
          sourceFileId: "{{ trigger.sourceFileId }}",
          languageIds: "",
          title: "{{ trigger.fileName }}",
          dueAt: `+${TMS_JOB_DUE_IN_DAYS}d`,
        },
        at: [1, 0],
      },
      {
        id: "tms_check_progress",
        type: "action.tms_check_progress",
        config: { jobIds: "{{ nodes.tms_create_job.jobIds }}" },
        at: [2, 0],
      },
      {
        id: "wait",
        type: "flow.wait",
        config: {
          mode: "condition",
          condition: "{{ nodes.tms_check_progress.jobsEnded }}",
          pollingIntervalMs: TMS_POLL_INTERVAL_MS,
          timeoutMs: TMS_WAIT_DAYS * 24 * 60 * 60_000,
        },
        at: [3, 0],
      },
      {
        id: "if",
        type: "logic.if",
        config: { condition: "{{ nodes.tms_check_progress.jobsDone }}" },
        at: [4, 0],
      },
      {
        id: "tms_get_translations",
        type: "action.tms_get_translations",
        config: {
          jobIds: "{{ nodes.tms_create_job.jobIds }}",
          sourceFileId: "{{ trigger.sourceFileId }}",
          languageIds: "",
          importMode: "needs_review",
        },
        at: [5, 0],
      },
      {
        id: "run_qa",
        type: "action.run_qa",
        config: {
          projectId: "{{ trigger.projectId }}",
          sourceFileId: "{{ trigger.sourceFileId }}",
          targetLocales: "{{ nodes.tms_get_translations.targetLocales }}",
        },
        at: [6, 0],
      },
      notifySlack(
        "notify_slack",
        "{{ trigger.sourcePath }} is back from the TMS and ready for review. {{ nodes.tms_get_translations.importedCount }} translations were imported, and QA found {{ nodes.run_qa.errorCount }} errors.",
        [7, 0],
      ),
      notifySlack(
        "notify_slack_2",
        "The TMS job for {{ trigger.sourcePath }} was cancelled, so no translations were imported.",
        [5, 1],
      ),
      notifySlack(
        "notify_slack_3",
        `The TMS job for {{ trigger.sourcePath }} is still open after ${TMS_WAIT_DAYS} days. This workflow no longer waits for it.`,
        [4, 2],
      ),
    ],
    [
      ["trigger", "tms_create_job"],
      ["tms_create_job", "tms_check_progress"],
      ["tms_check_progress", "wait"],
      ["wait", "if", "completed"],
      ["wait", "notify_slack_3", "timed_out"],
      ["if", "tms_get_translations", "true"],
      ["if", "notify_slack_2", "false"],
      ["tms_get_translations", "run_qa"],
      ["run_qa", "notify_slack"],
    ],
  );
}

/** Look over the open jobs of a TMS project each morning, and list the late ones, if any. */
function lateTmsJobs() {
  return buildDefinition(
    "Remind about late TMS jobs",
    [
      { id: "trigger", type: "trigger.scheduled", at: [0, 0] },
      { id: "tms_check_progress", type: "action.tms_check_progress", at: [1, 0] },
      {
        id: "if",
        type: "logic.if",
        config: { condition: "{{ nodes.tms_check_progress.lateCount }} > 0" },
        at: [2, 0],
      },
      notifySlack(
        "notify_slack",
        "Late jobs in the TMS: {{ nodes.tms_check_progress.lateCount }}\n{{#each nodes.tms_check_progress.lateJobs limit=10}}• {{ item.title }} ({{ item.languages }}), days late: {{ item.daysLate }}{{/each}}",
        [3, 0],
      ),
    ],
    [
      ["trigger", "tms_check_progress"],
      ["tms_check_progress", "if"],
      ["if", "notify_slack", "true"],
    ],
  );
}

const TEMPLATE_BUILDERS: Record<
  VisualWorkflowTemplateId,
  (options: VisualWorkflowTemplateOptions) => VisualWorkflowV3Definition
> = {
  "ai-translate-on-upload": aiTranslateOnUpload,
  "mtpe-on-upload": mtpeOnUpload,
  "tep-on-upload": tepOnUpload,
  "two-step-review-on-upload": twoStepReviewOnUpload,
  "review-done-qa": reviewDoneQa,
  "ai-translate-qa-gate": aiTranslateQaGate,
  "route-by-content-type": routeByContentType,
  "approve-image-before-publish": approveImageBeforePublish,
  "translate-in-tms": translateInTms,
  "late-tms-jobs": lateTmsJobs,
};

export function buildVisualWorkflowTemplate(
  id: VisualWorkflowTemplateId,
  options: VisualWorkflowTemplateOptions = {},
): VisualWorkflowV3Definition {
  return TEMPLATE_BUILDERS[id](options);
}
