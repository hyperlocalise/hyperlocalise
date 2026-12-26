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
import { DEFAULT_QA_POLICY } from "@/packages/qa/setting-checks/qa-policy";
import { delay, http, HttpResponse } from "msw";

import { MQM_SEVERITY_WEIGHTS, type MqmSeverity } from "@/packages/qa/setting-checks/mqm";
import type { ProjectQaReport } from "@/packages/qa/following-scans/qa-report";
import type { WorkspaceQaFinding } from "@/packages/qa/reviewing-findings/qa-finding";

import {
  qaDemoFindings,
  qaDemoProjectFindings,
  qaDemoProjectReports,
  qaDemoWorkspaceReports,
  qaWorstCaseFindings,
  qaWorstCaseProjectReports,
  qaWorstCaseWorkspaceReports,
} from "./qa-worst-case.fixture";
import {
  createQaReport,
  qaCleanReport,
  qaMqmReport,
  qaOlderReport,
  qaPartialReport,
  qaRunningReport,
  qaWebsiteReport,
  qaWorkspaceReports,
} from "@/packages/qa/following-scans/qa-reports.fixture";
import {
  createQaProjectSettings,
  qaProjectSettings,
} from "@/packages/qa/setting-checks/qa-settings.fixture";
import {
  qaMqmFindings,
  qaProjectFindings,
  qaWebsiteProjectId,
  qaNbspFindings,
  qaWhitespaceFinding,
  qaWorkspaceFindings,
} from "@/packages/qa/reviewing-findings/qa-findings.fixture";

type QaSettings = ReturnType<typeof createQaProjectSettings>;

type QaHandlerOptions = {
  workspaceReports?: typeof qaWorkspaceReports;
  workspaceFindings?: WorkspaceQaFinding[];
  projectReports?: ProjectQaReport[];
  projectFindings?: WorkspaceQaFinding[];
  settings?: QaSettings;
  wait?: "infinite";
  listError?: "error" | "unsupported";
  findingsError?: boolean;
  startScanError?: boolean;
  settingsError?: boolean;
  firstPageSize?: number;
};

function matchesFinding(finding: WorkspaceQaFinding, url: URL) {
  const projectId = url.searchParams.get("projectId");
  const locale = url.searchParams.get("locale");
  const checkType = url.searchParams.get("checkType");
  const severity = url.searchParams.get("severity");
  const status = url.searchParams.get("status");
  const search = url.searchParams.get("search")?.toLocaleLowerCase();
  if (projectId && projectId !== "all" && finding.projectId !== projectId) return false;
  if (locale && locale !== "all" && finding.targetLocale !== locale) return false;
  if (checkType && checkType !== "all" && finding.checkType !== checkType) return false;
  if (severity && severity !== "all" && finding.severity !== severity) return false;
  if (status && status !== "all" && (finding.status ?? "open") !== status) return false;
  if (search) {
    const texts = [finding.key, finding.sourceText, finding.targetText, finding.message];
    if (!texts.some((text) => text.toLocaleLowerCase().includes(search))) return false;
  }
  return true;
}

function pageFindings(findings: WorkspaceQaFinding[], url: URL, firstPageSize?: number) {
  const matched = findings.filter((finding) => matchesFinding(finding, url));
  const offset = Number(url.searchParams.get("offset") ?? 0);
  const limit = Number(url.searchParams.get("limit") ?? matched.length);
  let page = matched.slice(offset, offset + limit);
  if (firstPageSize && offset === 0) {
    page = page.slice(0, firstPageSize);
  }
  return {
    findings: page.map((finding) => ({ ...finding })),
    total: matched.length,
    limit,
    offset,
  };
}

export function createQaMswHandlers({
  workspaceReports = qaWorkspaceReports,
  workspaceFindings = qaWorkspaceFindings,
  projectReports = [qaWebsiteReport],
  projectFindings = qaProjectFindings,
  settings = qaProjectSettings,
  wait,
  listError,
  findingsError = false,
  startScanError = false,
  settingsError = false,
  firstPageSize,
}: QaHandlerOptions = {}) {
  const reports = structuredClone(workspaceReports);
  let findings = structuredClone(workspaceFindings);
  let projectRows = structuredClone(projectReports);
  let projectRowsFindings = structuredClone(projectFindings);
  let projectSettings = structuredClone(settings);

  async function maybeWait() {
    if (wait === "infinite") {
      await delay("infinite");
    }
  }

  function listFailure() {
    if (listError === "unsupported") {
      return HttpResponse.json(
        {
          error: "qa_scan_not_supported",
          message: "QA reports are available for native projects",
        },
        { status: 400 },
      );
    }
    return HttpResponse.json(
      { error: "qa_unavailable", message: "QA reports are unavailable" },
      { status: 500 },
    );
  }

  return [
    http.get("*/v1/orgs/:organizationSlug/qa-reports/findings", async ({ request }) => {
      await maybeWait();
      if (findingsError) {
        return HttpResponse.json(
          { error: "qa_unavailable", message: "QA findings are unavailable" },
          { status: 500 },
        );
      }
      return HttpResponse.json(pageFindings(findings, new URL(request.url), firstPageSize));
    }),
    http.post("*/v1/orgs/:organizationSlug/qa-reports/findings/review", async ({ request }) => {
      const body = (await request.json()) as {
        findingIds?: string[];
        status?: "open" | "ignored";
        reason?: string;
      };
      const ids = new Set(body.findingIds ?? []);
      const apply = (row: WorkspaceQaFinding) =>
        ids.has(row.id)
          ? {
              ...row,
              status: body.status ?? row.status,
              ignoreReason: body.status === "ignored" ? (body.reason ?? "") : null,
            }
          : row;
      findings = findings.map(apply);
      projectRowsFindings = projectRowsFindings.map(apply);
      return HttpResponse.json({
        findings: [...ids].map((id) => ({
          id,
          status: body.status,
          ignoreReason: body.status === "ignored" ? (body.reason ?? "") : "",
        })),
      });
    }),
    http.post(
      "*/v1/orgs/:organizationSlug/qa-reports/findings/:findingId/annotations",
      async ({ params, request }) => {
        const body = (await request.json()) as {
          dimension: NonNullable<WorkspaceQaFinding["mqm"]>["dimension"];
          subcategory?: NonNullable<WorkspaceQaFinding["mqm"]>["subcategory"];
          severity: MqmSeverity;
          spanStart?: number;
          spanEnd?: number;
          comment?: string;
        };
        const anchor = projectRowsFindings.find((row) => row.id === String(params.findingId));
        if (!anchor) return HttpResponse.json({ error: "qa_finding_not_found" }, { status: 404 });
        const marked =
          body.spanStart != null && body.spanEnd != null
            ? anchor.targetText.slice(body.spanStart, body.spanEnd)
            : "";
        const created: WorkspaceQaFinding = {
          ...anchor,
          id: `finding_annotation_${projectRowsFindings.length + 1}`,
          checkType: "reviewer_annotation",
          severity: body.severity === "major" || body.severity === "critical" ? "error" : "warning",
          category: "mqm",
          message: body.comment ?? "",
          relatedTokens: marked ? [marked] : [],
          status: "open",
          ignoreReason: null,
          issueIdentifier: null,
          mqm: {
            dimension: body.dimension,
            subcategory: body.subcategory ?? null,
            severity: body.severity,
            points: MQM_SEVERITY_WEIGHTS[body.severity],
            origin: "reviewer",
            spanStart: body.spanStart ?? null,
            spanEnd: body.spanEnd ?? null,
            classified: true,
            scored: true,
          },
        };
        const index = projectRowsFindings.indexOf(anchor);
        projectRowsFindings = [
          ...projectRowsFindings.slice(0, index + 1),
          created,
          ...projectRowsFindings.slice(index + 1),
        ];
        return HttpResponse.json({ finding: created }, { status: 201 });
      },
    ),
    http.patch(
      "*/v1/orgs/:organizationSlug/qa-reports/findings/:findingId/classification",
      async ({ params, request }) => {
        const body = (await request.json()) as
          | { reset: true }
          | {
              dimension: NonNullable<WorkspaceQaFinding["mqm"]>["dimension"];
              subcategory?: NonNullable<WorkspaceQaFinding["mqm"]>["subcategory"];
              severity: MqmSeverity;
            };
        const findingId = String(params.findingId);
        projectRowsFindings = projectRowsFindings.map((row) => {
          if (row.id !== findingId || !row.mqm) return row;
          if ("reset" in body) {
            const severity = row.severity === "error" ? "major" : "minor";
            return {
              ...row,
              mqm: {
                ...row.mqm,
                severity,
                points: MQM_SEVERITY_WEIGHTS[severity],
                classified: false,
              },
            };
          }
          return {
            ...row,
            mqm: {
              ...row.mqm,
              dimension: body.dimension,
              subcategory: body.subcategory ?? null,
              severity: body.severity,
              points: MQM_SEVERITY_WEIGHTS[body.severity],
              classified: true,
            },
          };
        });
        return HttpResponse.json({ finding: { id: findingId } });
      },
    ),
    http.delete("*/v1/orgs/:organizationSlug/qa-reports/findings/:findingId", ({ params }) => {
      const findingId = String(params.findingId);
      projectRowsFindings = projectRowsFindings.filter((row) => row.id !== findingId);
      return HttpResponse.json({ finding: { id: findingId, deleted: true } });
    }),
    http.patch(
      "*/v1/orgs/:organizationSlug/qa-reports/findings/:findingId",
      async ({ params, request }) => {
        const body = (await request.json()) as { status?: "open" | "ignored"; reason?: string };
        const findingId = String(params.findingId);
        const apply = (row: WorkspaceQaFinding) =>
          row.id === findingId
            ? {
                ...row,
                status: body.status ?? row.status,
                ignoreReason: body.status === "ignored" ? (body.reason ?? "") : null,
              }
            : row;
        findings = findings.map(apply);
        projectRowsFindings = projectRowsFindings.map(apply);
        const updated = findings.find((row) => row.id === findingId);
        return HttpResponse.json({ finding: updated ?? null });
      },
    ),
    http.post("*/v1/orgs/:organizationSlug/qa-reports/findings/promote", async ({ request }) => {
      const body = (await request.json()) as { findingIds?: string[] };
      return HttpResponse.json(
        promote(body.findingIds ?? [], findings, (next) => {
          findings = next;
        }),
      );
    }),
    http.post(
      "*/v1/orgs/:organizationSlug/projects/:projectId/qa-reports/findings/promote",
      async ({ request }) => {
        const body = (await request.json()) as { findingIds?: string[] };
        return HttpResponse.json(
          promote(body.findingIds ?? [], projectRowsFindings, (next) => {
            projectRowsFindings = next;
          }),
        );
      },
    ),
    http.get(
      "*/v1/orgs/:organizationSlug/projects/:projectId/qa-reports/last-successful",
      async ({ request }) => {
        await maybeWait();
        const beforeRunId = new URL(request.url).searchParams.get("beforeRunId");
        const beforeIndex = projectRows.findIndex((row) => row.id === beforeRunId);
        const report =
          beforeIndex < 0
            ? undefined
            : projectRows.slice(beforeIndex).find((row) => row.status === "succeeded");
        return HttpResponse.json(report ?? null);
      },
    ),
    http.get(
      "*/v1/orgs/:organizationSlug/projects/:projectId/qa-reports/:runId",
      async ({ params, request }) => {
        await maybeWait();
        if (findingsError) {
          return HttpResponse.json(
            { error: "qa_unavailable", message: "QA findings are unavailable" },
            { status: 500 },
          );
        }
        const runId = String(params.runId);
        const report = projectRows.find((row) => row.id === runId);
        if (!report) {
          return HttpResponse.json({ error: "qa_run_not_found" }, { status: 404 });
        }
        const runFindings = projectRowsFindings.filter((row) => row.runId === runId);
        return HttpResponse.json({
          report,
          ...pageFindings(runFindings, new URL(request.url), firstPageSize),
        });
      },
    ),
    http.patch(
      "*/v1/orgs/:organizationSlug/projects/:projectId/qa-reports/settings",
      async ({ request }) => {
        if (settingsError) {
          return HttpResponse.json(
            { error: "qa_settings_failed", message: "Could not save QA settings" },
            { status: 500 },
          );
        }
        const body = (await request.json()) as {
          cadence?: "off" | "daily";
          checks?: QaSettings["checks"];
        };
        projectSettings = {
          ...projectSettings,
          ...(body.cadence ? { cadence: body.cadence } : {}),
          ...(body.checks ? { checks: body.checks } : {}),
        };
        return HttpResponse.json({ settings: projectSettings });
      },
    ),
    http.get("*/v1/orgs/:organizationSlug/projects/:projectId/qa-reports", async () => {
      await maybeWait();
      if (listError) return listFailure();
      return HttpResponse.json({
        reports: projectRows,
        settings: projectSettings,
      });
    }),
    http.get("*/v1/orgs/:organizationSlug/qa-reports", async () => {
      await maybeWait();
      if (listError) return listFailure();
      return HttpResponse.json({ reports });
    }),
    http.post("*/api/orgs/:organizationSlug/projects/:projectId/qa-reports", async () => {
      if (startScanError) {
        return HttpResponse.json({ error: "scan_failed" }, { status: 500 });
      }
      const started = createQaReport({
        id: "run_started",
        projectId: qaWebsiteProjectId,
        status: "running",
        segmentCount: qaWebsiteReport.segmentCount,
        createdAt: "2026-10-03T00:00:00.000Z",
        startedAt: "2026-10-03T00:00:00.000Z",
      });
      projectRows = [started, ...projectRows];
      return HttpResponse.json({ report: started });
    }),
    http.post(
      "*/api/orgs/:organizationSlug/projects/:projectId/qa-reports/:runId/stop",
      async ({ params }) => {
        const row = projectRows.find((report) => report.id === params.runId);
        if (!row) {
          return HttpResponse.json({ error: "qa_scan_not_found" }, { status: 404 });
        }
        if (row.status !== "running") {
          return HttpResponse.json({ error: "qa_scan_not_running" }, { status: 409 });
        }
        const stopped = {
          ...row,
          status: "failed",
          errorCode: "qa_scan_cancelled",
          completedAt: "2026-10-03T00:05:00.000Z",
        };
        projectRows = projectRows.map((report) => (report.id === row.id ? stopped : report));
        return HttpResponse.json({ report: stopped });
      },
    ),
  ];
}

function promote(
  ids: string[],
  findings: WorkspaceQaFinding[],
  replace: (next: WorkspaceQaFinding[]) => void,
) {
  const results = ids.map((findingId, index) => ({
    findingId,
    issueId: `issue_${index + 1}`,
    identifier: `WEB-${21 + index}`,
    created: true,
  }));
  const identifiers = new Map(results.map((result) => [result.findingId, result.identifier]));
  replace(
    findings.map((row) =>
      identifiers.has(row.id) ? { ...row, issueIdentifier: identifiers.get(row.id) } : row,
    ),
  );
  return { results };
}

export const qaWorkspaceMswHandlers = createQaMswHandlers();

export const qaWorkspaceEmptyMswHandlers = createQaMswHandlers({
  workspaceReports: [],
  workspaceFindings: [],
});

/** Every project's only scan failed, is still running, or never started. */
export const qaWorkspaceNoCompletedScanMswHandlers = createQaMswHandlers({
  workspaceReports: qaWorkspaceReports
    .filter((row) => row.report?.status !== "succeeded")
    .map((row) => ({ ...row, lastSuccessfulAt: null })),
  workspaceFindings: [],
});

export const qaWorkspaceLoadingMswHandlers = createQaMswHandlers({ wait: "infinite" });

export const qaWorkspaceErrorMswHandlers = createQaMswHandlers({ listError: "error" });

export const qaWorkspaceFindingsErrorMswHandlers = createQaMswHandlers({ findingsError: true });

export const qaWorkspaceLoadMoreMswHandlers = createQaMswHandlers({ firstPageSize: 1 });

export const qaWorkspaceWhitespaceMswHandlers = createQaMswHandlers({
  workspaceFindings: [qaWhitespaceFinding],
});

export const qaWorkspaceManyFindingsMswHandlers = createQaMswHandlers({
  workspaceFindings: [...qaNbspFindings, ...qaWorkspaceFindings],
});

export const qaProjectMswHandlers = createQaMswHandlers();

export const qaProjectCleanMswHandlers = createQaMswHandlers({
  projectReports: [qaCleanReport],
  projectFindings: [],
});

export const qaProjectRunningMswHandlers = createQaMswHandlers({
  projectReports: [{ ...qaRunningReport, projectId: qaWebsiteProjectId }],
  projectFindings: [],
});

/** A scan that is running when the page opens and done when the page asks again. */
export function qaProjectFinishingMswHandlers() {
  let asked = 0;
  return [
    http.get("*/v1/orgs/:organizationSlug/projects/:projectId/qa-reports", () => {
      asked += 1;
      // Without a response, the finished scan below answers.
      if (asked > 1) return undefined;
      return HttpResponse.json({
        reports: [{ ...qaRunningReport, projectId: qaWebsiteProjectId, id: qaWebsiteReport.id }],
        settings: qaProjectSettings,
      });
    }),
    ...createQaMswHandlers(),
  ];
}

/** A running scan whose last progress was long ago, so the page offers to stop it. */
export const createQaProjectStalledMswHandlers = () =>
  createQaMswHandlers({
    projectReports: [
      { ...qaRunningReport, projectId: qaWebsiteProjectId, updatedAt: "2026-10-02T01:05:00.000Z" },
      qaWebsiteReport,
    ],
    projectFindings: [],
  });

export const qaProjectStalledMswHandlers = createQaProjectStalledMswHandlers();

export const qaProjectFailedMswHandlers = createQaMswHandlers({
  projectReports: [
    createQaReport({
      id: "run_failed",
      projectId: qaWebsiteProjectId,
      status: "failed",
      errorCode: "qa_scan_processing_failed",
      errorMessage: "private source text must not appear in the UI",
      createdAt: "2026-10-02T08:00:00.000Z",
      completedAt: "2026-10-02T08:01:00.000Z",
    }),
    createQaReport({
      id: "run_previous_success",
      projectId: qaWebsiteProjectId,
      status: "succeeded",
      createdAt: "2026-10-01T08:00:00.000Z",
      completedAt: "2026-10-01T08:04:00.000Z",
    }),
  ],
  projectFindings: [],
});

export const qaProjectNotScannedMswHandlers = createQaMswHandlers({
  projectReports: [],
  projectFindings: [],
  settings: createQaProjectSettings({ cadence: "off", lastRunAt: null }),
});

export const qaProjectUnsupportedMswHandlers = createQaMswHandlers({
  listError: "unsupported",
});

export const qaProjectErrorMswHandlers = createQaMswHandlers({ listError: "error" });

export const qaProjectFindingsErrorMswHandlers = createQaMswHandlers({ findingsError: true });

export const qaProjectPartialMswHandlers = createQaMswHandlers({
  projectReports: [qaPartialReport],
  projectFindings: [],
});

export const qaProjectHistoryMswHandlers = createQaMswHandlers({
  projectReports: [qaWebsiteReport, qaOlderReport],
});

export const qaProjectLoadingMswHandlers = createQaMswHandlers({ wait: "infinite" });

export const qaProjectSettingsErrorMswHandlers = createQaMswHandlers({
  settingsError: true,
  settings: createQaProjectSettings({ cadence: "off" }),
});

export const qaProjectRunErrorMswHandlers = createQaMswHandlers({ startScanError: true });

export const qaProjectLockedMswHandlers = createQaMswHandlers({
  settings: createQaProjectSettings({ canRun: false, canManageSchedule: false }),
});

export const qaProjectMqmMswHandlers = createQaMswHandlers({
  projectReports: [qaMqmReport],
  projectFindings: qaMqmFindings,
  settings: createQaProjectSettings(),
});

export const qaDemoMswHandlers = createQaMswHandlers({
  workspaceReports: qaDemoWorkspaceReports,
  workspaceFindings: qaDemoFindings,
  projectReports: qaDemoProjectReports,
  projectFindings: qaDemoProjectFindings,
  settings: createQaProjectSettings({
    checks: { ...DEFAULT_QA_POLICY, numbers_mismatch: { enabled: true, severity: "error" } },
    targetLocales: ["de-DE", "fr-FR"],
  }),
});

export const qaWorstCaseMswHandlers = createQaMswHandlers({
  workspaceReports: qaWorstCaseWorkspaceReports,
  workspaceFindings: qaWorstCaseFindings,
  projectReports: qaWorstCaseProjectReports,
  projectFindings: qaWorstCaseFindings,
});
