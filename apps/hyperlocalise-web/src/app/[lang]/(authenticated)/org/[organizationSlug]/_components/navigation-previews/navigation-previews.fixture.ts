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
import type { WorkspaceQaReportRow } from "@/packages/qa/following-scans/qa-report";

import type { InboxIssueNotification } from "@/packages/inbox/browsing-inbox/inbox-notification";
import type { JobRow } from "../../jobs/_components/job-row";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

// Counted from now, because the previews show how long ago and how late things are.
const at = (offsetMs: number) => new Date(Date.now() + offsetMs).toISOString();

type QueryFixture = {
  id: string;
  identifier: string;
  title: string;
  status: string;
  priority: string | null;
  projectName: string;
  targetLocale: string | null;
  updatedAt: string;
};

export type NavigationPreviewsFixture = {
  notifications: InboxIssueNotification[];
  jobs: JobRow[];
  queries: QueryFixture[];
  reports: WorkspaceQaReportRow[];
};

function notification(
  id: string,
  type: InboxIssueNotification["type"],
  agoMs: number,
  payload: InboxIssueNotification["payload"],
  actorName?: string,
): InboxIssueNotification {
  return {
    id,
    organizationId: "org_acme",
    projectId: "project_website",
    issueId: null,
    jobId: type.startsWith("job_") ? `job_${id}` : null,
    priority: null,
    type,
    payload,
    actor: actorName
      ? { kind: "user", userId: actorName, displayName: actorName, email: null, avatarUrl: null }
      : null,
    readAt: null,
    createdAt: at(-agoMs),
  };
}

function job(id: string, title: string, overrides: Partial<JobRow>): JobRow {
  return {
    id,
    projectId: "project_website",
    projectName: "Website",
    createdByUserId: "user_001",
    kind: "translation",
    type: "file",
    status: "running",
    createdAt: at(-2 * DAY),
    updatedAt: at(-3 * HOUR),
    completedAt: null,
    workflowRunId: null,
    lastError: null,
    inputPayload: { title, sourceFileId: id, targetLocales: ["de-DE"] },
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
    externalTitle: title,
    externalDueDate: null,
    externalTargetLocales: null,
    externalAssignedUsers: null,
    externalSyncState: null,
    ...overrides,
  };
}

function report(
  projectId: string,
  projectName: string,
  errorCount: number,
  warningCount: number,
  status = "succeeded",
): WorkspaceQaReportRow {
  return {
    projectId,
    projectName,
    cadence: "daily",
    lastRunAt: at(-2 * HOUR),
    lastSuccessfulAt: at(-2 * HOUR),
    previousSuccessful: { errorCount, warningCount },
    report: {
      id: `run_${projectId}`,
      projectId,
      trigger: "schedule",
      status,
      segmentCount: 1840,
      findingCount: errorCount + warningCount,
      errorCount,
      warningCount,
      summary: { byCheckType: {}, bySeverity: {}, byLocale: {} },
      errorCode: null,
      errorMessage: null,
      startedAt: at(-2 * HOUR),
      completedAt: at(-2 * HOUR),
      createdAt: at(-2 * HOUR),
    },
  };
}

function query(
  identifier: string,
  title: string,
  status: string,
  priority: string | null,
  projectName: string,
  targetLocale: string | null,
  agoMs: number,
): QueryFixture {
  return {
    id: `query_${identifier}`,
    identifier,
    title,
    status,
    priority,
    projectName,
    targetLocale,
    updatedAt: at(-agoMs),
  };
}

export const navigationPreviewsTypical: NavigationPreviewsFixture = {
  notifications: [
    notification("n1", "job_overdue", 12 * MINUTE, {
      issueTitle: "Checkout strings",
      targetLocales: ["de-DE"],
      dueAt: at(-3 * HOUR),
    }),
    notification(
      "n2",
      "sent_back",
      48 * MINUTE,
      {
        issueTitle: "cart.summary.total",
        commentExcerpt: "Please use the informal “du” here, as in the rest of the cart.",
      },
      "Mina Chen",
    ),
    notification(
      "n3",
      "query_answered",
      2 * HOUR,
      {
        issueTitle: "Is “Pro” the plan or the person?",
        commentExcerpt: "It is the plan, so keep it in English.",
      },
      "Otto Klein",
    ),
    notification("n4", "qa_errors_increased", 5 * HOUR, {
      issueTitle: "Mobile app",
      errorsChange: 8,
    }),
    notification(
      "n5",
      "job_assigned",
      DAY,
      { issueTitle: "Release notes 4.2", targetLocales: ["de-DE", "fr-FR"] },
      "Aiko Tanaka",
    ),
  ],
  jobs: [
    job("j1", "Checkout strings", {
      status: "waiting_for_review",
      kind: "review",
      dueAt: at(-2 * DAY),
    }),
    job("j2", "Onboarding emails", {
      status: "failed",
      projectName: "Lifecycle emails",
      updatedAt: at(-40 * MINUTE),
    }),
    job("j3", "Release notes 4.2", { status: "queued", dueAt: at(DAY) }),
    job("j4", "Help center: billing", { projectName: "Help center", dueAt: at(4 * DAY) }),
    job("j5", "Homepage hero", {}),
  ],
  queries: [
    query("WEB-41", "Is “Pro” the plan or the person?", "open", "P0", "Website", "de-DE", HOUR),
    query("MOB-12", "Button label is too long", "in_progress", "P1", "Mobile app", "fr-FR", DAY),
    query("WEB-38", "What does “seat” mean here?", "open", null, "Website", "ja-JP", 3 * DAY),
  ],
  reports: [
    report("project_mobile", "Mobile app", 32, 5),
    report("project_website", "Website", 7, 18),
    report("project_help", "Help center", 0, 2, "failed"),
    report("project_emails", "Lifecycle emails", 0, 0),
  ],
};

export const navigationPreviewsEmpty: NavigationPreviewsFixture = {
  notifications: [],
  jobs: [],
  queries: [],
  reports: [report("project_website", "Website", 0, 0)],
};

const LONG =
  "Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft homepage and checkout";

export const navigationPreviewsWorstCase: NavigationPreviewsFixture = {
  notifications: Array.from({ length: 14 }, (_, index) =>
    notification(
      `w${index}`,
      "query_answered",
      index * 40 * DAY,
      { issueTitle: LONG, commentExcerpt: `${LONG} ${LONG}` },
      LONG,
    ),
  ),
  jobs: Array.from({ length: 14 }, (_, index) =>
    job(`w${index}`, LONG, {
      projectName: LONG,
      status: index < 3 ? "failed" : "running",
      dueAt: at((index - 240) * DAY),
    }),
  ),
  queries: Array.from({ length: 6 }, (_, index) =>
    query(`WEB-${index + 1200}`, LONG, "open", "P0", LONG, "zh-Hant-TW", index * 40 * DAY),
  ),
  reports: Array.from({ length: 9 }, (_, index) =>
    report(`p${index}`, LONG, 124_000 - index, 98_000),
  ),
};
