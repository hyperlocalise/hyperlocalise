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
import type { VisualWorkSplit } from "../schema/types";
import type { ResolvedWork, ResolvedWorkFile } from "./work-scope";

/** The most files and strings one job on chosen strings holds (`job.schema.ts`). */
export const MAX_WORK_JOB_FILES = 100;
export const MAX_WORK_JOB_STRINGS = 5_000;

/**
 * One job of a unit. `file` is a whole file, made the way a step always made its job. `strings`
 * is a job on chosen strings: the listed ids, or every string of the files when `stringIds` is
 * null.
 */
export type WorkUnitPart =
  | { kind: "file"; file: ResolvedWorkFile }
  | { kind: "strings"; files: ResolvedWorkFile[]; stringIds: string[] | null };

/** One job or task as the person who set the step up sees it; several jobs when it is large. */
export type WorkUnit = {
  /** Stable for the same files and languages, so a retry finds the jobs it already made. */
  key: string;
  files: ResolvedWorkFile[];
  languages: string[];
  /** null = whole files. */
  stringIds: string[] | null;
  strings: number;
  words: number;
  parts: WorkUnitPart[];
  /**
   * The unit's strings by project file, as it was planned from: a unit of one language holds
   * that language's strings, which can differ from the step's.
   */
  byFile: ResolvedWork["byFile"];
};

function unitParts(work: ResolvedWork, files: ResolvedWorkFile[]): WorkUnitPart[] {
  const whole = work.stringIds === null;
  // One whole file is the job a step has always made, whatever its size.
  if (whole && files.length === 1) return [{ kind: "file", file: files[0]! }];

  const parts: WorkUnitPart[] = [];
  let packFiles: ResolvedWorkFile[] = [];
  let packIds: string[] = [];
  let packStrings = 0;
  const flush = () => {
    if (packFiles.length === 0) return;
    parts.push(
      whole && packFiles.length === 1
        ? { kind: "file", file: packFiles[0]! }
        : { kind: "strings", files: packFiles, stringIds: whole ? null : packIds },
    );
    packFiles = [];
    packIds = [];
    packStrings = 0;
  };

  for (const file of files) {
    const entry = work.byFile[file.repositorySourceFileId];
    if (!entry || entry.strings === 0) continue;
    if (whole) {
      // A file too large for a job on chosen strings keeps its own whole-file job.
      if (entry.strings > MAX_WORK_JOB_STRINGS) {
        parts.push({ kind: "file", file });
        continue;
      }
      if (
        packFiles.length >= MAX_WORK_JOB_FILES ||
        packStrings + entry.strings > MAX_WORK_JOB_STRINGS
      ) {
        flush();
      }
      packFiles.push(file);
      packStrings += entry.strings;
      continue;
    }
    let ids = entry.stringIds ?? [];
    while (ids.length > 0) {
      if (packFiles.length >= MAX_WORK_JOB_FILES || packStrings >= MAX_WORK_JOB_STRINGS) flush();
      const taken = ids.slice(0, MAX_WORK_JOB_STRINGS - packStrings);
      ids = ids.slice(taken.length);
      packFiles.push(file);
      packIds.push(...taken);
      packStrings += taken.length;
    }
  }
  flush();
  return parts;
}

function buildUnit(
  work: ResolvedWork,
  key: string,
  files: ResolvedWorkFile[],
  languages: string[],
): WorkUnit | null {
  const whole = work.stringIds === null;
  const entries = files.map((file) => work.byFile[file.repositorySourceFileId]);
  const strings = entries.reduce((total, entry) => total + (entry?.strings ?? 0), 0);
  const parts = unitParts(work, files);
  // Chosen strings that leave nothing in these files, or files with no string, make no job.
  if (parts.length === 0) return null;
  return {
    key,
    files: whole
      ? files
      : files.filter((file) => (work.byFile[file.repositorySourceFileId]?.strings ?? 0) > 0),
    languages,
    stringIds: whole ? null : entries.flatMap((entry) => entry?.stringIds ?? []),
    strings,
    words: entries.reduce((total, entry) => total + (entry?.words ?? 0), 0),
    parts,
    byFile: Object.fromEntries(
      files.flatMap((file) => {
        const entry = work.byFile[file.repositorySourceFileId];
        return entry ? [[file.repositorySourceFileId, entry]] : [];
      }),
    ),
  };
}

/** What jobs already made for a unit cover: whole project files, and chosen strings. */
export type WorkCoverage = {
  fileIds: ReadonlySet<string>;
  stringIds: ReadonlySet<string>;
};

/**
 * The parts of a unit for the work that `covered` leaves: a retry of a step plans only what its
 * earlier jobs do not hold, so a scope that shrank or grew between attempts neither skips strings
 * nor gives the same strings a second job.
 */
export function uncoveredUnitParts(
  work: ResolvedWork,
  unit: WorkUnit,
  covered: WorkCoverage,
): WorkUnitPart[] {
  const files = unit.files.filter((file) => !covered.fileIds.has(file.repositorySourceFileId));
  const unitWork = { ...work, byFile: unit.byFile };
  if (work.stringIds === null || covered.stringIds.size === 0) {
    return files.length === unit.files.length ? unit.parts : unitParts(unitWork, files);
  }
  const byFile: ResolvedWork["byFile"] = {};
  for (const file of files) {
    const entry = unit.byFile[file.repositorySourceFileId];
    if (!entry) continue;
    const stringIds = (entry.stringIds ?? []).filter((id) => !covered.stringIds.has(id));
    byFile[file.repositorySourceFileId] = {
      strings: stringIds.length,
      // Only used for a unit's totals, which stay those of the whole unit.
      words: entry.words,
      stringIds,
    };
  }
  return unitParts({ ...unitWork, byFile }, files);
}

/**
 * Divides resolved work into the jobs or tasks a step makes: one for everything, one per
 * language, one per file, or one per file and language. A unit above the limits of a job on
 * chosen strings (100 files, 5,000 strings) is carried by several jobs, listed in `parts`.
 * Work with no file, no language or no string gives no unit.
 */
export function planWorkUnits(work: ResolvedWork, split: VisualWorkSplit): WorkUnit[] {
  if (work.files.length === 0 || work.languages.length === 0) return [];
  const units: Array<WorkUnit | null> = [];
  switch (split) {
    case "all":
      units.push(buildUnit(work, "all", work.files, work.languages));
      break;
    case "language":
      for (const language of work.languages) {
        units.push(buildUnit(work, `lang:${language}`, work.files, [language]));
      }
      break;
    case "file":
      for (const file of work.files) {
        units.push(buildUnit(work, `file:${file.repositorySourceFileId}`, [file], work.languages));
      }
      break;
    case "file_and_language":
      for (const file of work.files) {
        for (const language of work.languages) {
          units.push(
            buildUnit(
              work,
              `file:${file.repositorySourceFileId}|lang:${language}`,
              [file],
              [language],
            ),
          );
        }
      }
      break;
  }
  return units.filter((unit): unit is WorkUnit => unit !== null);
}
