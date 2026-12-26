/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License 1.1,
 * use of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { apiClient } from "@/lib/api-client-instance";
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import type {
  ProjectQaReport,
  WorkspaceQaReportRow,
} from "@/packages/qa/following-scans/qa-report";
import type {
  ProjectQaFinding,
  WorkspaceQaFinding,
} from "@/packages/qa/reviewing-findings/qa-finding";
import type {
  ProjectQaSettings,
  ProjectQaSettingsUpdate,
} from "@/packages/qa/setting-checks/qa-settings";

type OrgParams = { organizationSlug: string };
type ProjectParams = OrgParams & { projectId: string };
type RunParams = ProjectParams & { runId: string };
type PageQuery = { limit?: string; offset?: string };
type WorkspaceFindingsQuery = PageQuery & {
  projectId?: string;
  locale?: string;
  checkType?: string;
  severity?: string;
  status?: string;
  /** Text in the key, source, translation or message. */
  search?: string;
};

type QaReportResponse<T> = Omit<Response, "json"> & { json(): Promise<T> };
type StartScanInput = { param: ProjectParams };

function pageQuery(query: PageQuery) {
  return {
    ...(query.limit ? { limit: Number(query.limit) } : {}),
    ...(query.offset ? { offset: Number(query.offset) } : {}),
  };
}

export function createProjectQaReportClient(goSvcClient: GoSvcClient) {
  return {
    listReports: ({ param }: { param: ProjectParams }) =>
      goSvcClient.qaReport.project.list(param.organizationSlug, param.projectId) as Promise<{
        reports: ProjectQaReport[];
        settings: ProjectQaSettings;
      }>,

    getLastSuccessful: ({ param, beforeRunId }: { param: ProjectParams; beforeRunId: string }) =>
      goSvcClient.qaReport.project.lastSuccessful(param.organizationSlug, param.projectId, {
        beforeRunId,
      }) as Promise<ProjectQaReport | null>,

    startScan: async ({ param }: StartScanInput) =>
      apiClient.api.orgs[":organizationSlug"].projects[":projectId"]["qa-reports"].$post({
        param,
      }) as Promise<QaReportResponse<{ report: ProjectQaReport }>>,

    stopScan: async ({ param }: { param: RunParams }) =>
      apiClient.api.orgs[":organizationSlug"].projects[":projectId"]["qa-reports"][
        ":runId"
      ].stop.$post({
        param,
      }) as Promise<QaReportResponse<{ report: ProjectQaReport }>>,

    updateSettings: ({ param, json }: { param: ProjectParams; json: ProjectQaSettingsUpdate }) =>
      goSvcClient.qaReport.project.updateSettings(
        param.organizationSlug,
        param.projectId,
        json,
      ) as Promise<{
        settings: ProjectQaSettings;
      }>,

    getRun: ({
      param,
      query = {},
    }: {
      param: RunParams;
      query?: PageQuery & {
        locale?: string;
        checkType?: string;
        severity?: string;
        status?: string;
        /** Text in the key, source, translation or message. */
        search?: string;
      };
    }) =>
      goSvcClient.qaReport.project.get(param.organizationSlug, param.projectId, param.runId, {
        ...pageQuery(query),
        ...(query.locale ? { locale: query.locale } : {}),
        ...(query.checkType ? { checkType: query.checkType } : {}),
        ...(query.severity ? { severity: query.severity } : {}),
        ...(query.status ? { status: query.status } : {}),
        ...(query.search ? { search: query.search } : {}),
      }) as Promise<{
        report: ProjectQaReport;
        findings: ProjectQaFinding[];
        total: number;
        limit: number;
        offset: number;
      }>,

    latestFindings: ({
      param,
      query,
    }: {
      param: ProjectParams;
      query: PageQuery & { locale: string; sourcePath?: string };
    }) =>
      goSvcClient.qaReport.project.latestFindings(param.organizationSlug, param.projectId, {
        ...pageQuery(query),
        locale: query.locale,
        ...(query.sourcePath ? { sourcePath: query.sourcePath } : {}),
      }) as Promise<{
        runId: string | null;
        findings: Array<{
          translationKeyId: string | null;
          key: string;
          sourcePath: string | null;
          targetLocale: string;
          checkType: string;
          severity: "error" | "warning";
          category: string;
          message: string;
          relatedTokens: string[];
          sourceText: string;
          targetText: string;
        }>;
      }>,

    promoteFindings: ({ param, json }: { param: ProjectParams; json: { findingIds: string[] } }) =>
      goSvcClient.qaReport.project.promoteFindings(
        param.organizationSlug,
        param.projectId,
        json,
      ) as Promise<{
        results: Array<{
          findingId: string;
          issueId: string;
          identifier: string;
          created: boolean;
        }>;
      }>,
  };
}

export function createWorkspaceQaReportClient(goSvcClient: GoSvcClient) {
  return {
    listReports: ({ param }: { param: OrgParams }) =>
      goSvcClient.qaReport.list(param.organizationSlug) as Promise<{
        reports: WorkspaceQaReportRow[];
      }>,

    listFindings: ({ param, query = {} }: { param: OrgParams; query?: WorkspaceFindingsQuery }) =>
      goSvcClient.qaReport.findings.list(param.organizationSlug, {
        ...pageQuery(query),
        ...(query.projectId ? { projectId: query.projectId } : {}),
        ...(query.locale ? { locale: query.locale } : {}),
        ...(query.checkType ? { checkType: query.checkType } : {}),
        ...(query.severity ? { severity: query.severity } : {}),
        ...(query.status ? { status: query.status } : {}),
        ...(query.search ? { search: query.search } : {}),
      }) as Promise<{
        findings: WorkspaceQaFinding[];
        total: number;
        limit: number;
        offset: number;
      }>,

    promoteFindings: ({ param, json }: { param: OrgParams; json: { findingIds: string[] } }) =>
      goSvcClient.qaReport.findings.promote(param.organizationSlug, json) as Promise<{
        results: Array<{
          findingId: string;
          issueId: string;
          identifier: string;
          created: boolean;
        }>;
      }>,
  };
}
