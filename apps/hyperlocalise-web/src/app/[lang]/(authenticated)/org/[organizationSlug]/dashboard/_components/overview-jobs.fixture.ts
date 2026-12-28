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
import type { JobRow } from "../../jobs/_components/job-row";

/** Local times, so "today" is the same day in every time zone. */
const at = (local: string) => new Date(local).toISOString();

export function overviewJobFixture(overrides: Partial<JobRow> = {}): JobRow {
  return {
    id: "job_home",
    projectId: "project_website",
    createdByUserId: null,
    ownerUserId: "user_1",
    assigneeType: "user",
    kind: "translation",
    type: "file",
    status: "running",
    createdAt: at("2026-03-16T09:00:00"),
    updatedAt: at("2026-03-18T08:00:00"),
    completedAt: null,
    workflowRunId: null,
    lastError: null,
    inputPayload: {
      sourceFileId: "file_home",
      sourceLocale: "en",
      targetLocales: ["de-DE"],
      metadata: { title: "Home page", workflowTaskStep: "translate" },
    },
    outcomeKind: null,
    outcomePayload: null,
    reviewCriteria: null,
    reviewTargetLocale: null,
    syncConnectorKind: null,
    syncDirection: null,
    assetType: null,
    assetOperation: null,
    externalProviderKind: null,
    externalJobId: null,
    externalTaskId: null,
    externalStatus: null,
    externalTitle: null,
    externalDueDate: null,
    dueAt: at("2026-03-18T16:00:00"),
    externalTargetLocales: null,
    externalAssignedUsers: null,
    externalSyncState: null,
    projectName: "Website localization",
    ...overrides,
  };
}
