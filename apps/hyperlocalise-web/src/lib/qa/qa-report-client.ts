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
import type { QaCheckPolicy } from "./qa-policy";
import type { QaScoringPolicy, QaUncountedReason, TranslationQaQuality } from "./qa-scoring";
import type { QaDomain } from "./quality-domains";
import type { MqmDimension, MqmFindingOrigin, MqmSeverity, MqmSubcategory } from "./mqm";
import type { TranslationQaEstimationSummary } from "./types";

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

export type WorkspaceQaReportRow = {
  projectId: string;
  projectName: string;
  cadence: "off" | "daily";
  lastRunAt: string | null;
  lastSuccessfulAt: string | null;
  /** Counts from the completed scan before `report`, when there is one. */
  previousSuccessful?: { errorCount: number; warningCount: number } | null;
  report: {
    id: string;
    projectId: string;
    trigger: string;
    status: string;
    segmentCount: number;
    findingCount: number;
    errorCount: number;
    warningCount: number;
    summary: {
      byCheckType: Record<string, number>;
      bySeverity: Record<string, number>;
      byLocale: Record<string, number>;
      checkVersion?: number;
      skippedChecksByLocale?: Record<string, string[]>;
      guidelineCheckHaltCode?: string;
      guidelineChecksIncomplete?: boolean;
      guidelineKnowledgeSkipped?: boolean;
    };
    errorCode: string | null;
    errorMessage: string | null;
    startedAt: string | null;
    completedAt: string | null;
    createdAt: string;
  } | null;
};

/** A finding's MQM classification, as go-svc scores it. */
export type QaFindingMqm = {
  dimension: MqmDimension | null;
  subcategory: MqmSubcategory | null;
  severity: MqmSeverity;
  /**
   * Points the finding costs in its scan's score: its severity's points times its dimension's
   * weight, or 0 when `charge` is not `charged`.
   */
  points: number;
  /**
   * How the score counts the finding: charged, a repeat of a charged error, a duplicate of
   * another finding on the segment, or unscored (a missing translation, or a low AI estimate
   * with no marked error). Missing on older go-svc responses.
   */
  charge?: "charged" | QaUncountedReason;
  origin: MqmFindingOrigin;
  /** UTF-16 offsets of the error in the translation. */
  spanStart: number | null;
  spanEnd: number | null;
  /** A reviewer changed the dimension, subcategory or severity. */
  classified: boolean;
  /** The finding's scan has an MQM score. */
  scored: boolean;
};

export type WorkspaceQaFinding = {
  id: string;
  runId: string;
  projectId: string;
  projectName: string;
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
  editorHref: string;
  passageId?: string | null;
  /** The guideline text the finding cites, once it is explained. */
  passageText?: string | null;
  reasoningAvailable?: boolean;
  status?: "open" | "ignored" | "resolved";
  ignoreReason?: string | null;
  issueIdentifier?: string | null;
  /** The issue someone sent this finding to Linear as. */
  linearIssue?: { identifier: string; url: string } | null;
  /** The same in Jira. */
  jiraIssue?: { identifier: string; url: string } | null;
  needsRecheck?: boolean;
  mqm?: QaFindingMqm;
};

export type ProjectQaSettings = {
  cadence: "off" | "daily";
  checks: QaCheckPolicy;
  scoring: QaScoringPolicy;
  lastRunAt: string | null;
  canRun: boolean;
  canManageSchedule: boolean;
  /** The project's target locales: the languages a check can set its own level for. */
  targetLocales?: string[];
};

export type ProjectQaSettingsUpdate = {
  cadence?: "off" | "daily";
  checks?: QaCheckPolicy;
  scoring?: QaScoringPolicy;
};

export type ProjectQaReport = {
  id: string;
  projectId: string;
  trigger: string;
  status: string;
  segmentCount: number;
  findingCount: number;
  errorCount: number;
  warningCount: number;
  summary: {
    byCheckType: Record<string, number>;
    bySeverity: Record<string, number>;
    byLocale: Record<string, number>;
    checkVersion?: number;
    skippedChecksByLocale?: Record<string, string[]>;
    guidelineCheckHaltCode?: string;
    guidelineChecksIncomplete?: boolean;
    guidelineKnowledgeSkipped?: boolean;
    quality?: TranslationQaQuality;
    estimation?: TranslationQaEstimationSummary;
    estimationIncomplete?: boolean;
    /** Segments the checks could not run on; they have no findings from this scan. */
    uncheckedSegmentCount?: number;
    /** Reviewer decisions from earlier scans did not carry over. */
    carryIncomplete?: boolean;
    /** The MQM score could not be calculated. */
    scoreUnavailable?: boolean;
    qualityDomain?: QaDomain;
  };
  errorCode: string | null;
  errorMessage: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  /** Last progress the scan reported. Absent from servers that predate the heartbeat. */
  updatedAt?: string;
};

export type ProjectQaFinding = {
  id: string;
  runId: string;
  projectId: string;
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
  editorHref: string;
  passageId?: string | null;
  /** The guideline text the finding cites, once it is explained. */
  passageText?: string | null;
  reasoningAvailable?: boolean;
  status?: "open" | "ignored" | "resolved";
  ignoreReason?: string | null;
  issueIdentifier?: string | null;
  /** The issue someone sent this finding to Linear as. */
  linearIssue?: { identifier: string; url: string } | null;
  /** The same in Jira. */
  jiraIssue?: { identifier: string; url: string } | null;
  needsRecheck?: boolean;
  mqm?: QaFindingMqm;
};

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
