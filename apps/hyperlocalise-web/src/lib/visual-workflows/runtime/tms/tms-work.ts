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

import type { TranslationFileFormat } from "./tms-file-formats";

/** Whether people still work on a job, finished it, or called it off. */
export type TmsJobState = "open" | "done" | "cancelled";

export type TmsJob = {
  jobId: string;
  title: string;
  /** The status in the TMS's own words. */
  status: string;
  state: TmsJobState;
  languageIds: string[];
  /** ISO date and time, or null without a due date. */
  dueAt: string | null;
};

/** One language of the asked jobs. The weight is its size, so totals count big languages more. */
export type TmsLanguageProgress = {
  languageId: string;
  weight: number;
  translatedPercent: number;
  approvedPercent: number;
};

export type TmsSourceFile = {
  /** The file's path in the project here. The TMS knows the file by it, or by its last part. */
  path: string;
  format: TranslationFileFormat;
  contentType: string;
  content: Uint8Array;
};

export type TmsJobRequest = {
  file: TmsSourceFile;
  languageIds: string[];
  title: string;
  description: string;
  dueAt: Date | null;
  assigneeIds: string[];
};

export type TmsTranslationRequest = {
  jobIds: string[];
  path: string;
  format: TranslationFileFormat;
  languageId: string;
};

/** What the workflow steps need from a TMS, the same for each one. */
export interface TmsWork {
  /** The project's page in the TMS, for a person to open. */
  projectUrl(): Promise<string | null>;
  listLanguages(): Promise<string[]>;
  createJob(request: TmsJobRequest): Promise<{ jobIds: string[] }>;
  getJobs(jobIds: readonly string[]): Promise<TmsJob[]>;
  /** Jobs people still work on. */
  listOpenJobs(): Promise<TmsJob[]>;
  getProgress(jobs: readonly TmsJob[]): Promise<TmsLanguageProgress[]>;
  /** The translated file, or null when the TMS has none for the language. */
  downloadTranslation(request: TmsTranslationRequest): Promise<Uint8Array | null>;
}

/** A refusal with words for the person who reads the run. */
export class TmsWorkError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "TmsWorkError";
  }
}

const POLL_INTERVAL_MS = 2_000;
const POLL_TIMEOUT_MS = 3 * 60_000;

/** Asks again every two seconds until there is an answer, or null after three minutes. */
export async function pollTms<T>(
  ask: () => Promise<T | null>,
  signal?: AbortSignal,
): Promise<T | null> {
  const giveUpAt = Date.now() + POLL_TIMEOUT_MS;
  while (true) {
    signal?.throwIfAborted();
    const answer = await ask();
    if (answer !== null) return answer;
    if (Date.now() + POLL_INTERVAL_MS > giveUpAt) return null;
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }
}

/** The name without its folders. */
export function fileNameOf(path: string): string {
  return path.split("/").at(-1) || path;
}
