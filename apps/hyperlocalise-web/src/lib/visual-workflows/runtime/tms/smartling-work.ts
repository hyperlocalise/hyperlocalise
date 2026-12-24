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

import {
  SmartlingApiError,
  type SmartlingApiClient,
  type SmartlingJobSummary,
} from "@/lib/providers/adapters/smartling/smartling-api";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";

import { SMARTLING_FILE_TYPES } from "./tms-file-formats";
import {
  fileNameOf,
  pollTms,
  TmsWorkError,
  type TmsJob,
  type TmsJobRequest,
  type TmsJobState,
  type TmsLanguageProgress,
  type TmsTranslationRequest,
  type TmsWork,
} from "./tms-work";

/** Smartling takes names under 170 characters and descriptions under 2,000. */
const MAX_JOB_NAME = 169;
const MAX_DESCRIPTION = 1_999;
const REQUEST_CONCURRENCY = 4;
const OPEN_STATUSES = ["DRAFT", "AWAITING_AUTHORIZATION", "IN_PROGRESS"] as const;

function stateOf(status: string): TmsJobState {
  if (status === "COMPLETED" || status === "CLOSED") return "done";
  if (status === "CANCELLED" || status === "DELETED") return "cancelled";
  return "open";
}

function toTmsJob(job: SmartlingJobSummary): TmsJob {
  return {
    jobId: job.translationJobUid,
    title: job.jobName,
    status: job.jobStatus,
    state: stateOf(job.jobStatus),
    languageIds: job.targetLocaleIds,
    dueAt: job.dueDate ?? null,
  };
}

export class SmartlingWork implements TmsWork {
  constructor(
    private readonly client: SmartlingApiClient,
    private readonly projectId: string,
    private readonly signal?: AbortSignal,
  ) {}

  async projectUrl() {
    const project = await this.client.getProjectDetails(this.projectId);
    return `https://dashboard.smartling.com/app/accounts/${encodeURIComponent(project.accountUid)}/project/${encodeURIComponent(this.projectId)}/dashboard`;
  }

  async listLanguages() {
    const project = await this.client.getProjectDetails(this.projectId);
    return project.targetLocales
      .filter((locale) => locale.enabled)
      .map((locale) => locale.localeId);
  }

  async createJob(request: TmsJobRequest) {
    const { file, languageIds } = request;
    await this.client.uploadSourceFile(this.projectId, {
      fileUri: file.path,
      fileType: SMARTLING_FILE_TYPES[file.format] ?? file.format,
      filename: fileNameOf(file.path),
      content: file.content,
      contentType: file.contentType,
    });
    // Smartling answers before it has read the file, and a job can't take the file until then.
    const ready = await pollTms(
      () => this.client.getFileStatusForAllLocales(this.projectId, file.path).catch(nullIfMissing),
      this.signal,
    );
    if (!ready) {
      throw new TmsWorkError(
        "smartling_file_not_ready",
        "Smartling is still reading the file after three minutes. No job was created.",
      );
    }

    const job = await this.client.createJob(this.projectId, {
      jobName: await this.freeJobName(request.title),
      targetLocaleIds: languageIds,
      ...(request.description
        ? { description: request.description.slice(0, MAX_DESCRIPTION) }
        : {}),
      ...(request.dueAt ? { dueDate: request.dueAt.toISOString() } : {}),
    });
    const jobId = job.translationJobUid;
    try {
      await this.addFile(jobId, file.path, languageIds);
      await this.client.authorizeJob(this.projectId, jobId);
    } catch (error) {
      throw new TmsWorkError(
        "smartling_job_incomplete",
        `Smartling job ${jobId} was created, but it did not start: ${error instanceof Error ? error.message : "unknown error"} Finish or cancel it in Smartling.`,
      );
    }
    return { jobIds: [jobId] };
  }

  private async addFile(jobId: string, fileUri: string, targetLocaleIds: string[]) {
    const added = await this.client.addFileToJob(this.projectId, jobId, {
      fileUri,
      targetLocaleIds,
    });
    if (!added.processUid) return;
    const state = await pollTms(async () => {
      const process = await this.client.getJobProcessState(
        this.projectId,
        jobId,
        added.processUid!,
      );
      return process === "IN_PROGRESS" ? null : process;
    }, this.signal);
    if (state !== "COMPLETED") throw new Error("Smartling could not add the file to the job.");
  }

  /** Job names are unique in a Smartling project, so a second job for a file gets the time added. */
  private async freeJobName(title: string) {
    const name = title.slice(0, MAX_JOB_NAME);
    const jobs = await this.client.listJobs(this.projectId, { jobName: name });
    if (!jobs.some((job) => job.jobName.toLowerCase() === name.toLowerCase())) return name;
    const suffix = ` (${new Date().toISOString().slice(0, 19).replace("T", " ")})`;
    return `${title.slice(0, MAX_JOB_NAME - suffix.length)}${suffix}`;
  }

  async getJobs(jobIds: readonly string[]) {
    return mapWithConcurrency([...jobIds], REQUEST_CONCURRENCY, async (jobId) =>
      toTmsJob(await this.client.getJob(this.projectId, jobId)),
    );
  }

  async listOpenJobs() {
    const jobs = await this.client.listJobs(this.projectId, { statuses: OPEN_STATUSES });
    return jobs.map(toTmsJob).filter((job) => job.state === "open");
  }

  /** Smartling counts a word once it is through every step, so translated and approved agree. */
  async getProgress(jobs: readonly TmsJob[]): Promise<TmsLanguageProgress[]> {
    const progress = await mapWithConcurrency([...jobs], REQUEST_CONCURRENCY, async (job) => {
      const report = await this.client.getJobProgress(this.projectId, job.jobId);
      const done = job.state === "done";
      const locales =
        report.locales.length > 0
          ? report.locales
          : job.languageIds.map((localeId) => ({ ...report, localeId }));
      return locales.map((locale) => ({
        languageId: locale.localeId,
        weight: locale.totalWordCount,
        translatedPercent: done ? 100 : locale.percentComplete,
        approvedPercent: done ? 100 : locale.percentComplete,
      }));
    });
    return progress.flat();
  }

  async downloadTranslation(request: TmsTranslationRequest) {
    return this.client
      .downloadTranslatedFile(this.projectId, {
        fileUri: request.path,
        localeId: request.languageId,
      })
      .catch(nullIfMissing);
  }
}

function nullIfMissing(error: unknown): null {
  if (error instanceof SmartlingApiError && error.status === 404) return null;
  throw error;
}
