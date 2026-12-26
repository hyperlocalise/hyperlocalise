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
import { findVisualDecideBranchQuestion, visualDecideAnswerOutputs } from "../schema/decide-config";
import type {
  CanonicalVisualWorkflowNode,
  VisualCatalogType,
  WorkflowValueType,
  WorkflowOutputField,
} from "../schema/types";
export type WorkflowInputField = { name: string; type: WorkflowValueType; required?: boolean };
export type NodeContract = {
  inputs: WorkflowInputField[];
  outputs: WorkflowOutputField[];
  mock: Record<string, unknown>;
};
const field = (
  name: string,
  type: WorkflowValueType = "string",
  required = true,
): WorkflowInputField => ({ name, type, required });
const output = (
  path: string,
  type: WorkflowValueType = "string",
  optional = false,
): WorkflowOutputField => ({ path, type, optional });
/** Sample `work` of a step with a scope: what it resolved its files, languages and strings to. */
const MOCK_WORK = {
  branch: "main",
  files: [
    { sourceFileId: "file_mock_1", path: "locales/home.json", name: "home.json" },
    { sourceFileId: "file_mock_2", path: "locales/checkout.json", name: "checkout.json" },
  ],
  languages: ["fr-FR", "de-DE"],
  counts: { files: 2, languages: 2, strings: 40, words: 320 },
};
const trigger: NodeContract = { inputs: [], outputs: [output("triggeredAt")], mock: {} };
export const NODE_CONTRACTS: Record<VisualCatalogType, NodeContract> = {
  "trigger.manual": trigger,
  "trigger.scheduled": { ...trigger, outputs: [...trigger.outputs, output("scheduledRunAt")] },
  "trigger.github": {
    ...trigger,
    outputs: [
      ...trigger.outputs,
      ...["githubDeliveryId", "pushBranch", "commitBefore", "commitAfter"].map((name) =>
        output(name),
      ),
      ...["githubEvent", "githubAction", "pullRequestUrl", "baseBranch", "headBranch"].map((name) =>
        output(name, "string", true),
      ),
      output("pullRequestNumber", "number", true),
    ],
  },
  "trigger.source_upload": {
    ...trigger,
    outputs: [
      ...trigger.outputs,
      output("projectId"),
      output("sourceFileId"),
      // Optional: runs started before these were added carry only the project and file.
      ...["sourcePath", "fileName", "fileExtension", "branchName", "sourceLocale"].map((name) =>
        output(name, "string", true),
      ),
      output("isNewFile", "boolean", true),
      output("targetLocales", "array", true),
      // Every file of the sync or upload the run is for; one file when a run starts per file.
      output("files", "array", true),
      ...["count", "newCount", "changedCount"].map((name) => output(name, "number", true)),
      output("batch", "object", true),
      output("failedFiles", "array", true),
    ],
    mock: {
      projectId: "proj_mock",
      batch: {
        id: "batch_mock",
        source: "content_sync",
        commit: "4f2a9c1",
        branch: "main",
        startRun: "batch",
        claimId: null,
      },
      files: [
        {
          sourceFileId: "file_mock",
          sourceFileVersionId: "version_mock",
          repositorySourceFileId: "source_file_mock",
          path: "locales/en/app.json",
          name: "app.json",
          extension: "json",
          isNew: true,
        },
        {
          sourceFileId: "file_mock_2",
          sourceFileVersionId: "version_mock_2",
          repositorySourceFileId: "source_file_mock_2",
          path: "locales/en/checkout.json",
          name: "checkout.json",
          extension: "json",
          isNew: false,
        },
      ],
      count: 2,
      newCount: 1,
      changedCount: 1,
      failedFiles: [],
      sourceFileId: "file_mock",
      sourcePath: "locales/en/app.json",
      fileName: "app.json",
      fileExtension: "json",
      branchName: "main",
      isNewFile: true,
      sourceLocale: "en-US",
      targetLocales: ["fr-FR", "de-DE"],
    },
  },
  "trigger.webhook": {
    ...trigger,
    outputs: [
      ...trigger.outputs,
      output("body", "unknown"),
      output("query", "object"),
      output("deliveryId"),
    ],
    mock: {
      body: { event: "job.completed", projectId: "proj_mock", jobId: "job_mock" },
      query: {},
      deliveryId: "delivery_mock",
    },
  },
  "trigger.job_changed": {
    ...trigger,
    outputs: [
      ...trigger.outputs,
      ...["eventId", "eventType", "jobId", "jobKind", "status"].map((name) => output(name)),
      ...[
        "projectId",
        "previousStatus",
        "assigneeType",
        "taskStep",
        "sourceFileId",
        "branchName",
        "assigneeId",
        "dueAt",
      ].map((name) => output(name, "string", true)),
      output("targetLocales", "array", true),
      // Set for a job on chosen strings, such as a task that covers every file of a sync.
      output("files", "array", true),
    ],
    mock: {
      eventId: "00000000-0000-4000-8000-000000000000",
      eventType: "job.status_changed",
      jobId: "job_mock",
      jobKind: "proofread",
      status: "succeeded",
      previousStatus: "waiting_for_review",
      projectId: "proj_mock",
      assigneeType: "user",
      taskStep: "edit",
      sourceFileId: "file_mock",
      targetLocales: ["fr-FR"],
      assigneeId: "user_mock",
      dueAt: "2026-05-01T17:00:00.000Z",
    },
  },
  "action.http": {
    inputs: [field("url"), field("body", "unknown", false)],
    outputs: [
      output("status", "number"),
      output("ok", "boolean"),
      output("headers", "object"),
      output("body"),
      output("json", "unknown", true),
    ],
    mock: { status: 200, ok: true, headers: {}, body: '{"items":[]}', json: { items: [] } },
  },
  "action.content_sync": {
    inputs: [
      field("projectId"),
      field("connectionId"),
      field("resourceKey"),
      field("projectFolder"),
    ],
    outputs: [output("pulled", "object"), output("pushed", "object")],
    // The fields every provider returns; GitLab adds `unmatched`, `translationFiles`,
    // `commitSha` and per-file `files` with `clashes` and `missingKeys` to `pulled`, and
    // `sourceWritten`, `heldBack`, `listsHeldBack`, `unsupported`, `unreadable`, `conflicts`,
    // `pullRequestUrl` and `error` to `pushed`.
    mock: {
      pulled: { uploaded: 1, skipped: 0, failed: 0 },
      pushed: { written: 1 },
    },
  },
  "action.create_pull_request": {
    inputs: [
      field("connectionId"),
      field("repositoryId"),
      field("repositoryFullName"),
      field("headRef"),
      field("baseRef"),
      field("changeReference"),
      field("title"),
      field("description", "string", false),
      field("draft", "boolean", false),
      field("reviewers", "array", false),
      field("labels", "array", false),
    ],
    outputs: [
      output("provider"),
      output("pullRequestId"),
      output("number", "number"),
      output("url"),
      output("state"),
      output("draft", "boolean"),
      output("headRef"),
      output("headRevision"),
      output("baseRef"),
      output("baseRevision"),
      output("repositoryId"),
      output("createdAt"),
      output("updatedAt"),
      output("existing", "boolean"),
    ],
    mock: {
      provider: "github",
      pullRequestId: "PR_mock",
      number: 42,
      url: "https://github.com/acme/web/pull/42",
      state: "open",
      draft: false,
      headRef: "hyperlocalise/changes",
      headRevision: "0123456789abcdef",
      baseRef: "main",
      baseRevision: "fedcba9876543210",
      repositoryId: "repo_mock",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      existing: false,
    },
  },
  "action.notify_slack": {
    inputs: [field("channelId"), field("message")],
    outputs: [
      output("sent", "boolean"),
      output("channelId"),
      // Set when the step holds its message to send with other runs (`send`).
      output("queued", "boolean", true),
      output("dueAt", "string", true),
      // Set when the message went out as a reply in the run's thread.
      output("threadTs", "string", true),
    ],
    mock: { sent: true, channelId: "mock-channel" },
  },
  "action.notify_email": {
    inputs: [field("from"), field("recipients"), field("subject"), field("message")],
    outputs: [
      output("sent", "boolean"),
      output("recipientCount", "number"),
      // Set when the step holds its message to send with other runs (`send`).
      output("queued", "boolean", true),
      output("dueAt", "string", true),
    ],
    mock: { sent: true, recipientCount: 1 },
  },
  "action.create_issue": {
    inputs: [field("destination"), field("title"), field("description", "string", false)],
    outputs: [
      output("identifier"),
      output("url"),
      // Set on the error branch, so that a later step can say why there is no issue.
      output("error", "object", true),
    ],
    mock: { identifier: "LOC-42", url: "https://linear.app/acme/issue/LOC-42" },
  },
  "action.machine_translate": {
    inputs: [field("projectId"), field("sourceFileId"), field("targetLocales", "unknown", false)],
    outputs: [
      output("jobId"),
      output("status"),
      output("targetLocales", "array"),
      // Given by a step with a scope, which may make several jobs.
      output("work", "object", true),
      output("jobs", "array", true),
      output("jobIds", "array", true),
      output("count", "number", true),
      output("fileCount", "number", true),
      output("stringCount", "number", true),
    ],
    mock: {
      jobId: "job_mock",
      status: "queued",
      targetLocales: ["fr-FR", "de-DE"],
      work: MOCK_WORK,
      jobs: [{ jobId: "job_mock", languages: ["fr-FR", "de-DE"], fileCount: 2 }],
      jobIds: ["job_mock"],
      count: 1,
      fileCount: 2,
      stringCount: 40,
    },
  },
  "action.create_translation_job": {
    inputs: [
      field("projectId"),
      field("sourceText", "string", false),
      field("sourceFileId", "string", false),
      field("sourceLocale"),
      field("targetLocales", "array"),
      field("instructions", "string", false),
      field("contextOverrides", "object", false),
    ],
    outputs: [
      output("jobId"),
      output("status"),
      output("targetLocales", "array"),
      output("createdAt"),
    ],
    mock: {
      jobId: "job_mock_translation",
      status: "queued",
      targetLocales: ["fr-FR", "de-DE"],
      createdAt: "2026-01-01T00:00:00.000Z",
    },
  },
  "action.create_task": {
    inputs: [
      field("projectId"),
      field("sourceFileId"),
      field("targetLocales", "unknown", false),
      field("assigneeWorkosUserId", "string", false),
      field("title", "string", false),
      field("dueAt", "string", false),
      field("afterJobId", "string", false),
      field("excludeAssigneeIds", "unknown", false),
    ],
    outputs: [
      output("jobId"),
      output("step"),
      output("assigned", "boolean"),
      output("claimable", "boolean", true),
      output("targetLocales", "array"),
      output("dueAt", "string", true),
      // Given by a step with a scope, which makes one task per language, file or both.
      output("work", "object", true),
      output("tasks", "array", true),
      output("jobIds", "array", true),
      output("count", "number", true),
    ],
    mock: {
      jobId: "job_mock_task",
      step: "edit",
      assigned: true,
      targetLocales: ["fr-FR"],
      dueAt: "2026-05-01T17:00:00.000Z",
      work: MOCK_WORK,
      tasks: [
        {
          jobId: "job_mock_task",
          jobIds: ["job_mock_task"],
          language: "fr-FR",
          languages: ["fr-FR"],
          fileCount: 2,
          fileNames: ["home.json", "checkout.json"],
          assigneeId: "user_mock",
          assigneeName: "Camille Martin",
          dueAt: "2026-05-01T17:00:00.000Z",
          step: "edit",
        },
      ],
      jobIds: ["job_mock_task"],
      count: 1,
    },
  },
  "action.apply_job_template": {
    inputs: [
      field("projectId"),
      field("sourceFileId", "unknown"),
      field("targetLocales", "unknown", false),
      field("afterJobId", "string", false),
      field("dueAt", "string", false),
    ],
    outputs: [
      // One per file and language: its jobs in order.
      output("chains", "array"),
      output("firstJobIds", "array"),
      output("lastJobIds", "array"),
      output("jobCount", "number"),
      output("templateRevision", "number"),
      output("work", "object", true),
    ],
    // A template of two steps, post-edit then proofread, applied to one file in one language.
    mock: {
      chains: [
        {
          chainId: "chain_mock",
          sourceFileId: "file_mock_1",
          targetLocale: "fr-FR",
          jobIds: ["job_mock_post_edit", "job_mock_proofread"],
          jobs: [
            { jobId: "job_mock_post_edit", stepId: "pe", status: "queued" },
            { jobId: "job_mock_proofread", stepId: "pr", status: "queued" },
          ],
        },
      ],
      firstJobIds: ["job_mock_post_edit"],
      lastJobIds: ["job_mock_proofread"],
      jobCount: 2,
      templateRevision: 1,
      work: MOCK_WORK,
    },
  },
  "action.check_progress": {
    inputs: [
      field("projectId"),
      field("sourceFileId", "string", false),
      field("targetLocales", "unknown", false),
      field("jobId", "string", false),
    ],
    outputs: [
      output("total", "number"),
      output("untranslated", "number"),
      output("needsReview", "number"),
      output("approved", "number"),
      output("rejected", "number"),
      output("translatedPercent", "number"),
      output("approvedPercent", "number"),
      output("isTranslated", "boolean"),
      output("isApproved", "boolean"),
      output("jobStatus", "string", true),
      output("jobFinished", "boolean", true),
      // Given by a step with a scope.
      output("work", "object", true),
    ],
    mock: {
      total: 40,
      untranslated: 0,
      needsReview: 0,
      approved: 40,
      rejected: 0,
      translatedPercent: 100,
      approvedPercent: 100,
      isTranslated: true,
      isApproved: true,
      jobStatus: "succeeded",
      jobFinished: true,
    },
  },
  "action.run_qa": {
    inputs: [
      field("projectId"),
      field("sourceFileId", "string", false),
      field("targetLocales", "array", false),
      field("jobId", "string", false),
      field("source", "string", false),
      field("translation", "string", false),
      field("sourceLocale", "string", false),
      field("targetLocale", "string", false),
      field("projectPolicies", "object", false),
      field("glossaryReferences", "array", false),
      field("translationMemoryReferences", "array", false),
      field("selectedChecks", "array", false),
    ],
    outputs: [
      output("runId"),
      output("passed", "boolean"),
      output("qualityScore", "number", true),
      output("qualityThreshold", "number", true),
      output("qualityByLocale", "object", true),
      output("estimatedQualityScore", "number", true),
      // Optional so Run QA results recorded before these outputs existed stay valid test data.
      output("reviewSegmentCount", "number", true),
      output("needsHumanReview", "boolean", true),
      output("reviewReasons", "array", true),
      output("incompleteChecks", "array", true),
      output("errorCount", "number"),
      output("warningCount", "number"),
      output("findingCount", "number"),
      output("targetLocales", "array"),
      // Optional while persisted runs and older executors do not contain the expanded QA report.
      output("findings", "array", true),
      output("suggestedCorrections", "array", true),
      output("deterministicFindingCount", "number", true),
      output("modelFindingCount", "number", true),
      output("modelChecksSkipped", "boolean", true),
      output("findingsTruncated", "boolean", true),
      // Given by a step with a scope.
      output("work", "object", true),
    ],
    mock: {
      runId: "qa_mock",
      passed: true,
      qualityScore: 98.5,
      qualityThreshold: 95,
      qualityByLocale: { "fr-FR": { score: 98.5, passed: true } },
      estimatedQualityScore: 91.2,
      reviewSegmentCount: 0,
      needsHumanReview: false,
      reviewReasons: [],
      incompleteChecks: [],
      errorCount: 0,
      warningCount: 2,
      findingCount: 2,
      targetLocales: ["fr-FR"],
      findings: [],
      suggestedCorrections: [],
      deterministicFindingCount: 2,
      modelFindingCount: 0,
      modelChecksSkipped: false,
      findingsTruncated: false,
    },
  },
  "action.list_review_work": {
    inputs: [field("projectId"), field("pathPrefix", "string", false)],
    outputs: [output("items", "array"), output("count", "number"), output("truncated", "boolean")],
    mock: {
      items: [
        {
          projectId: "proj_mock",
          sourceFileId: "file_mock_1",
          path: "locales/en/app.json",
          targetLocale: "de-DE",
          needsReview: 4,
        },
        {
          projectId: "proj_mock",
          sourceFileId: "file_mock_1",
          path: "locales/en/app.json",
          targetLocale: "fr-FR",
          needsReview: 2,
        },
      ],
      count: 2,
      truncated: false,
    },
  },
  "action.list_source_files": {
    inputs: [field("projectId"), field("pathPrefix", "string", false)],
    outputs: [
      output("files", "array"),
      output("sourceFileIds", "array"),
      output("count", "number"),
      output("truncated", "boolean"),
    ],
    mock: {
      files: [
        { sourceFileId: "file_mock_1", path: "locales/en/app.json" },
        { sourceFileId: "file_mock_2", path: "locales/en/emails.json" },
      ],
      sourceFileIds: ["file_mock_1", "file_mock_2"],
      count: 2,
      truncated: false,
    },
  },
  "action.promote_to_master_tm": {
    inputs: [field("projectId"), field("targetLocale", "string", false)],
    outputs: [
      output("promoted", "boolean"),
      output("reason", "string", true),
      output("translations", "number"),
      output("units", "number"),
      output("memoryIds", "array"),
    ],
    mock: {
      promoted: true,
      reason: null,
      translations: 42,
      units: 42,
      memoryIds: ["tm_mock_master"],
    },
  },
  "action.translation_as_source": {
    inputs: [field("jobId")],
    outputs: [
      output("sent", "boolean"),
      output("destinationProjectId"),
      output("path"),
      output("reason", "string", true),
      output("message", "string", true),
      output("sourceFileVersionId", "string", true),
      output("stringCount", "number", true),
      output("error", "object", true),
    ],
    mock: {
      sent: true,
      destinationProjectId: "proj_mock_en",
      path: "requests/report.docx",
      sourceFileVersionId: "00000000-0000-4000-8000-000000000000",
      stringCount: 12,
    },
  },
  "action.find_string_context": {
    inputs: [
      field("projectId"),
      field("sourcePath"),
      field("branchName", "string", false),
      field("repositoryFullName", "string", false),
    ],
    outputs: [
      output("repositoryFullName"),
      output("sourcePath"),
      output("foundCount", "number"),
      output("notFoundCount", "number"),
      output("skippedCount", "number"),
      output("previouslyNotFoundCount", "number", true),
      output("truncated", "boolean"),
      output("foundKeys", "array"),
      output("notFoundKeys", "array"),
    ],
    mock: {
      repositoryFullName: "acme/web",
      sourcePath: "locales/en/app.json",
      foundCount: 2,
      notFoundCount: 1,
      skippedCount: 4,
      previouslyNotFoundCount: 0,
      truncated: false,
      foundKeys: ["checkout.pay_button", "checkout.summary_title"],
      notFoundKeys: ["legacy.banner"],
    },
  },
  "action.file_read": {
    inputs: [field("fileId"), field("encoding")],
    outputs: [
      output("fileId", "string", true),
      output("content", "string", true),
      output("filename", "string", true),
      output("contentType", "string", true),
      output("byteSize", "number", true),
      output("sha256", "string", true),
      output("encoding", "string", true),
      output("locale", "string", true),
      output("metadata", "object", true),
      output("error", "object", true),
    ],
    mock: {
      fileId: "file_mock_source",
      content: '{"greeting":"Hello"}',
      filename: "messages.json",
      contentType: "application/json",
      byteSize: 20,
      sha256: "mock-sha256",
      encoding: "utf-8",
      metadata: {},
    },
  },
  "action.file_write": {
    inputs: [
      field("content"),
      field("filename"),
      field("contentType"),
      field("encoding"),
      field("locale", "string", false),
      field("sourceFileId", "string", false),
    ],
    outputs: [
      output("fileId", "string", true),
      output("filename", "string", true),
      output("contentType", "string", true),
      output("byteSize", "number", true),
      output("sha256", "string", true),
      output("encoding", "string", true),
      output("locale", "string", true),
      output("sourceFileId", "string", true),
      output("error", "object", true),
    ],
    mock: {
      fileId: "file_mock_output",
      filename: "output.json",
      contentType: "application/json",
      byteSize: 20,
      sha256: "mock-sha256",
      encoding: "utf-8",
    },
  },
  "action.file_convert": {
    inputs: [
      field("fileId"),
      field("targetFormat"),
      field("filename", "string", false),
      field("locale", "string", false),
    ],
    outputs: [
      output("fileId", "string", true),
      output("filename", "string", true),
      output("contentType", "string", true),
      output("byteSize", "number", true),
      output("sha256", "string", true),
      output("encoding", "string", true),
      output("locale", "string", true),
      output("sourceFileId", "string", true),
      output("sourceFormat", "string", true),
      output("targetFormat", "string", true),
      output("error", "object", true),
    ],
    mock: {
      fileId: "file_mock_converted",
      filename: "messages.yaml",
      contentType: "application/yaml",
      byteSize: 18,
      sha256: "mock-sha256",
      encoding: "utf-8",
      sourceFileId: "file_mock_source",
      sourceFormat: "json",
      targetFormat: "yaml",
    },
  },
  "action.update_job": {
    inputs: [
      field("jobId"),
      field("expectedVersion", "number", false),
      field("expectedStatus", "string", false),
      field("transition", "string", false),
      field("assigneeWorkosUserId", "string", false),
      field("title", "string", false),
      field("dueAt", "string", false),
      field("outputs", "unknown", false),
      field("errors", "unknown", false),
      field("auditNote", "string", false),
    ],
    outputs: [
      output("jobId"),
      output("status"),
      output("version", "number"),
      output("changedFields", "array"),
      output("updatedAt"),
      output("assigned", "boolean"),
      output("renamed", "boolean"),
      output("dueAt", "string", true),
    ],
    mock: {
      jobId: "job_mock",
      status: "running",
      version: 2,
      changedFields: ["status", "ownerUserId"],
      updatedAt: "2026-01-01T00:00:00.000Z",
      assigned: true,
      renamed: false,
      dueAt: null,
    },
  },
  "action.pick_assignee": {
    inputs: [
      field("locale", "unknown", false),
      field("jobType", "string", false),
      field("size", "unknown", false),
      field("dueAt", "string", false),
      field("excludeAssigneeIds", "unknown", false),
    ],
    outputs: [
      output("assigneeId"),
      output("assigneeEmail"),
      output("assigneeName"),
      output("matchedRule"),
      output("matchedRuleNumber", "number"),
      output("strategy"),
      output("openJobs", "number"),
      output("candidates", "array"),
    ],
    mock: {
      assigneeId: "user_mock",
      assigneeEmail: "linguist@example.com",
      assigneeName: "Mock Linguist",
      matchedRule: "French reviewers",
      matchedRuleNumber: 1,
      strategy: "least_busy",
      openJobs: 2,
      candidates: ["user_mock", "user_mock_2"],
    },
  },
  "action.crowdin_pre_translate": {
    inputs: [
      field("crowdinProjectId"),
      field("fileIds", "unknown"),
      field("languageIds", "unknown", false),
    ],
    outputs: [output("preTranslationId"), output("status"), output("languageIds", "array")],
    mock: { preTranslationId: "pre_mock", status: "created", languageIds: ["fr", "de"] },
  },
  "action.crowdin_create_task": {
    inputs: [
      field("crowdinProjectId"),
      field("fileIds", "unknown"),
      field("languageIds", "unknown", false),
      field("assigneeIds", "unknown", false),
      field("title"),
      field("description", "string", false),
      field("dueAt", "string", false),
    ],
    outputs: [
      output("taskIds", "array"),
      output("taskUrls", "array"),
      output("languageIds", "array"),
      output("dueAt", "string", true),
    ],
    mock: {
      taskIds: ["101", "102"],
      taskUrls: ["https://crowdin.com/project/acme/tasks/101"],
      languageIds: ["fr", "de"],
      dueAt: null,
    },
  },
  "action.crowdin_check_progress": {
    inputs: [
      field("crowdinProjectId"),
      field("fileIds", "unknown", false),
      field("languageIds", "unknown", false),
      field("taskIds", "unknown", false),
      field("preTranslationId", "string", false),
    ],
    outputs: [
      output("translatedPercent", "number"),
      output("approvedPercent", "number"),
      output("isTranslated", "boolean"),
      output("isApproved", "boolean"),
      output("languages", "array"),
      output("tasksDone", "boolean", true),
      output("taskStatuses", "array", true),
      output("preTranslationStatus", "string", true),
      output("preTranslationFinished", "boolean", true),
    ],
    mock: {
      translatedPercent: 100,
      approvedPercent: 100,
      isTranslated: true,
      isApproved: true,
      languages: [{ languageId: "fr", translationProgress: 100, approvalProgress: 100 }],
      tasksDone: true,
      taskStatuses: [{ taskId: "101", status: "done" }],
      preTranslationStatus: "finished",
      preTranslationFinished: true,
    },
  },
  "action.tms_create_job": {
    inputs: [
      field("tmsProjectId"),
      field("sourceFileId"),
      field("languageIds", "unknown", false),
      field("title"),
      field("description", "string", false),
      field("dueAt", "string", false),
      field("assigneeIds", "unknown", false),
    ],
    outputs: [
      output("jobIds", "array"),
      output("languageIds", "array"),
      output("dueAt", "string", true),
      output("projectUrl", "string", true),
    ],
    mock: {
      jobIds: ["job_1"],
      languageIds: ["fr-FR", "de-DE"],
      dueAt: "2026-05-01T17:00:00.000Z",
      projectUrl: "https://tms.example.com/projects/acme",
    },
  },
  "action.tms_check_progress": {
    inputs: [field("tmsProjectId"), field("jobIds", "unknown", false)],
    outputs: [
      output("openCount", "number"),
      output("lateCount", "number"),
      output("lateJobs", "array"),
      output("projectUrl", "string", true),
      output("jobsDone", "boolean", true),
      output("jobsEnded", "boolean", true),
      output("jobStatuses", "array", true),
      output("translatedPercent", "number", true),
      output("approvedPercent", "number", true),
      output("isTranslated", "boolean", true),
      output("isApproved", "boolean", true),
      output("languages", "array", true),
    ],
    mock: {
      openCount: 0,
      lateCount: 0,
      lateJobs: [],
      projectUrl: "https://tms.example.com/projects/acme",
      jobsDone: true,
      jobsEnded: true,
      jobStatuses: [
        { jobId: "job_1", title: "home.json", status: "COMPLETED", languageIds: ["fr-FR"] },
      ],
      translatedPercent: 100,
      approvedPercent: 100,
      isTranslated: true,
      isApproved: true,
      languages: [{ languageId: "fr-FR", translationProgress: 100, approvalProgress: 100 }],
    },
  },
  "action.tms_get_translations": {
    inputs: [
      field("tmsProjectId"),
      field("jobIds", "unknown"),
      field("sourceFileId"),
      field("languageIds", "unknown", false),
    ],
    outputs: [
      output("projectId"),
      output("targetLocales", "array"),
      output("importedCount", "number"),
      output("unmatchedStringCount", "number"),
      output("importsFinished", "boolean"),
      output("imports", "array"),
      output("unmatchedLanguages", "array"),
      output("notReadyLanguages", "array"),
    ],
    mock: {
      projectId: "project_mock",
      targetLocales: ["fr"],
      importedCount: 12,
      unmatchedStringCount: 0,
      importsFinished: true,
      imports: [
        {
          importId: "file_mock",
          languageId: "fr-FR",
          locale: "fr",
          status: "imported",
          imported: 12,
          unmatched: 0,
        },
      ],
      unmatchedLanguages: [],
      notReadyLanguages: [],
    },
  },
  "ai.agent": {
    inputs: [
      field("prompt"),
      field("instructions", "string", false),
      field("githubRef", "string", false),
    ],
    outputs: [output("text"), output("json", "unknown", true)],
    mock: { text: "Sample AI result" },
  },
  "ai.decide": {
    inputs: [],
    outputs: [
      output("answers", "object"),
      output("model"),
      output("decision", "string", true),
      output("uncertain", "boolean", true),
    ],
    mock: { answers: {}, model: "mock" },
  },
  "logic.if": {
    inputs: [field("condition", "unknown")],
    outputs: [output("result", "boolean")],
    mock: {},
  },
  "logic.switch": {
    inputs: [field("expression", "unknown")],
    outputs: [output("matchedCase")],
    mock: {},
  },
  "logic.set": { inputs: [], outputs: [], mock: {} },
  "logic.create_object": {
    inputs: [],
    outputs: [output("value", "object")],
    mock: { value: {} },
  },
  "logic.merge_objects": {
    inputs: [],
    outputs: [output("value", "object")],
    mock: { value: {} },
  },
  "logic.select_path": {
    inputs: [field("value", "unknown"), field("path", "array", false)],
    outputs: [output("value", "unknown"), output("found", "boolean")],
    mock: { value: null, found: false },
  },
  "logic.coalesce": {
    inputs: [],
    outputs: [output("value", "unknown")],
    mock: { value: null },
  },
  "logic.compare": {
    inputs: [],
    outputs: [output("result", "boolean")],
    mock: { result: true },
  },
  "logic.json_parse": {
    inputs: [field("text", "string")],
    outputs: [output("value", "unknown", true), output("error", "object", true)],
    mock: { value: null },
  },
  "logic.json_stringify": {
    inputs: [field("value", "unknown")],
    outputs: [output("text", "string", true), output("error", "object", true)],
    mock: { text: "null" },
  },
  "logic.schema_validate": {
    inputs: [field("value", "unknown"), field("schema", "object")],
    outputs: [
      output("value", "unknown"),
      output("valid", "boolean"),
      output("errors", "array", true),
    ],
    mock: { value: null, valid: true, errors: [] },
  },
  "logic.text_template": {
    inputs: [],
    outputs: [output("text", "string")],
    mock: { text: "Hello, Ada!" },
  },
  "logic.concatenate": {
    inputs: [],
    outputs: [output("text", "string")],
    mock: { text: "Hello, Ada" },
  },
  "logic.for_each": {
    inputs: [field("collection", "array")],
    outputs: [
      output("item", "unknown"),
      output("index", "number"),
      output("count", "number"),
      output("iterationOutputs", "array"),
    ],
    mock: {},
  },
  "logic.array_transform": {
    inputs: [field("collection", "array"), field("initialValue", "unknown", false)],
    outputs: [
      output("item", "unknown"),
      output("index", "number"),
      output("count", "number"),
      output("accumulator", "unknown", true),
      output("items", "array", true),
      output("value", "unknown", true),
      output("found", "boolean", true),
    ],
    mock: {},
  },
  "logic.retry": {
    inputs: [
      field("maxAttempts", "number", false),
      field("initialDelayMs", "number", false),
      field("backoffMultiplier", "number", false),
    ],
    outputs: [
      output("attemptNumber", "number"),
      output("exhausted", "boolean"),
      output("lastErrorCode", "string", true),
      output("lastErrorMessage", "string", true),
    ],
    mock: { attemptNumber: 1, exhausted: false },
  },
  "flow.human_approval": {
    inputs: [
      field("reviewerId"),
      field("prompt"),
      field("artifactReference", "string", false),
      field("jobReference", "string", false),
      field("deadline", "string", false),
    ],
    outputs: [
      output("reviewerId"),
      output("decision"),
      output("commentReference", "string", true),
      output("decidedAt"),
    ],
    mock: {
      reviewerId: "user_mock",
      decision: "approved",
      commentReference: "comment_mock",
      decidedAt: "2026-01-01T00:00:00.000Z",
    },
  },
  "flow.wait": {
    inputs: [
      field("durationMs", "number", false),
      field("timestamp", "string", false),
      field("condition", "unknown", false),
      field("pollingIntervalMs", "number", false),
      field("timeoutMs", "number", false),
    ],
    outputs: [
      output("status"),
      output("scheduledAt", "string"),
      output("resumedAt", "string", true),
    ],
    mock: {
      status: "completed",
      scheduledAt: "2026-01-01T00:00:00.000Z",
      resumedAt: "2026-01-01T00:01:00.000Z",
    },
  },
  "flow.stop": { inputs: [], outputs: [], mock: {} },
  "flow.return": { inputs: [], outputs: [], mock: {} },
  "flow.fail": { inputs: [], outputs: [], mock: {} },
  "logic.merge": {
    inputs: [],
    outputs: [
      output("status"),
      output("selectedInputId", "string", true),
      output("values", "object"),
    ],
    mock: {
      status: "completed",
      values: {},
    },
  },
  "logic.sequence": {
    inputs: [],
    outputs: [],
    mock: {},
  },
  "logic.try_catch": {
    inputs: [],
    outputs: [
      output("errorCode", "string", true),
      output("errorMessage", "string", true),
      output("failedNodeId", "string", true),
      output("attempt", "object", true),
    ],
    mock: {},
  },
  "flow.call_workflow": {
    inputs: [],
    outputs: [],
    mock: {},
  },
};
export function matchesWorkflowType(value: unknown, type: WorkflowValueType): boolean {
  if (type === "unknown") return true;
  if (type === "array") return Array.isArray(value);
  if (type === "object")
    return value !== null && typeof value === "object" && !Array.isArray(value);
  return typeof value === type;
}

function workflowValueType(value: unknown): WorkflowValueType {
  if (Array.isArray(value)) return "array";
  if (value !== null && typeof value === "object") return "object";
  if (typeof value === "string") return "string";
  if (typeof value === "number") return "number";
  if (typeof value === "boolean") return "boolean";
  return "unknown";
}

function inferLiteralSelectPathOutput(node: CanonicalVisualWorkflowNode): WorkflowValueType {
  if (node.config.kind !== "logic.select_path") return "unknown";
  const valueBinding = node.inputs?.value;
  const pathBinding = node.inputs?.path;
  if (valueBinding?.kind !== "literal" || (pathBinding && pathBinding.kind !== "literal"))
    return "unknown";
  const path = pathBinding?.value ?? node.config.path;
  if (!Array.isArray(path) || path.length === 0 || path.length > 32) return "unknown";

  let selected = valueBinding.value;
  for (const segment of path) {
    if (
      (typeof segment === "string" &&
        (segment.length === 0 ||
          segment.length > 256 ||
          ["__proto__", "prototype", "constructor"].includes(segment))) ||
      (typeof segment === "number" &&
        (!Number.isInteger(segment) || segment < 0 || segment > 1_000_000)) ||
      (typeof segment !== "string" && typeof segment !== "number")
    )
      return "unknown";
    if (Array.isArray(selected)) {
      if (typeof segment !== "number" || !Object.hasOwn(selected, segment)) return "unknown";
      selected = selected[segment];
    } else if (
      selected !== null &&
      typeof selected === "object" &&
      typeof segment === "string" &&
      Object.hasOwn(selected, segment)
    ) {
      selected = (selected as Record<string, unknown>)[segment];
    } else return "unknown";
  }
  return workflowValueType(selected);
}

function isAvailableCoalesceValue(
  value: unknown,
  config: Extract<CanonicalVisualWorkflowNode["config"], { kind: "logic.coalesce" }>,
): boolean {
  if (value === undefined) return false;
  if (value === null) return !config.treatNullAsMissing;
  if (value === "") return !config.treatEmptyStringAsMissing;
  if (Array.isArray(value)) return value.length > 0 || !config.treatEmptyArrayAsMissing;
  if (typeof value === "object")
    return Object.keys(value).length > 0 || !config.treatEmptyObjectAsMissing;
  return true;
}

function arrayTransformOutputFields(
  config: Extract<CanonicalVisualWorkflowNode["config"], { kind: "logic.array_transform" }>,
): WorkflowOutputField[] {
  const contextFields: WorkflowOutputField[] = [
    output("item", config.itemType),
    output("index", "number"),
    output("count", "number"),
  ];
  switch (config.operation) {
    case "filter":
    case "map":
      return [...contextFields, output("items", "array")];
    case "reduce":
      return [
        ...contextFields,
        output("accumulator", config.resultType),
        output("value", config.resultType),
      ];
    case "find":
      return [...contextFields, output("value", config.itemType, true), output("found", "boolean")];
  }
}

export function getWorkflowOutputFields(node: CanonicalVisualWorkflowNode): WorkflowOutputField[] {
  const fields = new Map(NODE_CONTRACTS[node.type].outputs.map((field) => [field.path, field]));
  if (node.config.kind === "logic.array_transform") {
    fields.clear();
    for (const field of arrayTransformOutputFields(node.config)) fields.set(field.path, field);
  }
  if (node.config.kind === "ai.decide") {
    const branches = findVisualDecideBranchQuestion(node.config) !== null;
    fields.set("decision", { path: "decision", type: "string", optional: !branches });
    fields.set("uncertain", { path: "uncertain", type: "boolean", optional: !branches });
    for (const question of node.config.questions) {
      for (const answer of visualDecideAnswerOutputs(question)) fields.set(answer.path, answer);
    }
  }
  if (node.config.kind === "logic.select_path") {
    const outputType =
      node.config.outputType === "unknown"
        ? inferLiteralSelectPathOutput(node)
        : node.config.outputType;
    fields.set("value", {
      path: "value",
      type: outputType,
      optional: node.config.missingBehavior === "optional",
    });
  }
  if (node.config.kind === "logic.coalesce") {
    const config = node.config;
    const firstType = config.inputs[0]?.type ?? "unknown";
    const outputType = config.inputs.every((input) => input.type === firstType)
      ? firstType
      : "unknown";
    const hasGuaranteedValue = config.inputs.some((input) => {
      const binding = node.inputs?.[`value.${input.id}`];
      if (binding?.kind === "literal") return isAvailableCoalesceValue(binding.value, config);
      return !binding && isAvailableCoalesceValue(input.defaultValue, config);
    });
    fields.set("value", { path: "value", type: outputType, optional: !hasGuaranteedValue });
  }
  if (node.config.kind === "logic.set") {
    for (const assignment of node.config.assignments)
      fields.set(assignment.key, { path: assignment.key, type: "string" });
    for (const [name, binding] of Object.entries(node.inputs ?? {})) {
      if (binding.kind === "secret") {
        continue;
      }

      const value = binding.kind === "literal" ? binding.value : undefined;
      const type: WorkflowValueType = Array.isArray(value)
        ? "array"
        : value !== null && typeof value === "object"
          ? "object"
          : typeof value === "string"
            ? "string"
            : typeof value === "number"
              ? "number"
              : typeof value === "boolean"
                ? "boolean"
                : "unknown";
      fields.set(name, { path: name, type });
    }
  }
  if (node.config.kind === "flow.call_workflow") {
    for (const outputField of node.config.outputFields) {
      fields.set(`value.${outputField.id}`, {
        path: `value.${outputField.id}`,
        type: outputField.type,
        optional: outputField.required === false,
      });
    }
  }
  if (nodeHasWorkScope(node)) {
    // A scope that matches nothing makes no job, so there may be none to name.
    const jobId = fields.get("jobId");
    if (jobId) fields.set("jobId", { ...jobId, optional: true });
    const work = fields.get("work");
    if (work) fields.set("work", { ...work, optional: false });
  }
  for (const field of node.outputFields ?? []) fields.set(field.path, field);
  return [...fields.values()];
}

/** Whether the step says what it works on with a `scope` instead of a file and languages. */
export function nodeHasWorkScope(node: Pick<CanonicalVisualWorkflowNode, "config">): boolean {
  return (
    (node.config.kind === "action.machine_translate" ||
      node.config.kind === "action.create_task" ||
      node.config.kind === "action.apply_job_template" ||
      node.config.kind === "action.check_progress" ||
      node.config.kind === "action.run_qa") &&
    node.config.scope !== undefined &&
    !(node.config.kind === "action.run_qa" && node.config.mode === "inline")
  );
}

export function getWorkflowInputFields(node: CanonicalVisualWorkflowNode): WorkflowInputField[] {
  if (nodeHasWorkScope(node)) {
    // The scope names the files, so the single file setting may stay empty.
    return NODE_CONTRACTS[node.type].inputs.map((input) =>
      input.name === "sourceFileId" ? { ...input, required: false } : input,
    );
  }

  if (node.config.kind === "logic.text_template") {
    return node.config.placeholders.map((placeholder) => ({
      name: `value.${placeholder.id}`,
      type: placeholder.type,
      required: placeholder.missingBehavior === "required",
    }));
  }

  if (node.config.kind === "logic.concatenate") {
    return node.config.segments
      .filter((segment) => segment.kind === "input")
      .map((segment) => ({
        name: `value.${segment.id}`,
        type: segment.type,
        required: segment.missingBehavior === "required",
      }));
  }

  if (node.config.kind === "ai.decide") {
    // Optional: an unwired input takes its value from the template typed in the step.
    return node.config.inputs.map((decideInput) => ({
      name: `value.${decideInput.id}`,
      type: "unknown",
      required: false,
    }));
  }

  if (node.config.kind === "logic.compare") {
    return node.config.operands.map((operand) => ({
      name: `value.${operand.id}`,
      type: operand.type,
      required: true,
    }));
  }

  if (node.config.kind === "logic.coalesce") {
    return node.config.inputs.map((input) => ({
      name: `value.${input.id}`,
      type: input.type,
      required: false,
    }));
  }

  if (node.config.kind === "logic.create_object") {
    return node.config.fields.map((objectField) => ({
      name: `value.${objectField.id}`,
      type: objectField.type,
      required: !Object.hasOwn(objectField, "defaultValue"),
    }));
  }

  if (node.config.kind === "logic.merge_objects") {
    return node.config.inputs.map((objectInput) => ({
      name: `value.${objectInput.id}`,
      type: "object",
      required: true,
    }));
  }

  if (node.config.kind === "flow.return") {
    return node.config.outputs.map((returnOutput) => ({
      name: `value.${returnOutput.id}`,
      type: returnOutput.type,
      required: true,
    }));
  }

  if (node.config.kind === "flow.call_workflow") {
    return node.config.inputFields.map((inputField) => ({
      name: `value.${inputField.id}`,
      type: inputField.type,
      required: inputField.required !== false,
    }));
  }

  if (node.config.kind === "logic.array_transform") {
    return [
      field("collection", "array"),
      ...(node.config.operation === "reduce"
        ? [field("initialValue", node.config.resultType)]
        : []),
    ];
  }

  return NODE_CONTRACTS[node.type].inputs;
}
