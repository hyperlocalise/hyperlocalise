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

import type { VisualTmsImportMode, VisualTmsProvider } from "../../schema/types";
import type { VisualWorkflowNodeExecutionResult } from "../execution-result";
import { loadWorkflowStoredFile } from "../file-nodes";
import { parseWorkflowDueAt } from "../localization-actions";
import { parseWorkflowList } from "../parse-workflow-list";
import { importTmsTranslations, type TmsTranslationFile } from "./import-tms-translations";
import { loadTmsProjectFile } from "./load-tms-project-file";
import { matchTmsLanguage } from "./match-tms-language";
import { openTmsSession, TMS_NAMES, type TmsSession } from "./open-tms-session";
import { tmsFailure } from "./tms-failure";
import { tmsFileFormat } from "./tms-file-formats";
import { TmsWorkError, type TmsJob, type TmsLanguageProgress } from "./tms-work";

const SOURCE_FILE_MAX_BYTES = 20 * 1024 * 1024;
const PERCENT_COMPLETE = 100;
/** The most late jobs an output lists. The count has them all. */
const MAX_LATE_JOBS = 50;

type TmsActionInput = {
  organizationId: string;
  provider: VisualTmsProvider;
  tmsProjectId: string;
  /** Whose connection the step uses. */
  workosUserId?: string;
  signal?: AbortSignal;
};

async function withTms(
  input: TmsActionInput,
  run: (session: TmsSession) => Promise<Record<string, unknown>>,
): Promise<VisualWorkflowNodeExecutionResult> {
  try {
    return { ok: true, output: await run(await openTmsSession(input)) };
  } catch (error) {
    return tmsFailure(input.provider, error);
  }
}

/** The project's own codes for the languages someone typed, or all of them when they typed none. */
function chooseLanguages(configured: unknown, available: readonly string[], name: string) {
  const wanted = parseWorkflowList(configured);
  if (wanted.length === 0) {
    if (available.length === 0) {
      throw new TmsWorkError("missing_tms_languages", `The ${name} project has no languages.`);
    }
    return [...available];
  }
  const unknown = wanted.filter((code) => !matchTmsLanguage(code, available));
  if (unknown.length > 0) {
    throw new TmsWorkError(
      "tms_language_not_found",
      `The ${name} project does not have ${unknown.join(", ")}. It has ${available.join(", ") || "no languages"}.`,
    );
  }
  return [...new Set(wanted.map((code) => matchTmsLanguage(code, available)!))];
}

export async function runTmsCreateJobAction(
  input: TmsActionInput & {
    visualWorkflowId?: string;
    sourceFileId: string;
    languageIds: unknown;
    title: string;
    description: string;
    dueAt?: string;
    assigneeIds: unknown;
  },
): Promise<VisualWorkflowNodeExecutionResult> {
  const name = TMS_NAMES[input.provider];
  return withTms(input, async ({ work }) => {
    const title = input.title.trim();
    if (!title) throw new TmsWorkError("missing_tms_job_title", "Enter a title for the job.");
    const dueAt = parseWorkflowDueAt(input.dueAt);
    if (dueAt === undefined) {
      throw new TmsWorkError(
        "invalid_due_date",
        "The due date is not a date, such as 2026-05-01T17:00Z, or a period, such as +3d.",
      );
    }
    const projectFile = await loadTmsProjectFile(input.organizationId, input.sourceFileId.trim());
    if (!projectFile) {
      throw new TmsWorkError("source_file_not_found", "Choose a source file of a project.");
    }
    const format = tmsFileFormat(input.provider, projectFile.sourcePath);
    if (!format) {
      throw new TmsWorkError(
        "tms_file_unsupported",
        `${name} jobs can't be made from ${projectFile.sourcePath}: this kind of file is not supported.`,
      );
    }
    const stored = await loadWorkflowStoredFile({
      organizationId: input.organizationId,
      visualWorkflowId: input.visualWorkflowId,
      fileId: input.sourceFileId.trim(),
      maxBytes: SOURCE_FILE_MAX_BYTES,
      signal: input.signal,
    });
    if (!stored.ok) throw new TmsWorkError(stored.code, stored.message);

    const languageIds = chooseLanguages(input.languageIds, await work.listLanguages(), name);
    const { jobIds } = await work.createJob({
      file: {
        path: projectFile.sourcePath,
        format,
        contentType: stored.file.contentType,
        content: stored.file.content,
      },
      languageIds,
      title,
      description: input.description.trim(),
      dueAt,
      assigneeIds: parseWorkflowList(input.assigneeIds),
    });
    return {
      jobIds,
      languageIds,
      dueAt: dueAt?.toISOString() ?? null,
      // The job exists by now, so its link must not fail the step.
      projectUrl: await work.projectUrl().catch(() => null),
    };
  });
}

function combineProgress(rows: readonly TmsLanguageProgress[]) {
  const combine = (entries: readonly TmsLanguageProgress[]) => {
    const weight = entries.reduce((sum, entry) => sum + entry.weight, 0);
    const average = (key: "translatedPercent" | "approvedPercent") =>
      Math.floor(
        weight === 0
          ? Math.min(...entries.map((entry) => entry[key]))
          : entries.reduce((sum, entry) => sum + entry[key] * entry.weight, 0) / weight,
      );
    return entries.length === 0
      ? { translated: 0, approved: 0 }
      : { translated: average("translatedPercent"), approved: average("approvedPercent") };
  };
  const byLanguage = Map.groupBy(rows, (row) => row.languageId);
  return {
    total: combine(rows),
    languages: [...byLanguage].map(([languageId, entries]) => {
      const percent = combine(entries);
      return {
        languageId,
        translationProgress: percent.translated,
        approvalProgress: percent.approved,
      };
    }),
  };
}

function isLate(job: TmsJob, now: number) {
  return job.state === "open" && job.dueAt !== null && Date.parse(job.dueAt) < now;
}

export async function runTmsCheckProgressAction(
  input: TmsActionInput & { jobIds: unknown },
): Promise<VisualWorkflowNodeExecutionResult> {
  return withTms(input, async ({ work }) => {
    const jobIds = parseWorkflowList(input.jobIds);
    const jobs = jobIds.length > 0 ? await work.getJobs(jobIds) : await work.listOpenJobs();
    const now = Date.now();
    const late = jobs.filter((job) => isLate(job, now));
    const output = {
      openCount: jobs.filter((job) => job.state === "open").length,
      lateCount: late.length,
      lateJobs: late
        .toSorted((left, right) => Date.parse(left.dueAt!) - Date.parse(right.dueAt!))
        .slice(0, MAX_LATE_JOBS)
        .map((job) => ({
          jobId: job.jobId,
          title: job.title,
          status: job.status,
          languages: job.languageIds.join(", "),
          dueAt: job.dueAt,
          daysLate: Math.floor((now - Date.parse(job.dueAt!)) / 86_400_000),
        })),
      projectUrl: await work.projectUrl().catch(() => null),
    };
    // Without jobs named, the step looks over the whole project, where a percentage says little.
    if (jobIds.length === 0) return output;

    const { total, languages } = combineProgress(await work.getProgress(jobs));
    return {
      ...output,
      jobsDone: jobs.every((job) => job.state === "done"),
      jobsEnded: jobs.every((job) => job.state !== "open"),
      jobStatuses: jobs.map((job) => ({
        jobId: job.jobId,
        title: job.title,
        status: job.status,
        languageIds: job.languageIds,
      })),
      translatedPercent: total.translated,
      approvedPercent: total.approved,
      isTranslated: languages.length > 0 && total.translated === PERCENT_COMPLETE,
      isApproved: languages.length > 0 && total.approved === PERCENT_COMPLETE,
      languages,
    };
  });
}

export async function runTmsGetTranslationsAction(
  input: TmsActionInput & {
    jobIds: unknown;
    sourceFileId: string;
    languageIds: unknown;
    importMode: VisualTmsImportMode;
  },
): Promise<VisualWorkflowNodeExecutionResult> {
  const name = TMS_NAMES[input.provider];
  return withTms(input, async ({ work, actor }) => {
    const jobIds = parseWorkflowList(input.jobIds);
    if (jobIds.length === 0) {
      throw new TmsWorkError("missing_tms_jobs", `Enter the ${name} jobs to get translations of.`);
    }
    const projectFile = await loadTmsProjectFile(input.organizationId, input.sourceFileId.trim());
    if (!projectFile) {
      throw new TmsWorkError("source_file_not_found", "Choose a source file of a project.");
    }
    const format = tmsFileFormat(input.provider, projectFile.sourcePath);
    if (!format) {
      throw new TmsWorkError(
        "tms_file_unsupported",
        `Translations of ${projectFile.sourcePath} can't be read from ${name}: this kind of file is not supported.`,
      );
    }

    const jobs = await work.getJobs(jobIds);
    const jobLanguages = [...new Set(jobs.flatMap((job) => job.languageIds))];
    const languageIds = chooseLanguages(input.languageIds, jobLanguages, name);

    const files: TmsTranslationFile[] = [];
    const unmatched: string[] = [];
    const notReady: string[] = [];
    for (const languageId of languageIds) {
      const locale = matchTmsLanguage(languageId, projectFile.targetLocales);
      if (!locale) {
        unmatched.push(languageId);
        continue;
      }
      const content = await work.downloadTranslation({
        jobIds,
        path: projectFile.sourcePath,
        format,
        languageId,
      });
      if (!content || content.byteLength === 0) notReady.push(languageId);
      else files.push({ languageId, locale, content });
    }
    if (files.length === 0) {
      const reasons = [
        unmatched.length > 0
          ? `the project here has no language that matches ${unmatched.join(", ")}`
          : null,
        notReady.length > 0 ? `${name} has no translated file for ${notReady.join(", ")}` : null,
      ].filter(Boolean);
      throw new TmsWorkError(
        "tms_translations_missing",
        `Nothing was brought back: ${reasons.join(", and ")}.`,
      );
    }

    const imports = await importTmsTranslations({
      organizationId: input.organizationId,
      provider: input.provider,
      actor,
      projectFile,
      files,
      importMode: input.importMode,
      signal: input.signal,
    });
    return {
      projectId: projectFile.projectId,
      targetLocales: files.map((file) => file.locale),
      importedCount: imports.reduce((sum, entry) => sum + entry.imported, 0),
      unmatchedStringCount: imports.reduce((sum, entry) => sum + entry.unmatched, 0),
      importsFinished: imports.every((entry) => entry.status === "imported"),
      imports,
      unmatchedLanguages: unmatched,
      notReadyLanguages: notReady,
    };
  });
}
