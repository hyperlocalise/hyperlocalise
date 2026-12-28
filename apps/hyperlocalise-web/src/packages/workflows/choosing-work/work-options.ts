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
/** What a scope covers in a project right now, as the count route gives it. */
export type WorkPreview = {
  counts: { files: number; languages: number; strings: number; words: number };
  languages: string[];
  files: { path: string; name: string }[];
};

export type LanguageGroup = { id: string; name: string; locales: string[] };

/** A project file a step can be told to work on, by the id steps know it by. */
export type WorkFileOption = { sourceFileId: string; path: string };

/**
 * The project's files the picker read. `complete` is false when the project may have more files
 * than one read returns, so a picked id missing from `files` may still be a real file.
 */
export type WorkFileList = { files: WorkFileOption[]; complete: boolean };

/** The picker reads at most this many of a project's files. */
export const WORK_FILE_LIMIT = 1_000;

/** What stands between a step and its count, or a count that is loading, failed or known. */
export type WorkStepCount =
  | { status: "needs_project" | "at_run" | "unfinished" | "step_missing" | "loading" | "failed" }
  | { status: "ready"; preview: WorkPreview; stale: boolean };

/** Something the app loads for a field: its value once known, and whether it is on its way. */
export type WorkOptions<T> = { value: T | undefined; loading: boolean };
