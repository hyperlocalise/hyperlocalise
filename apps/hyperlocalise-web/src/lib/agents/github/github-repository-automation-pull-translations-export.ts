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
import { and, eq, gt, inArray, sql } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { resolveSourcePath, resolveTargetPath } from "@/lib/i18n/i18n-pathresolver";
import { isSafeRepositoryRelativePath } from "@/lib/i18n/safe-repository-path";
import { createLogger } from "@/lib/log";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import { isErr } from "@/lib/primitives/result/results";
import { loadProjectHtmlTranslationDownload } from "@/lib/projects/files/html-translation-download";
import { loadProjectLottieTranslationDownload } from "@/lib/projects/files/lottie-translation-download";
import { loadProjectOfficeTranslationDownload } from "@/lib/projects/files/office-translation-download";
import { loadProjectPdfTranslationDownload } from "@/lib/projects/files/pdf-translation-download";
import { loadProjectSourceFormatTranslationDownload } from "@/lib/projects/files/source-format-translation-download";
import { loadProjectSubtitleTranslationDownload } from "@/lib/projects/files/subtitle-translation-download";
import { loadProjectTxtTranslationDownload } from "@/lib/projects/files/txt-translation-download";
import { loadProjectTranslationsAsPrefilledEntries } from "@/lib/projects/translations/project-translation-service";
import {
  inferSupportedOfficeTranslationFileFormat,
  inferSupportedPdfTranslationFileFormat,
  inferSupportedTranslationFileFormat,
} from "@/lib/translation/file-formats";

import {
  extractI18nBucketFilePatternsFromConfigJson,
  pathMatchesPattern,
} from "./github-repository-automation-localisation-paths";
import {
  findDeliverableTranslationIds,
  loadProjectDeliveryRequirement,
} from "@/lib/projects/delivery/delivery-requirement";

const logger = createLogger("github-repo-automation-pull-translations-export");

/** Files written at once; each one reads the source and its translations. */
const EXPORT_CONCURRENCY = 5;

/** Branch whose strings a repository automation exports; repository files live on it. */
const DEFAULT_PROJECT_BRANCH = "main";

/** One locale file to write: the project's approved translations in the source file's format. */
export type PullTranslationExportCandidate = {
  sourcePath: string;
  targetPath: string;
  locale: string;
  content: Buffer;
};

export type PullTranslationExportSkipReason =
  | "no_approved_translations"
  | "unsupported_format"
  | "unsupported_script"
  | "export_unavailable"
  | "export_failed";

export type ApprovedTranslationFileContent =
  | { status: "ready"; content: Buffer }
  | { status: "skipped"; reason: PullTranslationExportSkipReason };

function hasValue(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function parseI18nLocales(config: Record<string, unknown>): {
  sourceLocale: string;
  targetLocales: string[];
} | null {
  const locales = config.locales;
  if (!locales || typeof locales !== "object") {
    return null;
  }

  const record = locales as Record<string, unknown>;
  if (!hasValue(record.source)) {
    return null;
  }

  const targets = record.targets;
  if (!Array.isArray(targets)) {
    return null;
  }

  const targetLocales = targets.filter((locale): locale is string => hasValue(locale));
  if (targetLocales.length === 0) {
    return null;
  }

  return {
    sourceLocale: record.source,
    targetLocales,
  };
}

type BucketFileMapping = {
  fromPattern: string;
  toPattern: string;
};

function collectBucketFileMappings(config: Record<string, unknown>): BucketFileMapping[] {
  const buckets = config.buckets;
  if (!buckets || typeof buckets !== "object") {
    return [];
  }

  const mappings: BucketFileMapping[] = [];
  for (const bucket of Object.values(buckets)) {
    if (!bucket || typeof bucket !== "object") {
      continue;
    }

    const files = (bucket as Record<string, unknown>).files;
    if (!Array.isArray(files)) {
      continue;
    }

    for (const file of files) {
      if (!file || typeof file !== "object") {
        continue;
      }
      const entry = file as Record<string, unknown>;
      if (!hasValue(entry.from) || !hasValue(entry.to)) {
        continue;
      }
      mappings.push({ fromPattern: entry.from, toPattern: entry.to });
    }
  }

  return mappings;
}

function findBucketMappingForSourcePath(
  sourcePath: string,
  mappings: BucketFileMapping[],
  sourceLocale: string,
): BucketFileMapping | null {
  for (const mapping of mappings) {
    const resolvedSource = resolveSourcePath(mapping.fromPattern, sourceLocale);
    if (
      sourcePath === resolvedSource ||
      pathMatchesPattern(sourcePath, mapping.fromPattern) ||
      pathMatchesPattern(sourcePath, resolvedSource)
    ) {
      return mapping;
    }
  }

  return null;
}

/** Paths of the project's files that came from the repository. */
async function listRepositorySourcePaths(input: {
  organizationId: string;
  projectId: string;
}): Promise<string[]> {
  const rows = await db
    .selectDistinct({ sourcePath: schema.repositorySourceFileVersions.sourcePath })
    .from(schema.repositorySourceFileVersions)
    .innerJoin(
      schema.storedFiles,
      eq(schema.storedFiles.id, schema.repositorySourceFileVersions.storedFileId),
    )
    .where(
      and(
        eq(schema.repositorySourceFileVersions.organizationId, input.organizationId),
        eq(schema.repositorySourceFileVersions.projectId, input.projectId),
        eq(schema.storedFiles.role, "source"),
        eq(schema.storedFiles.sourceKind, "repository_file"),
      ),
    );
  return rows.map((row) => row.sourcePath);
}

async function loadProjectTargetLocales(input: {
  organizationId: string;
  projectId: string;
}): Promise<string[]> {
  const [project] = await db
    .select({ targetLocales: schema.projects.targetLocales })
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.id, input.projectId),
        eq(schema.projects.organizationId, input.organizationId),
      ),
    )
    .limit(1);
  return project?.targetLocales ?? [];
}

function approvedCountKey(sourcePath: string, locale: string): string {
  return `${sourcePath}\u0000${locale}`;
}

/**
 * Approved, non-empty translations per file and locale on the default branch that the project's
 * delivery requirement lets out: the same rows the file writers read with
 * `approvedTranslationsOnly`. A pair left out has none.
 */
async function countApprovedTranslations(input: {
  organizationId: string;
  projectId: string;
  sourcePaths: string[];
  locales: string[];
}): Promise<Map<string, number>> {
  const requirement = await loadProjectDeliveryRequirement(input);
  const asksForReviews = requirement === "one_review" || requirement === "two_reviews";
  const rows = await db
    .select({
      sourcePath: schema.repositorySourceFiles.sourcePath,
      locale: schema.projectTranslations.targetLocale,
      approvedCount: sql<number>`count(*)::int`,
      ids: asksForReviews
        ? sql<string[]>`array_agg(${schema.projectTranslations.id}::text)`
        : sql<string[]>`array[]::text[]`,
    })
    .from(schema.projectTranslations)
    .innerJoin(
      schema.projectTranslationKeys,
      eq(schema.projectTranslationKeys.id, schema.projectTranslations.translationKeyId),
    )
    .innerJoin(
      schema.repositorySourceFiles,
      eq(schema.repositorySourceFiles.id, schema.projectTranslationKeys.repositorySourceFileId),
    )
    .where(
      and(
        eq(schema.projectTranslations.organizationId, input.organizationId),
        eq(schema.projectTranslations.projectId, input.projectId),
        eq(schema.projectTranslations.status, "approved"),
        inArray(schema.projectTranslations.targetLocale, input.locales),
        gt(sql`length(btrim(${schema.projectTranslations.text}))`, 0),
        eq(schema.repositorySourceFiles.organizationId, input.organizationId),
        eq(schema.repositorySourceFiles.projectId, input.projectId),
        eq(schema.repositorySourceFiles.branchName, DEFAULT_PROJECT_BRANCH),
        inArray(schema.repositorySourceFiles.sourcePath, input.sourcePaths),
      ),
    )
    .groupBy(schema.repositorySourceFiles.sourcePath, schema.projectTranslations.targetLocale);

  if (!asksForReviews) {
    return new Map(
      rows.map((row) => [approvedCountKey(row.sourcePath, row.locale), Number(row.approvedCount)]),
    );
  }
  const deliverable = await findDeliverableTranslationIds({
    ...input,
    requirement,
    translations: rows.flatMap((row) => row.ids.map((id) => ({ id, status: "approved" }))),
  });
  return new Map(
    rows.map((row) => [
      approvedCountKey(row.sourcePath, row.locale),
      row.ids.filter((id) => deliverable.has(id)).length,
    ]),
  );
}

function fileExtension(path: string): string {
  const name = path.split("/").pop() ?? path;
  const dot = name.lastIndexOf(".");
  return dot === -1 ? "" : name.slice(dot).toLowerCase();
}

/**
 * A file's approved translations for one locale, written in the source file's own format.
 * Strings without an approved translation keep their source text. Whole-file formats use
 * their own writers; a file nothing can write is skipped with the reason.
 */
export async function loadApprovedTranslationFileContent(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  targetLocale: string;
}): Promise<ApprovedTranslationFileContent> {
  const fileInput = {
    organizationId: input.organizationId,
    projectId: input.projectId,
    sourcePath: input.sourcePath,
    targetLocale: input.targetLocale,
    approvedTranslationsOnly: true,
  };

  const sourceFormat = await loadProjectSourceFormatTranslationDownload(fileInput);
  if (sourceFormat) {
    // A file that could not be written in its own format is left as the repository has it:
    // a key/value JSON fallback would replace the file's layout.
    return sourceFormat.kind === "file"
      ? { status: "ready", content: Buffer.from(sourceFormat.content) }
      : { status: "skipped", reason: "export_unavailable" };
  }

  if (inferSupportedOfficeTranslationFileFormat(input.sourcePath)) {
    const office = await loadProjectOfficeTranslationDownload(fileInput);
    if (isErr(office)) {
      return { status: "skipped", reason: "export_failed" };
    }
    if (!office.value?.translatedKeyCount) {
      return { status: "skipped", reason: "no_approved_translations" };
    }
    // `.xls` sources are written as `.xlsx`, which the source's path cannot hold.
    if (office.value.extension !== fileExtension(input.sourcePath)) {
      return { status: "skipped", reason: "unsupported_format" };
    }
    return { status: "ready", content: office.value.content };
  }

  if (inferSupportedPdfTranslationFileFormat(input.sourcePath)) {
    const pdf = await loadProjectPdfTranslationDownload(fileInput);
    if (isErr(pdf)) {
      return {
        status: "skipped",
        reason:
          pdf.error.code === "pdf_script_unsupported" ? "unsupported_script" : "export_failed",
      };
    }
    if (!pdf.value?.translatedKeyCount) {
      return { status: "skipped", reason: "no_approved_translations" };
    }
    return { status: "ready", content: pdf.value.content };
  }

  const format = inferSupportedTranslationFileFormat(input.sourcePath);
  if (format === "txt") {
    const txt = await loadProjectTxtTranslationDownload(fileInput);
    if (isErr(txt)) {
      return { status: "skipped", reason: "export_failed" };
    }
    if (!txt.value?.translatedKeyCount) {
      return { status: "skipped", reason: "no_approved_translations" };
    }
    return { status: "ready", content: txt.value.content };
  }

  if (format === "html") {
    const html = await loadProjectHtmlTranslationDownload(fileInput);
    if (isErr(html)) {
      return { status: "skipped", reason: "export_failed" };
    }
    if (!html.value?.translatedKeyCount) {
      return { status: "skipped", reason: "no_approved_translations" };
    }
    return { status: "ready", content: html.value.content };
  }

  const translations = await loadProjectTranslationsAsPrefilledEntries({
    ...fileInput,
    readyTranslationsOnly: true,
  });
  if (translations.translatedKeyCount === 0) {
    return { status: "skipped", reason: "no_approved_translations" };
  }

  const prefilledInput = {
    organizationId: input.organizationId,
    projectId: input.projectId,
    sourcePath: input.sourcePath,
    prefilled: translations.prefilled,
  };
  const lottie = await loadProjectLottieTranslationDownload(prefilledInput);
  if (isErr(lottie)) {
    return { status: "skipped", reason: "export_failed" };
  }
  if (lottie.value) {
    return { status: "ready", content: Buffer.from(lottie.value.content) };
  }

  const subtitle = await loadProjectSubtitleTranslationDownload(prefilledInput);
  if (isErr(subtitle)) {
    return { status: "skipped", reason: "export_failed" };
  }
  if (subtitle.value) {
    return { status: "ready", content: Buffer.from(subtitle.value.content) };
  }

  return { status: "skipped", reason: "unsupported_format" };
}

/**
 * The locale files a pull translations run writes: for each repository file the i18n config
 * maps and each of its target locales the project translates, the project's current approved
 * translations in the file's own format. A locale with nothing approved is left out.
 */
export async function listPullTranslationExportCandidates(input: {
  organizationId: string;
  projectId: string;
  configJson: Record<string, unknown>;
}): Promise<PullTranslationExportCandidate[]> {
  const locales = parseI18nLocales(input.configJson);
  if (!locales) {
    return [];
  }

  const patterns = extractI18nBucketFilePatternsFromConfigJson(input.configJson);
  if (patterns.targetPatterns.length === 0) {
    return [];
  }

  const mappings = collectBucketFileMappings(input.configJson);
  if (mappings.length === 0) {
    return [];
  }

  const [sourcePaths, projectTargetLocales] = await Promise.all([
    listRepositorySourcePaths(input),
    loadProjectTargetLocales(input),
  ]);
  const projectLocales = new Set(projectTargetLocales);
  // The config lists the locales the repository holds; the project, the ones it translates.
  const targetLocales = locales.targetLocales.filter((locale) => projectLocales.has(locale));
  if (sourcePaths.length === 0 || targetLocales.length === 0) {
    return [];
  }

  const planned: Array<{ sourcePath: string; targetPath: string; locale: string }> = [];
  for (const sourcePath of sourcePaths) {
    const mapping = findBucketMappingForSourcePath(sourcePath, mappings, locales.sourceLocale);
    if (!mapping) {
      continue;
    }
    for (const locale of targetLocales) {
      const targetPath = resolveTargetPath(mapping.toPattern, locales.sourceLocale, locale);
      if (!isSafeRepositoryRelativePath(targetPath)) {
        continue;
      }
      planned.push({ sourcePath, targetPath, locale });
    }
  }

  if (planned.length === 0) {
    return [];
  }

  const approvedCounts = await countApprovedTranslations({
    organizationId: input.organizationId,
    projectId: input.projectId,
    sourcePaths: [...new Set(planned.map((item) => item.sourcePath))],
    locales: targetLocales,
  });

  const skipped = new Map<PullTranslationExportSkipReason, number>();
  const countSkip = (reason: PullTranslationExportSkipReason) =>
    skipped.set(reason, (skipped.get(reason) ?? 0) + 1);

  const candidates = await mapWithConcurrency(planned, EXPORT_CONCURRENCY, async (item) => {
    if (!approvedCounts.get(approvedCountKey(item.sourcePath, item.locale))) {
      countSkip("no_approved_translations");
      return null;
    }

    const file = await loadApprovedTranslationFileContent({
      organizationId: input.organizationId,
      projectId: input.projectId,
      sourcePath: item.sourcePath,
      targetLocale: item.locale,
    });
    if (file.status === "skipped") {
      countSkip(file.reason);
      return null;
    }

    return { ...item, content: file.content } satisfies PullTranslationExportCandidate;
  });

  if (skipped.size > 0) {
    logger.info(
      {
        organizationId: input.organizationId,
        projectId: input.projectId,
        plannedCount: planned.length,
        skippedByReason: Object.fromEntries(skipped),
      },
      "pull translations left out locale files",
    );
  }

  return candidates.filter(
    (candidate): candidate is PullTranslationExportCandidate => candidate !== null,
  );
}
