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
import { z } from "zod";

import { qaDomains } from "@/packages/qa/setting-checks/quality-domains";
import {
  qaPolicyForLocale,
  resolveQaPolicy,
  type QaCheckPolicy,
  type QaCheckSetting,
} from "@/packages/qa/setting-checks/qa-policy";
import {
  mqmSeverities,
  resolveQaScoringPolicy,
  type TranslationQaQuality,
} from "@/packages/qa/setting-checks/qa-scoring";
import { validateScanSegment } from "@/lib/qa/scan-segment-validation";
import {
  translationQaCheckTypes,
  type TranslationQaCheckType,
} from "@/packages/qa/setting-checks/qa-check";

import { resolveProject } from "./workspace-resolvers";
import { localeField, projectField, sourcePathField } from "./workspace-tool-fields";
import {
  CHANGE_TOOL,
  CREATE_TOOL,
  invalidInput,
  isGoSvcStatus,
  nothingToChange,
  READ_TOOL,
  registerWorkspaceTool,
  WorkspaceToolError,
  type WorkspaceToolContext,
  type WorkspaceToolRegistry,
} from "./workspace-tool";

const DEFAULT_FINDINGS = 50;

const checkTypeField = z.enum(translationQaCheckTypes);

/** The parts of go-svc's QA answers these tools read (apps/go-svc/qa-report-project.go). */
type QaRun = {
  id: string;
  trigger: string;
  status: string;
  segmentCount: number;
  findingCount: number;
  errorCount: number;
  warningCount: number;
  errorCode: string | null;
  summary: {
    byLocale?: Record<string, number>;
    byCheckType?: Record<string, number>;
    quality?: TranslationQaQuality | null;
    estimation?: Record<string, unknown> | null;
    estimationIncomplete?: boolean;
    grammarIncomplete?: boolean;
  } | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
};

type QaFinding = {
  id: string;
  key: string;
  sourcePath: string | null;
  targetLocale: string;
  checkType: string;
  severity: string;
  message: string;
  sourceText: string;
  targetText: string;
  status?: string;
  ignoreReason?: string | null;
  issueIdentifier?: string | null;
  linearIssue?: { identifier: string; url: string } | null;
  jiraIssue?: { identifier: string; url: string } | null;
  needsRecheck?: boolean;
};

type QaSettings = {
  cadence: string;
  checks: Partial<QaCheckPolicy>;
  scoring: unknown;
  lastRunAt: string | null;
  canRun: boolean;
  canManageSchedule: boolean;
};

function runOf(run: QaRun) {
  const summary = run.summary ?? {};
  return {
    id: run.id,
    trigger: run.trigger,
    status: run.status,
    segmentCount: run.segmentCount,
    findingCount: run.findingCount,
    errorCount: run.errorCount,
    warningCount: run.warningCount,
    errorCode: run.errorCode,
    byLocale: summary.byLocale ?? {},
    byCheckType: summary.byCheckType ?? {},
    ...(summary.quality
      ? {
          quality: {
            score: summary.quality.score,
            threshold: summary.quality.threshold,
            passed: summary.quality.passed,
            byLocale: Object.fromEntries(
              Object.entries(summary.quality.byLocale).map(([locale, { score, passed }]) => [
                locale,
                { score, passed },
              ]),
            ),
          },
        }
      : {}),
    ...(summary.estimation
      ? {
          estimation: {
            averageScore: summary.estimation.averageScore,
            threshold: summary.estimation.threshold,
            belowThresholdCount: summary.estimation.belowThresholdCount,
            estimatedCount: summary.estimation.estimatedCount,
            segmentCount: summary.estimation.segmentCount,
          },
        }
      : {}),
    ...(summary.estimationIncomplete ? { estimationIncomplete: true } : {}),
    ...(summary.grammarIncomplete ? { grammarIncomplete: true } : {}),
    startedAt: run.startedAt,
    completedAt: run.completedAt,
    createdAt: run.createdAt,
  };
}

function findingOf(finding: QaFinding) {
  return {
    id: finding.id,
    key: finding.key,
    sourcePath: finding.sourcePath,
    targetLocale: finding.targetLocale,
    checkType: finding.checkType,
    severity: finding.severity,
    message: finding.message,
    sourceText: finding.sourceText,
    targetText: finding.targetText,
    status: finding.status ?? "open",
    ignoreReason: finding.ignoreReason ?? null,
    issueIdentifier: finding.issueIdentifier ?? null,
    linearIssue: finding.linearIssue ?? null,
    jiraIssue: finding.jiraIssue ?? null,
    needsRecheck: finding.needsRecheck ?? false,
  };
}

function settingsOf(settings: QaSettings) {
  return {
    cadence: settings.cadence,
    checks: resolveQaPolicy(settings.checks),
    scoring: resolveQaScoringPolicy(settings.scoring),
    lastRunAt: settings.lastRunAt,
    canRun: settings.canRun,
    canManageSchedule: settings.canManageSchedule,
  };
}

async function listRuns({ client, org, signal }: WorkspaceToolContext, projectId: string) {
  return (await client.qaReport.project.list(org, projectId, { signal })) as unknown as {
    reports: QaRun[];
    settings: QaSettings;
  };
}

/** Falls back when the member may not read it: a check still runs, on the defaults. */
async function orIfForbidden<T>(read: Promise<T>, fallback: T): Promise<T> {
  try {
    return await read;
  } catch (error) {
    if (isGoSvcStatus(error, 403)) return fallback;
    throw error;
  }
}

const placeholderSettingsSchema = z
  .object({
    messageFormat: z.enum(["auto", "icu", "i18next"]),
    placeholderPatterns: z.array(z.string()),
  })
  .nullable();

/** A file's saved placeholder syntax and patterns, or null when there is no such file. */
async function readPlaceholderSettings(
  { client, org, signal }: WorkspaceToolContext,
  projectId: string,
  sourcePath: string,
) {
  const { settings } = await client.project.fileSettings(
    org,
    projectId,
    { sourcePath, kind: "placeholder" },
    { signal },
  );
  return placeholderSettingsSchema.parse(settings);
}

export function registerQaMcpTools(registry: WorkspaceToolRegistry) {
  registerWorkspaceTool(
    registry,
    "qa_start",
    {
      title: "Start a QA scan",
      description:
        "Start a translation QA scan of a whole native project. It answers at once with the scan queued; read the result later with qa_report. Refused while another scan of the project is running.",
      annotations: CREATE_TOOL,
      input: z.object({ project: projectField }),
    },
    async ({ project }, context) => {
      const { client, org, signal } = context;
      const { id } = await resolveProject(context, project);
      const { run } = await client.qaReport.project.start(org, id, { signal });
      return { runId: run.id, status: run.status };
    },
  );

  registerWorkspaceTool(
    registry,
    "qa_reports",
    {
      title: "List QA scans",
      description:
        "A native project's translation QA scans, newest first, with error and warning counts, plus the project's QA settings. Use it for QA status or to find a scan's ID, then read its findings with qa_report.",
      annotations: READ_TOOL,
      input: z.object({ project: projectField }),
    },
    async ({ project }, context) => {
      const { id } = await resolveProject(context, project);
      const { reports, settings } = await listRuns(context, id);
      return { reports: reports.map(runOf), settings: settingsOf(settings) };
    },
  );

  registerWorkspaceTool(
    registry,
    "qa_report",
    {
      title: "Read QA findings",
      description:
        "One QA scan's findings: what is wrong per string, locale and check, with source and translation. Defaults to the latest scan. A scan that is queued or running has no complete findings yet; check `report.status`.",
      annotations: READ_TOOL,
      input: z.object({
        project: projectField,
        run: z
          .string()
          .trim()
          .min(1)
          .max(256)
          .optional()
          .describe("The scan's ID (default: the latest)."),
        locale: localeField.optional().describe("Only this target locale's findings."),
        checkType: checkTypeField.optional().describe("Only findings from this check."),
        severity: z.enum(["error", "warning"]).optional(),
        status: z
          .enum(["open", "ignored", "resolved"])
          .optional()
          .describe("Only findings in this review state."),
        limit: z.int().min(1).max(100).optional().describe("Findings to list (default 50)."),
        offset: z.int().min(0).optional().describe("Findings to skip."),
      }),
    },
    async ({ project, run, limit, ...filters }, context) => {
      const { client, org, signal } = context;
      const { id } = await resolveProject(context, project);
      const runId = run ?? (await listRuns(context, id)).reports[0]?.id;
      if (!runId) {
        throw new WorkspaceToolError(
          "qa_report_not_found",
          "This project has no QA scans yet. Start one with qa_start.",
        );
      }
      const page = (await client.qaReport.project.get(
        org,
        id,
        runId,
        { ...filters, limit: limit ?? DEFAULT_FINDINGS },
        { signal },
      )) as unknown as { report: QaRun; findings: QaFinding[]; total: number };
      return {
        report: runOf(page.report),
        findings: page.findings.map(findingOf),
        total: page.total,
      };
    },
  );

  registerWorkspaceTool(
    registry,
    "qa_review_finding",
    {
      title: "Review a QA finding",
      description:
        "Ignore a QA finding with a reason, or reopen an ignored one. Give a reason the team will understand.",
      annotations: CHANGE_TOOL,
      input: z.object({
        finding: z.string().trim().min(1).max(256).describe("The finding's ID, from qa_report."),
        status: z.enum(["open", "ignored"]).describe("Reopen it, or ignore it."),
        reason: z
          .string()
          .trim()
          .min(1)
          .max(1000)
          .optional()
          .describe("Why it is ignored. Required when ignoring."),
      }),
    },
    async ({ finding, status, reason }, { client, org, signal }) => {
      if (status === "ignored" && !reason) {
        throw invalidInput("A reason is required to ignore a finding.");
      }
      await client.qaReport.findings.review(
        org,
        finding,
        { status, reason: reason ?? "" },
        { signal },
      );
      return { finding: { id: finding, status } };
    },
  );

  registerWorkspaceTool(
    registry,
    "qa_promote_findings",
    {
      title: "File issues for QA findings",
      description:
        "File issues for QA findings so people can fix them. A finding that already has an issue is linked, not duplicated.",
      annotations: CREATE_TOOL,
      input: z.object({
        project: projectField,
        findings: z
          .array(z.string().trim().min(1).max(256))
          .min(1)
          .max(100)
          .describe("Finding IDs, at most 100."),
      }),
    },
    async ({ project, findings }, context) => {
      const { client, org, signal } = context;
      const { id } = await resolveProject(context, project);
      const { results } = (await client.qaReport.project.promoteFindings(
        org,
        id,
        { findingIds: findings },
        { signal },
      )) as unknown as {
        results: { findingId: string; issueId: string; identifier: string; created: boolean }[];
      };
      const created = results.filter((result) => result.created).length;
      return { results, created, linked: results.length - created };
    },
  );

  registerWorkspaceTool(
    registry,
    "qa_update_settings",
    {
      title: "Update QA settings",
      description:
        "Change a native project's QA settings: the daily scan, which checks run and how severe they are, or quality scoring. Fields left out stay as they are. Confirm with the user first.",
      annotations: CHANGE_TOOL,
      input: z.object({
        project: projectField,
        cadence: z.enum(["off", "daily"]).optional().describe("Run a scan every day, or not."),
        checks: z
          .partialRecord(
            checkTypeField,
            z.object({
              enabled: z.boolean().optional(),
              severity: z.enum(["error", "warning"]).optional(),
            }),
          )
          .optional()
          .describe('Checks to change, such as {"spelling": {"severity": "warning"}}.'),
        scoring: z
          .object({
            enabled: z.boolean().optional().describe("Whether scans get an MQM quality score."),
            passThreshold: z.number().min(0).max(100).optional().describe("Lowest passing score."),
            penalties: z
              .partialRecord(checkTypeField, z.enum(mqmSeverities))
              .optional()
              .describe("Penalty per check. Only the checks named change."),
            estimationThreshold: z
              .number()
              .min(0)
              .max(100)
              .optional()
              .describe("Segments whose AI quality estimate is below this become findings."),
            domain: z.enum(qaDomains).optional().describe("What the content is about."),
          })
          .optional(),
      }),
    },
    async ({ project, cadence, checks, scoring }, context) => {
      if (cadence === undefined && !checks && !scoring) throw nothingToChange();
      const { client, org, signal } = context;
      const { id } = await resolveProject(context, project);
      const { settings: current } = await listRuns(context, id);
      const changed: string[] = [];
      if (cadence !== undefined && cadence !== current.cadence) changed.push("cadence");

      // go-svc replaces both policies whole, so send the current ones with the changes on top.
      const policy = resolveQaPolicy(current.checks);
      let checksChanged = false;
      for (const [check, change] of Object.entries(checks ?? {})) {
        const type = check as TranslationQaCheckType;
        const next: QaCheckSetting = {
          ...policy[type],
          ...(change.enabled === undefined ? {} : { enabled: change.enabled }),
          ...(change.severity === undefined ? {} : { severity: change.severity }),
        };
        if (next.enabled === policy[type].enabled && next.severity === policy[type].severity) {
          continue;
        }
        policy[type] = next;
        checksChanged = true;
        changed.push(check);
      }

      const scoringBefore = resolveQaScoringPolicy(current.scoring);
      const scoringNext = resolveQaScoringPolicy({
        ...scoringBefore,
        ...scoring,
        penalties: { ...scoringBefore.penalties, ...scoring?.penalties },
      });
      const scoringChanges = [
        ...(["enabled", "passThreshold", "estimationThreshold", "domain"] as const)
          .filter((field) => scoringNext[field] !== scoringBefore[field])
          .map((field) => `scoring.${field}`),
        ...Object.entries(scoringNext.penalties)
          .filter(
            ([check, penalty]) =>
              scoringBefore.penalties[check as TranslationQaCheckType] !== penalty,
          )
          .map(([check]) => `scoring.penalties.${check}`),
      ];
      changed.push(...scoringChanges);
      if (changed.length === 0) return { settings: settingsOf(current), changed };

      const { settings } = (await client.qaReport.project.updateSettings(
        org,
        id,
        {
          ...(changed.includes("cadence") ? { cadence } : {}),
          ...(checksChanged ? { checks: policy } : {}),
          ...(scoringChanges.length > 0 ? { scoring: scoringNext } : {}),
        },
        { signal },
      )) as unknown as { settings: QaSettings };
      return { settings: settingsOf(settings), changed };
    },
  );

  registerWorkspaceTool(
    registry,
    "validate_segment",
    {
      title: "Check one translation",
      description:
        "Run the project's QA checks on one source and translation pair without saving anything: placeholders, format, length, spelling, punctuation and the other checks the project turns on. `blockingCount` counts the errors to fix before saving. Glossary terms are not checked here; look them up with concordance.",
      annotations: READ_TOOL,
      input: z.object({
        project: projectField,
        sourcePath: sourcePathField.optional().describe("The string's file, for its format."),
        sourceText: z.string().min(1).max(100_000),
        targetText: z.string().max(100_000).describe("The translation to check."),
        targetLocale: localeField.describe("The locale the translation is in."),
        maxLength: z.int().min(1).max(100_000).optional().describe("The string's character limit."),
        messageFormat: z
          .enum(["auto", "icu", "i18next"])
          .optional()
          .describe("Placeholder syntax; the file's own setting when omitted."),
      }),
    },
    async ({ project, sourcePath, messageFormat, ...segment }, context) => {
      const { client, org, signal } = context;
      const { id } = await resolveProject(context, project);
      // The QA settings route is only for the owning team; this one also serves shared projects.
      const [detail, file, accepted] = await Promise.all([
        client.project.get(org, id, { signal }),
        sourcePath ? readPlaceholderSettings(context, id, sourcePath) : null,
        orIfForbidden(
          client.dictionary.project.resolvedWords(org, id, segment.targetLocale, { signal }),
          null,
        ),
      ]);
      const format = messageFormat ?? file?.messageFormat;
      const result = await validateScanSegment(
        {
          ...segment,
          sourcePath,
          messageFormat: format === "auto" ? undefined : format,
          placeholderPatterns: file?.placeholderPatterns ?? detail.placeholderPatterns,
        },
        accepted
          ? { words: accepted.words, caseSensitiveWords: accepted.caseSensitiveWords ?? [] }
          : undefined,
        qaPolicyForLocale(resolveQaPolicy(detail.qaChecks), segment.targetLocale),
        { signal },
      );
      return {
        checks: result.checks,
        skippedModes: result.skippedChecks,
        blockingCount: result.checks.filter((check) => check.severity === "error").length,
      };
    },
  );

  registerWorkspaceTool(
    registry,
    "concordance",
    {
      title: "Look up terms and past translations",
      description:
        "Find the glossary terms and translation memory matches a native project has for a source text and target locale. Run it before translating, so the wording matches what the team already uses.",
      annotations: READ_TOOL,
      input: z.object({
        project: projectField,
        sourceText: z.string().trim().min(1).max(100_000).describe("The source text to look up."),
        targetLocale: localeField.describe("The locale to translate into."),
        sourceLocale: localeField
          .optional()
          .describe("The source locale; the project's own when omitted."),
      }),
    },
    async ({ project, sourceText, targetLocale, sourceLocale }, context) => {
      const { client, org, signal } = context;
      const record = await resolveProject(context, project);
      const from = sourceLocale ?? record.sourceLocale;
      if (!from) throw invalidInput("This project has no source locale. Pass sourceLocale.");
      const { concordance } = await client.cat.concordance(
        org,
        record.id,
        { sourceLocale: from, targetLocale, sourceText },
        { signal },
      );
      return {
        glossaryTerms: concordance.glossaryTerms,
        translationMemoryMatches: concordance.translationMemoryMatches,
      };
    },
  );
}
