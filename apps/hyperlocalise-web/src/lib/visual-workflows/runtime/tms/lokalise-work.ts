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

import JSZip from "jszip";

import type {
  LokaliseApiClient,
  LokaliseTask,
} from "@/lib/providers/adapters/lokalise/lokalise-api";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";

import { LOKALISE_FILE_FORMATS } from "./tms-file-formats";
import {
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
const OPEN_STATUSES = ["created", "queued", "in_progress"];
const DONE_STATUSES = new Set(["completed", "closed"]);
const MAX_ARCHIVE_ENTRY_BYTES = 20 * 1024 * 1024;

function stateOf(status: string): TmsJobState {
  return DONE_STATUSES.has(status) ? "done" : "open";
}

function toTmsJob(task: LokaliseTask): TmsJob {
  return {
    jobId: String(task.taskId),
    title: task.title,
    status: task.status,
    state: stateOf(task.status),
    languageIds: task.languages.map((language) => language.languageIso),
    dueAt: task.dueDateTimestamp ? new Date(task.dueDateTimestamp * 1000).toISOString() : null,
  };
}

function parseIds(ids: readonly string[], code: string, message: string): number[] {
  const numbers = ids.map(Number);
  if (numbers.some((id) => !Number.isInteger(id) || id <= 0)) {
    throw new TmsWorkError(code, message);
  }
  return numbers;
}

/** A Lokalise task covers strings, not files, so the file is uploaded and its strings are looked up. */
export class LokaliseWork implements TmsWork {
  constructor(
    private readonly client: LokaliseApiClient,
    private readonly projectId: string,
    private readonly signal?: AbortSignal,
  ) {}

  async projectUrl() {
    return `https://app.lokalise.com/project/${encodeURIComponent(this.projectId)}/`;
  }

  async listLanguages() {
    const [project, languages] = await Promise.all([
      this.client.getProject(this.projectId),
      this.client.listProjectLanguages(this.projectId),
    ]);
    return languages
      .map((language) => language.langIso)
      .filter((languageIso) => languageIso !== project.baseLanguageIso);
  }

  async createJob(request: TmsJobRequest) {
    const userIds = parseIds(
      request.assigneeIds,
      "invalid_lokalise_assignees",
      "Enter the numeric IDs of the Lokalise users.",
    );
    const { file } = request;
    const project = await this.client.getProject(this.projectId);
    if (!project.baseLanguageIso) {
      throw new TmsWorkError(
        "lokalise_base_language_missing",
        "The Lokalise project has no base language.",
      );
    }
    const upload = await this.client.uploadSourceFile(this.projectId, {
      filename: file.path,
      content: file.content,
      sourceLocale: project.baseLanguageIso,
      format: LOKALISE_FILE_FORMATS[file.format] ?? file.format,
      replaceModified: true,
    });
    const processed = await pollTms(async () => {
      const process = await this.client.getProcess(this.projectId, upload.processId);
      return ["finished", "failed", "cancelled"].includes(process.status) ? process : null;
    }, this.signal);
    if (processed?.status !== "finished") {
      const reason = processed?.message ? `: ${processed.message}` : "";
      throw new TmsWorkError(
        "lokalise_upload_failed",
        processed
          ? `Lokalise could not read the file${reason}. No task was created.`
          : "Lokalise is still reading the file after three minutes. No task was created.",
      );
    }

    const keys = await this.client.listKeys(this.projectId, {
      includeTranslations: false,
      filterFilenames: [file.path],
    });
    if (keys.length === 0) {
      throw new TmsWorkError(
        "lokalise_file_empty",
        "Lokalise found no strings in the file. No task was created.",
      );
    }
    const task = await this.client.createTask(this.projectId, {
      title: request.title,
      description: request.description,
      keyIds: keys.map((key) => key.keyId),
      languages: request.languageIds.map((languageIso) => ({ languageIso, userIds })),
      dueAt: request.dueAt,
    });
    return { jobIds: [String(task.taskId)] };
  }

  async getJobs(jobIds: readonly string[]) {
    return (await this.loadTasks(jobIds)).map(toTmsJob);
  }

  private loadTasks(jobIds: readonly string[]) {
    const taskIds = parseIds(
      jobIds,
      "invalid_lokalise_tasks",
      "Enter the numeric IDs of the Lokalise tasks.",
    );
    return mapWithConcurrency(taskIds, REQUEST_CONCURRENCY, (taskId) =>
      this.client.getTask(this.projectId, taskId),
    );
  }

  async listOpenJobs() {
    const tasks = await this.client.listTasks(this.projectId, { filterStatuses: OPEN_STATUSES });
    return tasks.map(toTmsJob).filter((job) => job.state === "open");
  }

  /** Lokalise reports one number for each language of a task, so translated and approved agree. */
  async getProgress(jobs: readonly TmsJob[]): Promise<TmsLanguageProgress[]> {
    const tasks = await this.loadTasks(jobs.map((job) => job.jobId));
    return tasks.flatMap((task) =>
      task.languages.map((language) => {
        const percent = stateOf(task.status) === "done" ? 100 : language.progress;
        return {
          languageId: language.languageIso,
          weight: language.keyIds.length || 1,
          translatedPercent: percent,
          approvedPercent: percent,
        };
      }),
    );
  }

  async downloadTranslation(request: TmsTranslationRequest) {
    const format = LOKALISE_FILE_FORMATS[request.format] ?? request.format;
    const bundle = await this.client.requestFileDownload(this.projectId, {
      format,
      originalFilenames: false,
      bundleStructure: "%LANG_ISO%.%FORMAT%",
      filterLangs: [request.languageId],
      filterFilenames: [request.path],
      exportEmptyAs: "skip",
    });
    const zip = await JSZip.loadAsync(await this.client.downloadUrl(bundle.bundleUrl));
    const entries = Object.values(zip.files).filter((entry) => !entry.dir);
    const entry =
      entries.find((file) => file.name.startsWith(`${request.languageId}.`)) ??
      (entries.length === 1 ? entries[0] : undefined);
    if (!entry) return null;
    const content = await entry.async("uint8array");
    if (content.byteLength > MAX_ARCHIVE_ENTRY_BYTES) {
      throw new TmsWorkError("tms_file_too_large", "The translated file is too large to import.");
    }
    return content;
  }
}
