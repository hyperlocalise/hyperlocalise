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
import { createIntl } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import { formatRelativeTime, getJobName, taskDetailSummary, type ApiJob } from "./jobs-page-view";
import { getJobDisplayStatusMessage } from "./jobs-page-view.messages";

function createJob(overrides: Partial<ApiJob> = {}): ApiJob {
  return {
    id: "job_native",
    projectId: "project-1",
    createdByUserId: null,
    kind: "translation",
    type: "file",
    status: "running",
    createdAt: "2026-06-01T00:00:00.000Z",
    updatedAt: "2026-06-01T01:00:00.000Z",
    completedAt: null,
    workflowRunId: null,
    lastError: null,
    inputPayload: { sourceFileId: "file_3b017712-ec57-448f-8015-ca282a5a103a" },
    outcomeKind: null,
    outcomePayload: null,
    reviewCriteria: null,
    reviewTargetLocale: null,
    syncConnectorKind: null,
    syncDirection: null,
    assetType: null,
    assetOperation: null,
    externalProviderKind: null,
    externalTaskId: null,
    externalStatus: null,
    externalTitle: null,
    externalDueDate: null,
    externalTargetLocales: null,
    externalAssignedUsers: null,
    externalSyncState: null,
    ...overrides,
  };
}

describe("getJobName", () => {
  it("prefers metadata.title over the stored file id", () => {
    expect(
      getJobName(
        createJob({
          inputPayload: {
            sourceFileId: "file_3b017712-ec57-448f-8015-ca282a5a103a",
            metadata: { title: "messages.json · 2026-07-31 22:11" },
          },
        }),
      ),
    ).toBe("messages.json · 2026-07-31 22:11");
  });

  it("uses the original filename when title is missing", () => {
    expect(
      getJobName(
        createJob({
          sourceFilename: "brief.docx",
          sourcePath: "docs/brief.docx",
        }),
      ),
    ).toBe("docs/brief.docx");
  });

  it("does not show a Vercel Blob storage key or stored file id", () => {
    expect(
      getJobName(
        createJob({
          inputPayload: {
            sourceFileId: "file_3b017712-ec57-448f-8015-ca282a5a103a",
            metadata: {
              sourceFilename: "organizations/org_1/workspace/files/file_abc/home.json",
            },
          },
        }),
      ),
    ).toBe("home.json");
  });
});

describe("taskDetailSummary", () => {
  it("includes unfinished locales on a partially succeeded file job", () => {
    const summary = taskDetailSummary(
      createJob({
        assigneeType: "agent",
        status: "succeeded",
        outcomePayload: {
          outputFiles: [{ locale: "de-DE" }],
          failedLocales: ["ja-JP"],
          followUpJobId: "job_retry",
        },
      }),
    );

    expect(summary).toContain("Unfinished: ja-JP");
  });

  it("appends the stored failure reason for failed jobs", () => {
    const summary = taskDetailSummary(
      createJob({
        assigneeType: "agent",
        status: "failed",
        lastError: "translating the json file failed. This is usually temporary — try again.",
        inputPayload: {
          sourceFileId: "file_abc",
          targetLocales: ["ja-JP", "ko-KR"],
        },
        outcomePayload: {
          failedLocales: ["ja-JP"],
        },
      }),
    );

    expect(summary).toContain(
      "Translating the json file failed. This is usually temporary — try again.",
    );
    expect(summary).toContain("Unfinished: ja-JP");
  });

  it("does not append failure details for human-assigned jobs", () => {
    const summary = taskDetailSummary(
      createJob({
        assigneeType: "user",
        status: "failed",
        lastError: "Marked failed by user",
        inputPayload: {
          sourceFileId: "file_abc",
          targetLocales: ["ja-JP"],
        },
      }),
    );

    expect(summary).not.toContain("Marked failed by user");
  });
});

describe("getJobDisplayStatusMessage", () => {
  const label = (job: Partial<ApiJob>) => getJobDisplayStatusMessage(createJob(job)).defaultMessage;
  const translateTask = {
    kind: "translation" as const,
    assigneeType: "user" as const,
    inputPayload: { sourceFileId: "file_1", metadata: { workflowTaskStep: "translate" } },
  };
  const proofreadTask = { kind: "proofread" as const, assigneeType: null };

  it("names a person's task by where it is in their work", () => {
    expect(
      label({ ...proofreadTask, status: "queued", afterJobId: "job_1" } as Partial<ApiJob>),
    ).toBe("Waiting");
    expect(label({ ...proofreadTask, status: "waiting_for_review", ownerUserId: null })).toBe(
      "Open",
    );
    expect(label({ ...translateTask, status: "waiting_for_review", ownerUserId: "user_1" })).toBe(
      "To do",
    );
    expect(label({ ...translateTask, status: "succeeded" })).toBe("Done");
    expect(label({ ...proofreadTask, status: "cancelled" })).toBe("Cancelled");
  });

  it("keeps the job statuses for AI jobs and jobs mirrored from a provider", () => {
    expect(label({ kind: "translation", status: "queued" })).toBe("Queued");
    expect(label({ kind: "translation", status: "succeeded" })).toBe("Succeeded");
    expect(label({ ...translateTask, assigneeType: "agent", status: "succeeded" })).toBe(
      "Succeeded",
    );
    expect(
      label({ ...proofreadTask, status: "waiting_for_review", externalProviderKind: "crowdin" }),
    ).toBe("Waiting for review");
  });
});

describe("formatRelativeTime", () => {
  const spanish = createIntl({ locale: "es-ES" });
  const now = Date.parse("2026-06-01T00:00:00Z");

  it("speaks the chosen language, and counts far due dates in months and years", () => {
    expect(formatRelativeTime("2026-06-02T00:00:00Z", spanish, now)).toBe("mañana");
    expect(formatRelativeTime("2026-08-01T00:00:00Z", spanish, now)).toBe("dentro de 2 meses");
    expect(formatRelativeTime("2028-06-01T00:00:00Z", spanish, now)).toBe("dentro de 2 años");
  });

  it("shows a dash without a time", () => {
    expect(formatRelativeTime(null, spanish, now)).toBe("—");
  });
});
