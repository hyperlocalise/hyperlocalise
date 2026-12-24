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

import type {
  PhraseTmsApiClient,
  PhraseTmsJob,
} from "@/lib/providers/adapters/phrase/phrase-tms-api";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";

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

const REQUEST_CONCURRENCY = 4;
const OPEN_STATUSES = ["NEW", "ACCEPTED", "DECLINED", "REJECTED", "DELIVERED", "EMAILED"] as const;
const MAX_LIST_PAGES = 20;

/** Delivered work still waits for the project manager, who completes or rejects it. */
function stateOf(status: string): TmsJobState {
  if (status === "COMPLETED") return "done";
  if (status === "CANCELLED") return "cancelled";
  return "open";
}

function toTmsJob(job: PhraseTmsJob): TmsJob {
  return {
    jobId: job.uid,
    title: job.filename,
    status: job.status,
    state: stateOf(job.status),
    languageIds: job.targetLang ? [job.targetLang] : [],
    dueAt: job.dateDue,
  };
}

/** A Phrase job is one file in one language, named after the file. */
export class PhraseWork implements TmsWork {
  constructor(
    private readonly client: PhraseTmsApiClient,
    private readonly projectUid: string,
    private readonly signal?: AbortSignal,
  ) {}

  async projectUrl() {
    return `${this.client.resolvedBaseUrl}/project2/show/${encodeURIComponent(this.projectUid)}`;
  }

  async listLanguages() {
    return (await this.client.getProject(this.projectUid)).targetLangs;
  }

  async createJob(request: TmsJobRequest) {
    const created = await this.client.createJobs(this.projectUid, {
      filename: fileNameOf(request.file.path),
      content: request.file.content,
      targetLangs: request.languageIds,
      ...(request.dueAt ? { due: request.dueAt.toISOString() } : {}),
    });
    const jobIds = created.jobs.map((job) => job.uid);
    if (jobIds.length === 0) {
      throw new TmsWorkError(
        "phrase_file_unsupported",
        "Phrase did not create a job. It may not support this kind of file.",
      );
    }
    // Phrase reads the file after it answers. A file it can't read leaves jobs nobody can open.
    const imported = await pollTms(async () => {
      const jobs = await this.load(jobIds);
      if (jobs.some((job) => job.importStatus === "ERROR")) return "failed";
      return jobs.some((job) => job.importStatus === "RUNNING") ? null : "ready";
    }, this.signal);
    if (imported !== "ready") {
      throw new TmsWorkError(
        "phrase_import_failed",
        `Phrase created jobs ${jobIds.join(", ")}, but ${imported ? "could not read the file" : "is still reading the file after three minutes"}. Check them in Phrase.`,
      );
    }
    return { jobIds };
  }

  private load(jobIds: readonly string[]) {
    return mapWithConcurrency([...jobIds], REQUEST_CONCURRENCY, (jobId) =>
      this.client.getJob(this.projectUid, jobId),
    );
  }

  async getJobs(jobIds: readonly string[]) {
    return (await this.load(jobIds)).map(toTmsJob);
  }

  async listOpenJobs() {
    const jobs = await this.client.listJobs(this.projectUid, {
      statuses: OPEN_STATUSES,
      maxPages: MAX_LIST_PAGES,
    });
    return jobs.map(toTmsJob).filter((job) => job.state === "open");
  }

  async getProgress(jobs: readonly TmsJob[]): Promise<TmsLanguageProgress[]> {
    const counts = await this.client.getSegmentCounts(
      this.projectUid,
      jobs.map((job) => job.jobId),
    );
    const byJob = new Map(counts.map((count) => [count.jobUid, count]));
    const percent = (part: number, total: number) => (total === 0 ? 100 : (part / total) * 100);
    return jobs.flatMap((job) => {
      const count = byJob.get(job.jobId);
      if (!count) return [];
      return job.languageIds.map((languageId) => ({
        languageId,
        weight: count.segments,
        translatedPercent: percent(count.translatedSegments, count.segments),
        approvedPercent: percent(count.confirmedSegments, count.segments),
      }));
    });
  }

  async downloadTranslation(request: TmsTranslationRequest) {
    const filename = fileNameOf(request.path);
    const jobs = (await this.load(request.jobIds)).filter(
      (job) => job.targetLang === request.languageId,
    );
    // In a workflow with several steps, the last step has the final text.
    const job = (
      jobs.some((entry) => entry.filename === filename)
        ? jobs.filter((entry) => entry.filename === filename)
        : jobs
    ).toSorted((left, right) => right.workflowLevel - left.workflowLevel)[0];
    if (!job) return null;

    const requestId = await this.client.requestTargetFile(this.projectUid, job.uid);
    const written = await pollTms(async () => {
      const state = await this.client.getAsyncRequest(requestId);
      return state.finished ? state : null;
    }, this.signal);
    if (!written || written.error) {
      throw new TmsWorkError(
        "phrase_target_file_failed",
        written?.error
          ? `Phrase could not write the translated file: ${written.error}`
          : "Phrase is still writing the translated file after three minutes.",
      );
    }
    return this.client.downloadTargetFile(this.projectUid, job.uid, requestId);
  }
}
