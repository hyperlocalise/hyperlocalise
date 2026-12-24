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
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  selectRows: vi.fn(),
  enqueueSourceFileIngestAfterUpload: vi.fn(),
  track: vi.fn(),
  scheduleImmediateDelivery: vi.fn(),
  applyJobTemplate: vi.fn(),
}));

vi.mock("@/lib/database/client", async () => ({
  schema: await import("@/lib/database/schema"),
  db: { select: () => ({ from: () => ({ where: () => ({ limit: mocks.selectRows }) }) }) },
}));
vi.mock("@/lib/analytics/server", () => ({ serverAnalytics: { track: mocks.track } }));
vi.mock("@/lib/projects/files/source-file-ingest", () => ({
  enqueueSourceFileIngestAfterUpload: mocks.enqueueSourceFileIngestAfterUpload,
}));
vi.mock("@/lib/projects/issue-sheet/issue-notification-email-service", () => ({
  issueNotificationEmailService: { scheduleImmediateDelivery: mocks.scheduleImmediateDelivery },
}));
vi.mock("@/lib/qa/run-project-qa-scan", () => ({ failTranslationQaRun: vi.fn() }));
vi.mock("@/lib/qa/qa-scan-notifications", () => ({ notifyQaScanFailed: vi.fn() }));
vi.mock("@/lib/reporting/task-analysis-start", () => ({ startTaskAnalysis: vi.fn() }));
vi.mock("./auto-assign-task", () => ({ autoAssignTask: vi.fn(), reassignReleasedTask: vi.fn() }));
vi.mock("./cancel-native-job", () => ({ cancelNativeJob: vi.fn() }));
vi.mock("@/lib/projects/job-templates/apply-job-template", () => ({
  applyJobTemplate: mocks.applyJobTemplate,
}));

import { runGoSvcJobAction, type GoSvcJobActionDeps } from "./go-svc-job-actions";

const enqueueImport = vi.fn();
const jobQueue = { enqueue: vi.fn() };
const issueAgentReplyQueue = { enqueue: vi.fn() };
const deps = {
  issueAgentReplyQueue,
  importQueue: { enqueue: enqueueImport },
  jobQueue,
} as unknown as GoSvcJobActionDeps;
const identity = { organizationId: "org_1", userId: "user_1", projectId: "project_1" };
const versionId = "3f0f1f5e-6f0b-4a52-9a7f-0d5f3f3f9a11";

beforeEach(() => {
  vi.resetAllMocks();
});

describe("translation_import_start", () => {
  const payload = { ...identity, storedFileId: "file_1" };
  const metadata = {
    sourcePath: "locales/en.json",
    targetLocale: "fr",
    branch: "feature",
    importStatus: "approved",
    importProtections: { allowEqualToSource: false, overwriteApproved: true },
    translationImport: { status: "queued" },
  };

  it("starts the import as go-svc recorded it on the file", async () => {
    mocks.selectRows.mockResolvedValue([{ filename: "fr.json", metadata }]);
    const result = await runGoSvcJobAction("translation_import_start", payload, deps);
    expect(result).toEqual({ status: 200, body: { result: { started: true } } });
    expect(enqueueImport).toHaveBeenCalledWith({
      organizationId: "org_1",
      projectId: "project_1",
      storedFileId: "file_1",
      sourcePath: "locales/en.json",
      targetLocale: "fr",
      actorUserId: "user_1",
      branchName: "feature",
      importStatus: "approved",
      translationFilename: "fr.json",
      protections: metadata.importProtections,
    });
  });

  it("leaves an import that has started alone", async () => {
    mocks.selectRows.mockResolvedValue([
      {
        filename: "fr.json",
        metadata: { ...metadata, translationImport: { status: "importing" } },
      },
    ]);
    const result = await runGoSvcJobAction("translation_import_start", payload, deps);
    expect(result.body).toEqual({ result: { started: false } });
    expect(enqueueImport).not.toHaveBeenCalled();
  });

  it.each([[[]], [[{ filename: "a.png", metadata: {} }]]])(
    "does not find a file that is no import",
    async (rows) => {
      mocks.selectRows.mockResolvedValue(rows);
      const result = await runGoSvcJobAction("translation_import_start", payload, deps);
      expect(result).toMatchObject({
        status: 404,
        body: { error: "translation_import_not_found" },
      });
    },
  );

  it("says when the workflow did not start", async () => {
    mocks.selectRows.mockResolvedValue([{ filename: "fr.json", metadata }]);
    enqueueImport.mockRejectedValue(new Error("queue down"));
    const result = await runGoSvcJobAction("translation_import_start", payload, deps);
    expect(result).toMatchObject({ status: 503, body: { error: "workflow_queue_unavailable" } });
  });
});

describe("source_ingest_start", () => {
  const payload = { ...identity, sourceFileVersionId: versionId };
  const version = {
    storedFileId: "file_1",
    sourcePath: "locales/en.json",
    sourceHash: "abc",
    ingestState: "pending",
    reingestRequestedAt: null as Date | null,
  };

  it("starts reading a new upload", async () => {
    mocks.selectRows.mockResolvedValue([version]);
    const result = await runGoSvcJobAction(
      "source_ingest_start",
      { ...payload, uploaded: true },
      deps,
    );
    expect(result.body).toEqual({ result: { started: true } });
    expect(mocks.enqueueSourceFileIngestAfterUpload).toHaveBeenCalledWith({
      organizationId: "org_1",
      projectId: "project_1",
      storedFileId: "file_1",
      sourceFileVersionId: versionId,
      sourcePath: "locales/en.json",
      sourceHash: "abc",
    });
    expect(mocks.track).toHaveBeenCalledOnce();
  });

  it("marks a published version read again, so its automations do not run twice", async () => {
    mocks.selectRows.mockResolvedValue([{ ...version, reingestRequestedAt: new Date() }]);
    await runGoSvcJobAction("source_ingest_start", payload, deps);
    expect(mocks.enqueueSourceFileIngestAfterUpload).toHaveBeenCalledWith(
      expect.objectContaining({ reingest: true }),
    );
    expect(mocks.track).not.toHaveBeenCalled();
  });

  it("leaves a version that is being read alone", async () => {
    mocks.selectRows.mockResolvedValue([{ ...version, ingestState: "ingesting" }]);
    const result = await runGoSvcJobAction("source_ingest_start", payload, deps);
    expect(result.body).toEqual({ result: { started: false } });
    expect(mocks.enqueueSourceFileIngestAfterUpload).not.toHaveBeenCalled();
  });

  it("refuses an unknown version, and says when the workflow did not start", async () => {
    mocks.selectRows.mockResolvedValueOnce([]);
    expect((await runGoSvcJobAction("source_ingest_start", payload, deps)).status).toBe(404);

    mocks.selectRows.mockResolvedValueOnce([version]);
    mocks.enqueueSourceFileIngestAfterUpload.mockRejectedValue(new Error("queue down"));
    const result = await runGoSvcJobAction("source_ingest_start", payload, deps);
    expect(result).toMatchObject({ status: 503, body: { error: "workflow_queue_unavailable" } });
  });
});

describe("notification_emails_start", () => {
  const payload = { ...identity, notificationIds: [versionId] };

  it("emails the organization's notifications right away", async () => {
    mocks.selectRows.mockResolvedValue([{ id: versionId }]);
    const result = await runGoSvcJobAction("notification_emails_start", payload, deps);
    expect(result).toEqual({ status: 200, body: { result: { started: true } } });
    expect(mocks.scheduleImmediateDelivery).toHaveBeenCalledWith([versionId]);
  });

  it("refuses a call without notifications", async () => {
    const result = await runGoSvcJobAction(
      "notification_emails_start",
      { ...payload, notificationIds: [] },
      deps,
    );
    expect(result.status).toBe(400);
    expect(mocks.scheduleImmediateDelivery).not.toHaveBeenCalled();
  });
});

describe("job_template_apply", () => {
  const templateId = "8c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f";
  const body = { projectId: "project_1", sourceFileIds: ["file_1"] };
  const application = {
    template: { id: templateId, revision: 2 },
    chains: [],
    jobCount: 0,
  };

  it("applies the template as the member, with their key, and answers 201", async () => {
    mocks.applyJobTemplate.mockResolvedValue({
      ok: true,
      value: { ...application, replayed: false },
    });
    const result = await runGoSvcJobAction(
      "job_template_apply",
      { ...identity, templateId, body, idempotencyKey: "key-1" },
      deps,
    );
    expect(result).toEqual({ status: 201, body: { result: { application, replayed: false } } });
    expect(mocks.applyJobTemplate).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: "org_1",
        templateId,
        body,
        userId: "user_1",
        idempotencyKey: "key-1",
        jobQueue,
        trigger: { kind: "user", userId: "user_1" },
        dryRun: false,
      }),
    );
  });

  it("answers 200 for a preview and for a replayed key", async () => {
    mocks.applyJobTemplate.mockResolvedValue({
      ok: true,
      value: { ...application, replayed: false },
    });
    const preview = await runGoSvcJobAction(
      "job_template_apply",
      { ...identity, templateId, body, dryRun: true },
      deps,
    );
    expect(preview.status).toBe(200);

    mocks.applyJobTemplate.mockResolvedValue({
      ok: true,
      value: { ...application, replayed: true },
    });
    const replay = await runGoSvcJobAction(
      "job_template_apply",
      { ...identity, templateId, body, idempotencyKey: "key-1" },
      deps,
    );
    expect(replay).toEqual({ status: 200, body: { result: { application, replayed: true } } });
  });

  it("refuses a body the template cannot take, before applying it", async () => {
    const result = await runGoSvcJobAction(
      "job_template_apply",
      { ...identity, templateId, body: { projectId: "project_1" } },
      deps,
    );
    expect(result.status).toBe(400);
    expect(result.body).toMatchObject({ error: "invalid_job_template_payload" });
    expect(mocks.applyJobTemplate).not.toHaveBeenCalled();
  });

  it("answers an apply error with its status and details", async () => {
    mocks.applyJobTemplate.mockResolvedValue({
      ok: false,
      error: {
        code: "job_template_revision_conflict",
        message: "The job template changed.",
        details: { revision: 3 },
      },
    });
    const result = await runGoSvcJobAction(
      "job_template_apply",
      { ...identity, templateId, body },
      deps,
    );
    expect(result).toEqual({
      status: 409,
      body: {
        error: "job_template_revision_conflict",
        message: "The job template changed.",
        details: { revision: 3 },
      },
    });
  });
});

describe("issue_agent_reply_start", () => {
  const payload = { ...identity, replyId: versionId, attempt: 2 };

  it("starts the try go-svc recorded, in the caller's organization", async () => {
    const result = await runGoSvcJobAction("issue_agent_reply_start", payload, deps);
    expect(result).toEqual({ status: 200, body: { result: { started: true } } });
    expect(issueAgentReplyQueue.enqueue).toHaveBeenCalledWith({
      organizationId: "org_1",
      replyId: versionId,
      attempt: 2,
    });
  });

  it("refuses a payload without a try", async () => {
    const result = await runGoSvcJobAction(
      "issue_agent_reply_start",
      { ...payload, attempt: undefined },
      deps,
    );
    expect(result.status).toBe(400);
    expect(issueAgentReplyQueue.enqueue).not.toHaveBeenCalled();
  });

  it("says when the workflow did not start", async () => {
    issueAgentReplyQueue.enqueue.mockRejectedValue(new Error("queue down"));
    const result = await runGoSvcJobAction("issue_agent_reply_start", payload, deps);
    expect(result).toMatchObject({ status: 503, body: { error: "workflow_queue_unavailable" } });
  });
});
