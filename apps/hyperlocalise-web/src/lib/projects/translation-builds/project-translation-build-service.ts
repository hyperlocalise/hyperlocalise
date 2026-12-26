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
import { and, asc, eq, inArray } from "drizzle-orm";
import JSZip from "jszip";

import { db, schema } from "@/lib/database/client";
import type {
  ProjectTranslationBuildFailedFile,
  ProjectTranslationBuildSkippedFile,
} from "@/lib/database/schema/project-translation-builds";
import { createStoredFile, getStoredFileStream } from "@/lib/file-storage/records";
import type { FileStorageAdapter } from "@/lib/file-storage/types";
import {
  DEFAULT_BUILD_PATH_TEMPLATE,
  normalizeLocaleCodeMapping,
  resolveExportPathTemplate,
} from "@/lib/i18n/locale-code-mapping";
import { createLogger } from "@/lib/log";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";
import { resolvedProjectBranchName } from "@/lib/projects/branches/project-branch-name";
import {
  loadProjectTranslationFileDownload,
  type ProjectTranslationFileDownload,
  type ProjectTranslationFileDownloadError,
} from "@/lib/projects/files/project-translation-file-download";
import { isProjectLocale, pseudoLocale } from "@/lib/projects/files/pseudo-translation";

const logger = createLogger("project-translation-builds");

/** Most file and locale pairs one build renders. */
export const MAX_TRANSLATION_BUILD_FILES = 5_000;
/**
 * Most bytes of rendered files one build packs. The zip is built in memory, so files past this
 * are listed as failures instead of taking the build down.
 */
export const MAX_TRANSLATION_BUILD_BYTES = 256 * 1024 * 1024;
/** Formats that are compressed already; deflating them again costs time and memory for nothing. */
const PRECOMPRESSED_EXTENSIONS: ReadonlySet<string> = new Set([
  ".mp4",
  ".mov",
  ".m4v",
  ".webm",
  ".mp3",
  ".m4a",
  ".aac",
  ".ogg",
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".avif",
  ".docx",
  ".xlsx",
  ".pptx",
  ".idml",
  ".zip",
  ".gz",
]);
/** How often a running build writes its progress. */
const PROGRESS_WRITE_EVERY = 25;

export type ProjectTranslationBuildStatus = "queued" | "running" | "finished" | "failed";

/** A build as the API returns it. */
export type ProjectTranslationBuildRecord = {
  id: string;
  projectId: string;
  status: ProjectTranslationBuildStatus;
  branch: string;
  locales: string[];
  sourcePaths: string[] | null;
  approvedOnly: boolean;
  skipUntranslatedStrings: boolean;
  skipUntranslatedFiles: boolean;
  /** `locales` are pseudo-locales, and the files have changed source text. */
  pseudo: boolean;
  pathTemplate: string;
  progress: { total: number; done: number };
  fileCount: number;
  skipped: ProjectTranslationBuildSkippedFile[];
  failures: ProjectTranslationBuildFailedFile[];
  error: string | null;
  createdAt: string;
  finishedAt: string | null;
};

type BuildRow = typeof schema.projectTranslationBuilds.$inferSelect;

function toRecord(row: BuildRow): ProjectTranslationBuildRecord {
  return {
    id: row.id,
    projectId: row.projectId,
    status: row.status,
    branch: row.branchName,
    locales: row.locales,
    sourcePaths: row.sourcePaths ?? null,
    approvedOnly: row.approvedOnly,
    skipUntranslatedStrings: row.skipUntranslatedStrings,
    skipUntranslatedFiles: row.skipUntranslatedFiles,
    pseudo: row.pseudo,
    pathTemplate: row.pathTemplate,
    progress: { total: row.progressTotal, done: row.progressDone },
    fileCount: row.fileCount,
    skipped: row.skipped,
    failures: row.failures,
    error: row.error,
    createdAt: row.createdAt.toISOString(),
    finishedAt: row.finishedAt?.toISOString() ?? null,
  };
}

export type CreateProjectTranslationBuildError =
  | { code: "locale_not_in_project"; locale: string }
  | { code: "pseudo_locale_in_project"; locale: string }
  | { code: "source_file_not_found"; sourcePath: string }
  | { code: "no_files_to_build" }
  | { code: "build_too_large"; maxFiles: number };

/** The files a build renders: those asked for, or every file on the branch. */
async function listBuildSourcePaths(input: {
  organizationId: string;
  projectId: string;
  branchName: string;
  sourcePaths: readonly string[] | null;
}): Promise<string[]> {
  const rows = await db
    .select({ sourcePath: schema.repositorySourceFiles.sourcePath })
    .from(schema.repositorySourceFiles)
    .where(
      and(
        eq(schema.repositorySourceFiles.organizationId, input.organizationId),
        eq(schema.repositorySourceFiles.projectId, input.projectId),
        eq(schema.repositorySourceFiles.branchName, input.branchName),
        input.sourcePaths
          ? inArray(schema.repositorySourceFiles.sourcePath, [...input.sourcePaths])
          : undefined,
      ),
    )
    .orderBy(asc(schema.repositorySourceFiles.sourcePath));
  return rows.map((row) => row.sourcePath);
}

/**
 * Records a build. `locales` must already be the project's spelling of its target locales;
 * an empty list builds every target locale. With `pseudo`, they are pseudo-locales,
 * and an empty list builds the default one. The caller starts the build in the background.
 */
export async function createProjectTranslationBuild(input: {
  organizationId: string;
  projectId: string;
  projectSourceLocale: string | null;
  projectTargetLocales: readonly string[];
  createdByUserId: string | null;
  locales?: readonly string[] | null;
  sourcePaths?: readonly string[] | null;
  branchName: string;
  approvedOnly?: boolean;
  skipUntranslatedStrings?: boolean;
  skipUntranslatedFiles?: boolean;
  pseudo?: boolean;
  pathTemplate?: string | null;
}): Promise<Result<ProjectTranslationBuildRecord, CreateProjectTranslationBuildError>> {
  const project = {
    sourceLocale: input.projectSourceLocale,
    targetLocales: input.projectTargetLocales,
  };
  const allLocales = input.pseudo ? [pseudoLocale(project.sourceLocale)] : project.targetLocales;
  const locales = [...new Set(input.locales?.length ? input.locales : allLocales)];
  for (const locale of locales) {
    if (input.pseudo && isProjectLocale(project, locale)) {
      return err({ code: "pseudo_locale_in_project", locale });
    }
    if (!input.pseudo && !project.targetLocales.includes(locale)) {
      return err({ code: "locale_not_in_project", locale });
    }
  }
  const requestedPaths = input.sourcePaths?.length ? [...new Set(input.sourcePaths)] : null;
  const branchName = resolvedProjectBranchName(input.branchName);
  const sourcePaths = await listBuildSourcePaths({
    organizationId: input.organizationId,
    projectId: input.projectId,
    branchName,
    sourcePaths: requestedPaths,
  });
  if (requestedPaths) {
    const found = new Set(sourcePaths);
    const missing = requestedPaths.find((sourcePath) => !found.has(sourcePath));
    if (missing) {
      return err({ code: "source_file_not_found", sourcePath: missing });
    }
  }
  const total = sourcePaths.length * locales.length;
  if (total === 0) {
    return err({ code: "no_files_to_build" });
  }
  if (total > MAX_TRANSLATION_BUILD_FILES) {
    return err({ code: "build_too_large", maxFiles: MAX_TRANSLATION_BUILD_FILES });
  }

  const [row] = await db
    .insert(schema.projectTranslationBuilds)
    .values({
      organizationId: input.organizationId,
      projectId: input.projectId,
      branchName,
      locales,
      sourcePaths: requestedPaths,
      approvedOnly: input.approvedOnly === true,
      skipUntranslatedStrings: input.skipUntranslatedStrings === true,
      skipUntranslatedFiles: input.skipUntranslatedFiles === true,
      pseudo: input.pseudo === true,
      pathTemplate: input.pathTemplate?.trim() || DEFAULT_BUILD_PATH_TEMPLATE,
      progressTotal: total,
      createdByUserId: input.createdByUserId,
    })
    .returning();
  return ok(toRecord(row!));
}

async function getBuildRow(input: {
  organizationId: string;
  projectId: string;
  buildId: string;
  /** When set, only a build this person started. */
  createdByUserId?: string;
}): Promise<BuildRow | null> {
  const [row] = await db
    .select()
    .from(schema.projectTranslationBuilds)
    .where(
      and(
        eq(schema.projectTranslationBuilds.id, input.buildId),
        eq(schema.projectTranslationBuilds.organizationId, input.organizationId),
        eq(schema.projectTranslationBuilds.projectId, input.projectId),
        input.createdByUserId === undefined
          ? undefined
          : eq(schema.projectTranslationBuilds.createdByUserId, input.createdByUserId),
      ),
    )
    .limit(1);
  return row ?? null;
}

export async function getProjectTranslationBuild(input: {
  organizationId: string;
  projectId: string;
  buildId: string;
  createdByUserId?: string;
}): Promise<ProjectTranslationBuildRecord | null> {
  const row = await getBuildRow(input);
  return row ? toRecord(row) : null;
}

/** Marks a build failed, for a build whose background run could not be started or crashed. */
export async function failProjectTranslationBuild(buildId: string, error: string) {
  await db
    .update(schema.projectTranslationBuilds)
    .set({ status: "failed", error, finishedAt: new Date() })
    .where(eq(schema.projectTranslationBuilds.id, buildId));
}

/** Errors that mean "nothing to put in the archive" rather than a failure. */
const SKIP_REASONS: ReadonlySet<ProjectTranslationFileDownloadError["code"]> = new Set([
  "file_untranslated",
  "translations_not_found",
  "file_variant_not_found",
]);

async function contentBytes(content: Uint8Array | ReadableStream): Promise<Uint8Array> {
  return content instanceof Uint8Array
    ? content
    : new Uint8Array(await new Response(content).arrayBuffer());
}

/** The archive path for a file whose written name may differ from its source (`.pot` → `.po`). */
function archivePath(
  template: string,
  sourcePath: string,
  locale: string,
  filename: string,
  mapping: Record<string, string>,
) {
  const resolved = resolveExportPathTemplate({ template, sourcePath, locale, mapping });
  const sourceDot = sourcePath.lastIndexOf(".");
  const outputDot = filename.lastIndexOf(".");
  if (sourceDot < 0 || outputDot < 0) {
    return resolved;
  }
  const sourceExt = sourcePath.slice(sourceDot);
  const outputExt = filename.slice(outputDot);
  if (sourceExt.toLowerCase() !== outputExt.toLowerCase() && resolved.endsWith(sourceExt)) {
    return resolved.slice(0, -sourceExt.length) + outputExt;
  }
  return resolved;
}

function isPrecompressed(entryPath: string) {
  const dot = entryPath.lastIndexOf(".");
  return dot >= 0 && PRECOMPRESSED_EXTENSIONS.has(entryPath.slice(dot).toLowerCase());
}

/**
 * The archive path for a file: the build's template, or, when another file already took that
 * path (two locales mapped to one export code, say), the locale's export code, then its own
 * spelling, then a numbered folder. Every candidate goes through the template's path cleaning.
 */
function uniqueArchivePath(input: {
  template: string;
  sourcePath: string;
  locale: string;
  filename: string;
  mapping: Record<string, string>;
  usedPaths: ReadonlySet<string>;
}): string {
  const { sourcePath, locale, filename, mapping, usedPaths } = input;
  const candidates = [
    archivePath(input.template, sourcePath, locale, filename, mapping),
    archivePath(DEFAULT_BUILD_PATH_TEMPLATE, sourcePath, locale, filename, mapping),
    archivePath(DEFAULT_BUILD_PATH_TEMPLATE, sourcePath, locale, filename, {}),
  ];
  for (const candidate of candidates) {
    if (candidate && !usedPaths.has(candidate)) {
      return candidate;
    }
  }
  for (let suffix = 2; ; suffix += 1) {
    const candidate = archivePath(
      `{{target}}-${suffix}/{{sourcePath}}`,
      sourcePath,
      locale,
      filename,
      {},
    );
    if (!usedPaths.has(candidate)) {
      return candidate;
    }
  }
}

/**
 * Renders every file of a build in every locale, packs them into a zip and stores it. Files
 * with nothing to export are listed as skipped; files that fail are listed as failures and the
 * build still finishes with the rest.
 */
export async function runProjectTranslationBuild(input: {
  organizationId: string;
  projectId: string;
  buildId: string;
  fileStorageAdapter?: FileStorageAdapter;
}): Promise<ProjectTranslationBuildStatus> {
  const row = await getBuildRow(input);
  if (!row || row.status === "finished" || row.status === "failed") {
    return row?.status ?? "failed";
  }
  await db
    .update(schema.projectTranslationBuilds)
    .set({ status: "running", progressDone: 0 })
    .where(eq(schema.projectTranslationBuilds.id, row.id));

  const [project] = await db
    .select({ localeCodeMapping: schema.projects.localeCodeMapping })
    .from(schema.projects)
    .where(eq(schema.projects.id, row.projectId))
    .limit(1);
  const mapping = normalizeLocaleCodeMapping(project?.localeCodeMapping);
  const sourcePaths = await listBuildSourcePaths({
    organizationId: row.organizationId,
    projectId: row.projectId,
    branchName: row.branchName,
    sourcePaths: row.sourcePaths ?? null,
  });

  const zip = new JSZip();
  const usedPaths = new Set<string>();
  const skipped: ProjectTranslationBuildSkippedFile[] = [];
  const failures: ProjectTranslationBuildFailedFile[] = [];
  let done = 0;
  let fileCount = 0;
  let totalBytes = 0;
  const total = sourcePaths.length * row.locales.length;

  for (const sourcePath of sourcePaths) {
    for (const locale of row.locales) {
      const download = await loadProjectTranslationFileDownload({
        organizationId: row.organizationId,
        projectId: row.projectId,
        sourcePath,
        locale,
        localeCodeMapping: mapping,
        fileStorageAdapter: input.fileStorageAdapter,
        branchName: row.branchName,
        approvedOnly: row.approvedOnly,
        skipUntranslatedStrings: row.skipUntranslatedStrings,
        skipUntranslatedFiles: row.skipUntranslatedFiles,
        pseudo: row.pseudo,
      }).catch((error: unknown) => {
        logger.warn(
          {
            buildId: row.id,
            projectId: row.projectId,
            locale,
            error: error instanceof Error ? error.name : "unknown",
          },
          "translation build file failed",
        );
        return err<ProjectTranslationFileDownload, ProjectTranslationFileDownloadError>({
          code: "export_failed",
          errorCode: "export_failed",
          message: "The file could not be written.",
        });
      });
      if (isErr(download)) {
        if (SKIP_REASONS.has(download.error.code)) {
          skipped.push({ sourcePath, locale, reason: download.error.code });
        } else {
          failures.push({
            sourcePath,
            locale,
            code:
              download.error.code === "export_failed"
                ? download.error.errorCode
                : download.error.code,
            message: "message" in download.error ? download.error.message : download.error.code,
          });
        }
      } else {
        const bytes = await contentBytes(download.value.content);
        if (totalBytes + bytes.byteLength > MAX_TRANSLATION_BUILD_BYTES) {
          failures.push({
            sourcePath,
            locale,
            code: "build_too_large",
            message: "The build is too large to pack this file. Build fewer files at once.",
          });
        } else {
          // Two files can resolve to one path; keep both rather than overwrite one.
          const entryPath = uniqueArchivePath({
            template: row.pathTemplate,
            sourcePath,
            locale,
            filename: download.value.filename,
            mapping,
            usedPaths,
          });
          usedPaths.add(entryPath);
          totalBytes += bytes.byteLength;
          zip.file(
            entryPath,
            bytes,
            isPrecompressed(entryPath) ? { compression: "STORE" } : undefined,
          );
          fileCount += 1;
        }
      }

      done += 1;
      if (done % PROGRESS_WRITE_EVERY === 0 && done < total) {
        await db
          .update(schema.projectTranslationBuilds)
          .set({ progressDone: done })
          .where(eq(schema.projectTranslationBuilds.id, row.id));
      }
    }
  }

  const archive = await zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
  const stored = await createStoredFile({
    organizationId: row.organizationId,
    projectId: row.projectId,
    createdByUserId: row.createdByUserId,
    role: "output",
    sourceKind: "tms_file",
    filename: `translations-${row.id}.zip`,
    contentType: "application/zip",
    content: archive,
    metadata: { translationBuildId: row.id },
    adapter: input.fileStorageAdapter,
  });

  await db
    .update(schema.projectTranslationBuilds)
    .set({
      status: "finished",
      progressTotal: total,
      progressDone: done,
      fileCount,
      skipped,
      failures,
      storedFileId: stored.id,
      finishedAt: new Date(),
    })
    .where(eq(schema.projectTranslationBuilds.id, row.id));
  logger.info(
    {
      buildId: row.id,
      projectId: row.projectId,
      fileCount,
      skippedCount: skipped.length,
      failureCount: failures.length,
    },
    "translation build finished",
  );
  return "finished";
}

export type ProjectTranslationBuildArchiveError =
  | { code: "build_not_found" }
  | { code: "build_not_finished" }
  | { code: "build_failed" };

/** A finished build and the stored file of its zip. */
async function getFinishedBuild(
  input: Parameters<typeof getBuildRow>[0],
): Promise<Result<{ row: BuildRow; storedFileId: string }, ProjectTranslationBuildArchiveError>> {
  const row = await getBuildRow(input);
  if (!row) {
    return err({ code: "build_not_found" });
  }
  if (row.status === "failed") {
    return err({ code: "build_failed" });
  }
  if (row.status !== "finished" || !row.storedFileId) {
    return err({ code: "build_not_finished" });
  }
  return ok({ row, storedFileId: row.storedFileId });
}

/** The ID of the stored file that holds a finished build's zip. */
export async function getProjectTranslationBuildStoredFileId(
  input: Parameters<typeof getBuildRow>[0],
): Promise<Result<string, ProjectTranslationBuildArchiveError>> {
  const build = await getFinishedBuild(input);
  return isErr(build) ? build : ok(build.value.storedFileId);
}

/** A finished build's zip, streamed from storage. */
export async function loadProjectTranslationBuildArchive(input: {
  organizationId: string;
  projectId: string;
  buildId: string;
  createdByUserId?: string;
  fileStorageAdapter?: FileStorageAdapter;
}): Promise<
  Result<
    { content: ReadableStream; byteSize: number; filename: string },
    ProjectTranslationBuildArchiveError
  >
> {
  const build = await getFinishedBuild(input);
  if (isErr(build)) {
    return build;
  }
  const { row, storedFileId } = build.value;
  const stored = await getStoredFileStream({
    organizationId: row.organizationId,
    projectId: row.projectId,
    fileId: storedFileId,
    adapter: input.fileStorageAdapter,
  });
  return ok({
    content: stored.body,
    byteSize: stored.file.byteSize,
    filename: `translations-${row.branchName.replace(/[^A-Za-z0-9._-]+/g, "-")}-${row.id.slice(0, 8)}.zip`,
  });
}
