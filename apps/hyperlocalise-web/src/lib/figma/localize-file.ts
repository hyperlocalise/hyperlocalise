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
import { createHash } from "node:crypto";

import { and, desc, eq, inArray, or, sql } from "drizzle-orm";

import { isProjectWriteAllowed } from "@/api/auth/capability-guards";
import type { ApiAuthContext } from "@/api/auth/workos";
import { buildAccessibleJobsWhere, buildAccessibleProjectsWhere } from "@/api/auth/team-access";
import { db, schema } from "@/lib/database/client";
import type { FileStorageAdapter } from "@/lib/file-storage/types";
import {
  createRepositorySourceFileVersion,
  createStoredFile,
  getStoredFileContent,
  normalizeSourcePath,
} from "@/lib/file-storage/records";
import { figmaProjectLocalesMatch, isProjectSourceLocale } from "@/lib/figma/figma-locale-match";
import { canonicalizeLocale } from "@/lib/i18n/locales";
import { validateJobLocalesAgainstProject } from "@/lib/i18n/project-job-locales";
import { isErr } from "@/lib/primitives/result/results";
import { DEFAULT_PROJECT_BRANCH_NAME } from "@/lib/projects/branches/project-branch-name";
import { PROJECT_ARCHIVED_ERROR, projectIsArchived } from "@/lib/projects/archived-project";
import { enqueueSourceFileIngestAfterUpload } from "@/lib/projects/files/source-file-ingest";
import {
  isSourceFileIngestInProgress,
  type SourceFileIngestState,
} from "@/lib/projects/files/source-file-ingest-state";
import { getJobInputPayloadString } from "@/lib/projects/jobs/native-job-source-file-display";
import {
  createFileTranslationJob,
  enqueueExistingFileTranslationJob,
} from "@/lib/projects/jobs/enqueue-file-translation-job";
import { parseIntegrationJsonFileExtracted } from "@/lib/figma/integration-json-job-output";
import { omitMultiWordSameAsSourceTranslations } from "@/lib/figma/omit-multi-word-same-as-source";
import { createLogger } from "@/lib/log";
import type { JobQueue, TranslationJobEventData } from "@/lib/workflow/types";

const figmaLocalizeLogger = createLogger("figma-localize");

import {
  buildFigmaPageFileName,
  buildFigmaPageSourcePath,
  buildFigmaSourcePath,
  isFigmaStampSegmentKey,
  parseTranslationFile,
  propagateFigmaTranslationsBySharedSource,
  segmentsToTranslationFile,
} from "./segment-file";
import { buildFigmaKeyMetadata, FIGMA_KEY_METADATA_FIELD } from "./figma-key-metadata";
import type {
  CollectedFigmaPage,
  CollectFigmaPageResult,
  FigmaCurrentJobResult,
  FigmaDesignSegment,
  FigmaJobStatusName,
  FigmaLocalePageStatus,
  FigmaLocalePageStatusName,
  FigmaLocaleStatusesResult,
  FigmaLocalizationStatus,
  FigmaPageJob,
  FigmaSourcePullEntry,
  FigmaSourcePullPage,
  StartFigmaLocalizationResult,
} from "./types";
import {
  keepDeliverableTranslations,
  loadProjectDeliveryRequirement,
  requiresApproval,
} from "@/lib/projects/delivery/delivery-requirement";

type PublicJobOutputFile = {
  fileId: string;
  locale: string;
  filename: string;
};

function hasValue(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

/** Parses file-result outcome payloads for Figma pull/status responses. */
export function publicJobOutputFiles(input: {
  type: string | null;
  outcomeKind: string | null;
  outcomePayload: unknown;
}): PublicJobOutputFile[] | null {
  if (input.type !== "file" || input.outcomeKind !== "file_result") {
    return null;
  }

  if (!input.outcomePayload || typeof input.outcomePayload !== "object") {
    return null;
  }

  const outputFiles = (input.outcomePayload as Record<string, unknown>).outputFiles;
  if (!Array.isArray(outputFiles)) {
    return null;
  }

  const parsed: PublicJobOutputFile[] = [];
  for (const value of outputFiles) {
    if (!value || typeof value !== "object") {
      return null;
    }
    const candidate = value as Record<string, unknown>;
    if (
      !hasValue(candidate.fileId) ||
      !hasValue(candidate.locale) ||
      !hasValue(candidate.filename)
    ) {
      return null;
    }
    parsed.push({
      fileId: candidate.fileId,
      locale: candidate.locale,
      filename: candidate.filename,
    });
  }

  return parsed;
}

async function loadTranslationsByLocale(input: {
  organizationId: string;
  projectId: string;
  outputFiles: PublicJobOutputFile[];
  sourceByKey?: Record<string, string>;
}) {
  const translationsByLocale: Record<string, Record<string, string>> = {};
  const integrationSource =
    input.sourceByKey && Object.keys(input.sourceByKey).some(isFigmaStampSegmentKey);

  for (const outputFile of input.outputFiles) {
    const { content } = await getStoredFileContent({
      organizationId: input.organizationId,
      projectId: input.projectId,
      fileId: outputFile.fileId,
    });

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(content.toString("utf8")) as Record<string, unknown>;
    } catch {
      throw new Error("translation_output_parse_failed");
    }

    const stampOnly = parseTranslationFile(parsed);
    const entries =
      integrationSource && input.sourceByKey
        ? parseIntegrationJsonFileExtracted(parsed, input.sourceByKey)
        : stampOnly;
    translationsByLocale[outputFile.locale] = entries;
  }

  return translationsByLocale;
}

/** Job output fills missing editor rows; Content Editor text still wins
 * unless the editor row is only the source fallback. */
export function mergeFigmaPullTranslations(
  editorTranslations: Record<string, string>,
  jobTranslations: Record<string, string>,
  sourceByKey: Record<string, string> = {},
): Record<string, string> {
  const merged: Record<string, string> = {};
  const jobEntries =
    Object.keys(sourceByKey).length > 0
      ? omitMultiWordSameAsSourceTranslations(sourceByKey, jobTranslations)
      : jobTranslations;
  for (const [key, value] of Object.entries(jobEntries)) {
    if (value.trim().length > 0) {
      merged[key] = value;
    }
  }
  for (const [key, value] of Object.entries(editorTranslations)) {
    const editor = value.trim();
    if (!editor) {
      continue;
    }
    const source = (sourceByKey[key] ?? "").trim();
    const job = (merged[key] ?? "").trim();
    if (source && editor === source && job && job !== source) {
      continue;
    }
    merged[key] = value;
  }
  return merged;
}

function localeKey(locale: string): string {
  return locale.trim().toLowerCase();
}

function sliceFigmaPageJobForLocale(job: FigmaPageJob, locale: string): FigmaPageJob {
  const picked = pickTranslationsForLocale(job.translationsByLocale, locale);
  if (!picked) {
    return job;
  }
  return {
    ...job,
    translationsByLocale: { [locale.trim()]: picked },
    targetLocales: [locale.trim()],
  };
}

export function pickTranslationsForLocale(
  translationsByLocale: Record<string, Record<string, string>>,
  locale: string,
): Record<string, string> | undefined {
  const trimmed = locale.trim();
  if (!trimmed) {
    return undefined;
  }
  if (translationsByLocale[trimmed]) {
    return translationsByLocale[trimmed];
  }
  const canonical = canonicalizeLocale(trimmed);
  if (canonical && translationsByLocale[canonical]) {
    return translationsByLocale[canonical];
  }
  const targetKey = localeKey(trimmed);
  const match = Object.entries(translationsByLocale).find(
    ([entryLocale]) => localeKey(entryLocale) === targetKey,
  );
  if (match && countNonEmptyTranslations(match[1])) {
    return match[1];
  }

  return undefined;
}

function countNonEmptyTranslations(translations: Record<string, string>): number {
  return Object.values(translations).filter((value) => value.trim().length > 0).length;
}

function figmaEditorTranslationLookupKey(locale: string, sourcePath: string) {
  return `${locale}\0${sourcePath}`;
}

async function loadFigmaEditorTranslationsBySourcePaths(input: {
  organizationId: string;
  projectId: string;
  locales: string[];
  sourcePaths: string[];
  /** Leave out what the project's delivery requirement holds back. */
  deliverableOnly?: boolean;
}): Promise<Map<string, Record<string, string>>> {
  const locales = [...new Set(input.locales.map((locale) => locale.trim()).filter(Boolean))];
  const sourcePaths = [...new Set(input.sourcePaths.filter((path) => path.trim().length > 0))];
  const result = new Map<string, Record<string, string>>();
  if (locales.length === 0 || sourcePaths.length === 0) {
    return result;
  }

  const saved = await db
    .select({
      id: schema.projectTranslations.id,
      status: schema.projectTranslations.status,
      key: schema.projectTranslationKeys.key,
      text: schema.projectTranslations.text,
      locale: schema.projectTranslations.targetLocale,
      sourcePath: schema.repositorySourceFiles.sourcePath,
    })
    .from(schema.projectTranslations)
    .innerJoin(
      schema.projectTranslationKeys,
      eq(schema.projectTranslations.translationKeyId, schema.projectTranslationKeys.id),
    )
    .innerJoin(
      schema.repositorySourceFiles,
      eq(schema.projectTranslationKeys.repositorySourceFileId, schema.repositorySourceFiles.id),
    )
    .where(
      and(
        eq(schema.projectTranslations.organizationId, input.organizationId),
        eq(schema.projectTranslations.projectId, input.projectId),
        inArray(schema.projectTranslations.targetLocale, locales),
        inArray(schema.repositorySourceFiles.sourcePath, sourcePaths),
      ),
    );
  const rows = input.deliverableOnly
    ? await keepDeliverableTranslations({
        organizationId: input.organizationId,
        projectId: input.projectId,
        rows: saved,
      })
    : saved;

  for (const row of rows) {
    if (row.text.trim().length === 0 || !isFigmaStampSegmentKey(row.key)) {
      continue;
    }
    const lookupKey = figmaEditorTranslationLookupKey(row.locale, row.sourcePath);
    let segments = result.get(lookupKey);
    if (!segments) {
      segments = {};
      result.set(lookupKey, segments);
    }
    segments[row.key] = row.text;
  }
  return result;
}

const textArray = (values: string[]) =>
  sql`array[${sql.join(
    values.map((value) => sql`${value}`),
    sql`, `,
  )}]::text[]`;

/** Counts each file's visible strings per language, by `figmaEditorTranslationLookupKey`. */
async function loadFigmaPageProgress(input: {
  organizationId: string;
  projectId: string;
  locales: string[];
  sourcePaths: string[];
}): Promise<Map<string, FigmaPageProgress>> {
  if (input.locales.length === 0 || input.sourcePaths.length === 0) {
    return new Map();
  }
  const result = await db.execute<FigmaPageProgress & { source_path: string; locale: string }>(sql`
    select f.source_path, l.locale,
      count(*)::int as total,
      count(*) filter (where t.text ~ '[^[:space:]]')::int as translated,
      count(*) filter (where t.status = 'approved')::int as approved
    from repository_source_files f
    join project_translation_keys k on k.repository_source_file_id = f.id
    cross join unnest(${textArray(input.locales)}) as l(locale)
    left join project_translations t on t.translation_key_id = k.id and t.target_locale = l.locale
    where f.organization_id = ${input.organizationId}
      and f.project_id = ${input.projectId}
      and f.branch_name = ${DEFAULT_PROJECT_BRANCH_NAME}
      and f.source_path = any(${textArray(input.sourcePaths)})
      and k.is_hidden = false
    group by f.source_path, l.locale`);
  return new Map(
    result.rows.map(({ source_path, locale, total, translated, approved }) => [
      figmaEditorTranslationLookupKey(locale, source_path),
      { total, translated, approved },
    ]),
  );
}

async function loadFigmaEditorTranslationsBySourcePath(input: {
  organizationId: string;
  projectId: string;
  locale: string;
  sourcePath: string;
  deliverableOnly?: boolean;
}): Promise<Record<string, string>> {
  const batched = await loadFigmaEditorTranslationsBySourcePaths({
    organizationId: input.organizationId,
    projectId: input.projectId,
    locales: [input.locale],
    sourcePaths: [input.sourcePath],
    deliverableOnly: input.deliverableOnly,
  });
  return batched.get(figmaEditorTranslationLookupKey(input.locale, input.sourcePath)) ?? {};
}

async function mergeFigmaTranslationsWithEditor(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  jobTranslations: Record<string, Record<string, string>>;
  targetLocales: string[];
  sourceByKey?: Record<string, string>;
  /** A string's text may fill others with the same source. */
  shareBySource: boolean;
}): Promise<Record<string, Record<string, string>>> {
  const localeSet = new Set<string>([
    ...Object.keys(input.jobTranslations),
    ...input.targetLocales.map((locale) => locale.trim()).filter(Boolean),
  ]);
  const mergedByLocale: Record<string, Record<string, string>> = {};

  await Promise.all(
    [...localeSet].map(async (locale) => {
      const editor = await loadFigmaEditorTranslationsBySourcePath({
        organizationId: input.organizationId,
        projectId: input.projectId,
        locale,
        sourcePath: input.sourcePath,
        deliverableOnly: true,
      });
      const jobForLocale = input.jobTranslations[locale] ?? {};
      let merged = mergeFigmaPullTranslations(editor, jobForLocale, input.sourceByKey);
      if (
        input.shareBySource &&
        input.sourceByKey &&
        countNonEmptyTranslations(input.sourceByKey) > 0
      ) {
        merged = propagateFigmaTranslationsBySharedSource(input.sourceByKey, merged);
      }
      if (countNonEmptyTranslations(merged) > 0) {
        mergedByLocale[locale] = merged;
      }
    }),
  );

  return mergedByLocale;
}

function readMetadataString(inputPayload: unknown, key: string): string | null {
  if (!inputPayload || typeof inputPayload !== "object") {
    return null;
  }

  const payload = inputPayload as Record<string, unknown>;
  const nested = payload.fileInput;
  const metadataSource =
    nested && typeof nested === "object"
      ? (nested as Record<string, unknown>).metadata
      : payload.metadata;

  if (!metadataSource || typeof metadataSource !== "object") {
    return null;
  }

  const value = (metadataSource as Record<string, unknown>)[key];
  return typeof value === "string" && value.length > 0 ? value : null;
}

/** True when a translation job was created by the Figma plugin integration. */
export function isFigmaIntegrationJob(inputPayload: unknown) {
  return readMetadataString(inputPayload, "integration") === "figma-plugin";
}

/** True when job metadata points at this Figma file and page. */
export function figmaJobMatchesPage(
  inputPayload: unknown,
  input: { fileKey: string; pageId: string },
) {
  return (
    isFigmaIntegrationJob(inputPayload) &&
    readMetadataString(inputPayload, "figmaFileKey") === input.fileKey &&
    readMetadataString(inputPayload, "figmaPageId") === input.pageId
  );
}

const FIGMA_JOB_STATUSES = new Set<FigmaJobStatusName>([
  "queued",
  "running",
  "waiting_for_review",
  "succeeded",
  "failed",
  "cancelled",
]);

export function publicFigmaJobStatus(status: string): FigmaJobStatusName {
  if (FIGMA_JOB_STATUSES.has(status as FigmaJobStatusName)) {
    return status as FigmaJobStatusName;
  }
  return "queued";
}

/** How many of a page's strings have a translation in one language, and how many are approved. */
export type FigmaPageProgress = { total: number; translated: number; approved: number };

/**
 * How far a page is in one language. Its strings decide, wherever their text came from: a job says
 * only that work is going on, or that it failed and left strings without a translation.
 */
export function figmaPageLocaleStatus(
  jobStatus: FigmaJobStatusName | null,
  { total, translated, approved }: FigmaPageProgress,
): FigmaLocalePageStatusName {
  if (jobStatus === "queued" || jobStatus === "running") {
    return jobStatus;
  }
  if (total > 0 && approved >= total) {
    return "succeeded";
  }
  if ((jobStatus === "failed" || jobStatus === "cancelled") && translated < total) {
    return jobStatus;
  }
  if (translated > 0) {
    return "waiting_for_review";
  }
  // A finished job can have text to apply that is not saved as a translation yet.
  return jobStatus === "succeeded" ? "waiting_for_review" : (jobStatus ?? "missing");
}

export function figmaJobHasPullableTranslations(status: FigmaJobStatusName) {
  return status === "succeeded" || status === "waiting_for_review";
}

export const FIGMA_SOURCE_INGEST_WAIT_TIMEOUT_MS = 20_000;
export const FIGMA_SOURCE_INGEST_WAIT_INTERVAL_MS = 500;

export function figmaSourceIngestIsSettled(state: string | null | undefined) {
  return state != null && !isSourceFileIngestInProgress(state as SourceFileIngestState);
}

async function loadFigmaSourceIngestStates(input: {
  organizationId: string;
  projectId: string;
  sourcePaths: string[];
}): Promise<Array<string | null>> {
  if (input.sourcePaths.length === 0) {
    return [];
  }

  const rows = await db
    .select({
      sourcePath: schema.repositorySourceFileVersions.sourcePath,
      ingestState: schema.repositorySourceFileVersions.ingestState,
    })
    .from(schema.repositorySourceFileVersions)
    .where(
      and(
        eq(schema.repositorySourceFileVersions.organizationId, input.organizationId),
        eq(schema.repositorySourceFileVersions.projectId, input.projectId),
        inArray(schema.repositorySourceFileVersions.sourcePath, input.sourcePaths),
      ),
    )
    .orderBy(desc(schema.repositorySourceFileVersions.createdAt));

  const latest = new Map<string, string>();
  for (const row of rows) {
    if (!latest.has(row.sourcePath)) {
      latest.set(row.sourcePath, row.ingestState);
    }
  }
  return input.sourcePaths.map((sourcePath) => latest.get(sourcePath) ?? null);
}

export async function waitForFigmaSourceIngest(input: {
  organizationId: string;
  projectId: string;
  sourcePaths: string[];
  timeoutMs?: number;
  intervalMs?: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  loadStates?: () => Promise<Array<string | null>>;
}): Promise<boolean> {
  if (input.sourcePaths.length === 0) {
    return true;
  }

  const timeoutMs = input.timeoutMs ?? FIGMA_SOURCE_INGEST_WAIT_TIMEOUT_MS;
  const intervalMs = input.intervalMs ?? FIGMA_SOURCE_INGEST_WAIT_INTERVAL_MS;
  const now = input.now ?? Date.now;
  const sleep =
    input.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const loadStates = input.loadStates ?? (() => loadFigmaSourceIngestStates(input));
  const startedAt = now();

  while (true) {
    const states = await loadStates();
    if (
      states.length === input.sourcePaths.length &&
      states.every((state) => figmaSourceIngestIsSettled(state))
    ) {
      return true;
    }
    if (now() - startedAt >= timeoutMs) {
      return false;
    }
    await sleep(intervalMs);
  }
}

function readJobSourceLocale(inputPayload: unknown): string | null {
  if (!inputPayload || typeof inputPayload !== "object") {
    return null;
  }
  const value = (inputPayload as Record<string, unknown>).sourceLocale;
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function readJobTargetLocales(inputPayload: unknown): string[] {
  if (!inputPayload || typeof inputPayload !== "object") {
    return [];
  }
  const locales = (inputPayload as Record<string, unknown>).targetLocales;
  if (!Array.isArray(locales)) {
    return [];
  }
  return locales.filter((value): value is string => typeof value === "string" && value.length > 0);
}

type FigmaJobSnapshot = {
  id: string;
  status: string;
  projectId: string | null;
  inputPayload: unknown;
  lastError: string | null;
  type: string | null;
  outcomeKind: string | null;
  outcomePayload: unknown;
};

function figmaJobSelectFields() {
  return {
    id: schema.jobs.id,
    status: schema.jobs.status,
    projectId: schema.jobs.projectId,
    inputPayload: schema.jobs.inputPayload,
    lastError: schema.jobs.lastError,
    type: schema.translationJobDetails.type,
    outcomeKind: schema.translationJobDetails.outcomeKind,
    outcomePayload: schema.jobs.outcomePayload,
  };
}

/** An uploaded page's texts by key, or null when the file is gone or damaged. */
async function loadFigmaSourceByKey(input: {
  organizationId: string;
  projectId: string;
  sourceFileId: string | null;
}): Promise<Record<string, string> | null> {
  if (!input.sourceFileId) {
    return null;
  }
  try {
    const { content } = await getStoredFileContent({
      organizationId: input.organizationId,
      projectId: input.projectId,
      fileId: input.sourceFileId,
    });
    const parsed = JSON.parse(content.toString("utf8")) as Record<string, unknown>;
    return Object.fromEntries(
      Object.entries(parseTranslationFile(parsed)).filter(
        ([key, value]) => isFigmaStampSegmentKey(key) && value.trim().length > 0,
      ),
    );
  } catch {
    return null;
  }
}

async function toFigmaPageJob(input: {
  job: FigmaJobSnapshot;
  organizationId: string;
}): Promise<FigmaPageJob> {
  const projectId = input.job.projectId;
  if (!projectId) {
    throw new Error("translation_job_missing_project");
  }

  const status = publicFigmaJobStatus(input.job.status);
  const sourcePath =
    readMetadataString(input.job.inputPayload, "sourcePath") ??
    normalizeSourcePath(
      buildFigmaSourcePath(
        readMetadataString(input.job.inputPayload, "figmaFileKey") ?? "unknown",
        readMetadataString(input.job.inputPayload, "figmaPageId") ?? "unknown",
      ),
    );

  let translationsByLocale: Record<string, Record<string, string>> = {};
  const targetLocales = readJobTargetLocales(input.job.inputPayload);
  if (figmaJobHasPullableTranslations(status)) {
    const jobSourceLocale = readJobSourceLocale(input.job.inputPayload);
    const sourceFileId = getJobInputPayloadString(input.job.inputPayload, "sourceFileId");
    const sourceByKey =
      (await loadFigmaSourceByKey({
        organizationId: input.organizationId,
        projectId,
        sourceFileId,
      })) ?? {};

    // The job's own files hold text no one approved, and a text copied to another string with the
    // same source would skip that string's reviews.
    const holdsBack = requiresApproval(
      await loadProjectDeliveryRequirement({ organizationId: input.organizationId, projectId }),
    );
    const outputFiles = holdsBack ? [] : (publicJobOutputFiles(input.job) ?? []);
    const jobTranslations =
      outputFiles.length > 0
        ? await loadTranslationsByLocale({
            organizationId: input.organizationId,
            projectId,
            outputFiles,
            sourceByKey,
          })
        : {};
    translationsByLocale = await mergeFigmaTranslationsWithEditor({
      organizationId: input.organizationId,
      projectId,
      sourcePath,
      jobTranslations,
      targetLocales,
      sourceByKey,
      shareBySource: !holdsBack,
    });

    if (jobSourceLocale && countNonEmptyTranslations(sourceByKey) > 0) {
      const editorSource = await loadFigmaEditorTranslationsBySourcePath({
        organizationId: input.organizationId,
        projectId,
        locale: jobSourceLocale,
        sourcePath,
      });
      const mergedSource = mergeFigmaPullTranslations(editorSource, sourceByKey);
      if (countNonEmptyTranslations(mergedSource) > 0) {
        translationsByLocale[jobSourceLocale] = mergedSource;
      }
    }
  }

  return {
    jobId: input.job.id,
    status,
    projectId,
    sourcePath,
    targetLocales: readJobTargetLocales(input.job.inputPayload),
    lastError: input.job.lastError,
    translationsByLocale,
  };
}

export async function getAccessibleFigmaProject(auth: ApiAuthContext, projectId: string) {
  const [project] = await db
    .select({
      id: schema.projects.id,
      name: schema.projects.name,
      source: schema.projects.source,
      sourceLocale: schema.projects.sourceLocale,
      targetLocales: schema.projects.targetLocales,
    })
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.id, projectId),
        eq(schema.projects.source, "native"),
        await buildAccessibleProjectsWhere(auth),
      ),
    )
    .limit(1);

  return project ?? null;
}

function readStoredFileMetadataString(
  metadata: Record<string, unknown>,
  key: string,
): string | null {
  const value = metadata[key];
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}

export async function collectFigmaPage(input: {
  auth: ApiAuthContext;
  apiKeyId: string;
  projectId: string;
  fileKey: string;
  pageId: string;
  fileName?: string;
  pageName?: string;
  segments: FigmaDesignSegment[];
  /** Labels for every string in the file. */
  tags?: string[];
  /** Keep approved translations approved when a string's text changes. */
  keepApprovedTranslations?: boolean;
  fileStorageAdapter?: FileStorageAdapter;
}): Promise<CollectFigmaPageResult> {
  if (!isProjectWriteAllowed(input.auth.membership.role)) {
    throw new Error("source_upload_forbidden");
  }

  const project = await getAccessibleFigmaProject(input.auth, input.projectId);
  if (!project) {
    throw new Error("figma_project_not_found");
  }
  if (await projectIsArchived(project.id)) {
    throw new Error(PROJECT_ARCHIVED_ERROR.code);
  }

  const organizationId = input.auth.organization.localOrganizationId;
  const sourcePath = buildFigmaPageSourcePath({
    fileName: input.fileName,
    fileKey: input.fileKey,
    pageName: input.pageName,
    pageId: input.pageId,
  });
  const translationFile = segmentsToTranslationFile(input.segments);
  const segmentCount = Object.keys(translationFile).length;
  if (segmentCount === 0) {
    throw new Error("figma_no_text_segments");
  }

  const fileBody = JSON.stringify(translationFile, null, 2);
  const sourceHash = createHash("sha256").update(fileBody).digest("hex");
  const keyMetadata = buildFigmaKeyMetadata(input.segments, translationFile, input.tags);
  const adapter = input.fileStorageAdapter;
  const filename = buildFigmaPageFileName({
    pageName: input.pageName,
    pageId: input.pageId,
  });

  const storedFile = await createStoredFile({
    organizationId,
    projectId: project.id,
    createdByUserId: input.auth.user.localUserId,
    role: "source",
    sourceKind: "repository_file",
    filename,
    contentType: "application/json",
    content: Buffer.from(fileBody, "utf8"),
    metadata: {
      sourcePath,
      sourceHash,
      uploadSurface: "figma_plugin",
      integration: "figma-plugin",
      figmaFileKey: input.fileKey,
      figmaPageId: input.pageId,
      segmentCount,
      ...(keyMetadata ? { [FIGMA_KEY_METADATA_FIELD]: keyMetadata } : {}),
    },
    adapter,
  });

  const version = await createRepositorySourceFileVersion({
    storedFile,
    sourcePath,
    sourceHash,
    uploadedByApiKeyId: input.apiKeyId,
    uploadedByUserId: input.auth.user.localUserId,
    uploadSurface: "figma_plugin",
    keepApprovedTranslations: input.keepApprovedTranslations === true,
  });

  try {
    await enqueueSourceFileIngestAfterUpload({
      organizationId,
      projectId: project.id,
      storedFileId: storedFile.id,
      sourceFileVersionId: version.id,
      sourcePath,
      sourceHash,
    });
  } catch (error) {
    figmaLocalizeLogger.warn("figma source ingest enqueue failed", {
      organizationId,
      projectId: project.id,
      storedFileId: storedFile.id,
      errorCode: error instanceof Error ? error.message : "unknown",
    });
  }

  return {
    projectId: project.id,
    sourceFileId: storedFile.id,
    sourcePath,
    segmentCount,
  };
}

export async function listCollectedFigmaPages(input: {
  organizationId: string;
  projectId: string;
  fileKey: string;
  pageIds: string[];
}): Promise<CollectedFigmaPage[]> {
  const uniquePageIds = [...new Set(input.pageIds.filter((pageId) => pageId.trim().length > 0))];
  if (uniquePageIds.length === 0) {
    return [];
  }

  const rows = await db
    .select({
      id: schema.storedFiles.id,
      metadata: schema.storedFiles.metadata,
      createdAt: schema.storedFiles.createdAt,
    })
    .from(schema.storedFiles)
    .where(
      and(
        eq(schema.storedFiles.organizationId, input.organizationId),
        eq(schema.storedFiles.projectId, input.projectId),
        eq(schema.storedFiles.role, "source"),
        sql`${schema.storedFiles.metadata}->>'integration' = 'figma-plugin'`,
        sql`${schema.storedFiles.metadata}->>'figmaFileKey' = ${input.fileKey}`,
        or(
          ...uniquePageIds.map(
            (pageId) => sql`${schema.storedFiles.metadata}->>'figmaPageId' = ${pageId}`,
          ),
        ),
      ),
    )
    .orderBy(desc(schema.storedFiles.createdAt));

  const latestByPageId = new Map<string, CollectedFigmaPage>();
  for (const row of rows) {
    const metadata =
      row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata)
        ? (row.metadata as Record<string, unknown>)
        : {};
    const pageId = readStoredFileMetadataString(metadata, "figmaPageId");
    const sourcePath = readStoredFileMetadataString(metadata, "sourcePath");
    if (!pageId || !sourcePath || latestByPageId.has(pageId)) {
      continue;
    }
    const segmentCount =
      typeof metadata.segmentCount === "number" && Number.isFinite(metadata.segmentCount)
        ? metadata.segmentCount
        : 0;
    latestByPageId.set(pageId, {
      pageId,
      sourcePath,
      sourceFileId: row.id,
      segmentCount,
    });
  }

  return uniquePageIds
    .map((pageId) => latestByPageId.get(pageId))
    .filter((page): page is CollectedFigmaPage => page != null);
}

async function listFigmaFileJobs(input: {
  auth: ApiAuthContext;
  projectId: string;
  fileKey: string;
}): Promise<FigmaJobSnapshot[]> {
  const organizationId = input.auth.organization.localOrganizationId;
  const accessibleJobsWhere = await buildAccessibleJobsWhere(input.auth);
  const rows = await db
    .select(figmaJobSelectFields())
    .from(schema.jobs)
    .leftJoin(schema.translationJobDetails, eq(schema.translationJobDetails.jobId, schema.jobs.id))
    .where(
      and(
        eq(schema.jobs.organizationId, organizationId),
        eq(schema.jobs.kind, "translation"),
        eq(schema.jobs.projectId, input.projectId),
        accessibleJobsWhere,
        sql`${schema.jobs.inputPayload}->'metadata'->>'integration' = 'figma-plugin'`,
        sql`${schema.jobs.inputPayload}->'metadata'->>'figmaFileKey' = ${input.fileKey}`,
      ),
    )
    .orderBy(desc(schema.jobs.createdAt));

  return rows.filter(
    (job) =>
      isFigmaIntegrationJob(job.inputPayload) &&
      readMetadataString(job.inputPayload, "figmaFileKey") === input.fileKey,
  );
}

export async function listFigmaPageLocaleStatuses(input: {
  auth: ApiAuthContext;
  projectId: string;
  fileKey: string;
  pageIds: string[];
}): Promise<FigmaLocaleStatusesResult> {
  const project = await getAccessibleFigmaProject(input.auth, input.projectId);
  if (!project) {
    throw new Error("figma_project_not_found");
  }

  const organizationId = input.auth.organization.localOrganizationId;
  const pageIds = [...new Set(input.pageIds.filter((pageId) => pageId.trim().length > 0))];
  const pages = await listCollectedFigmaPages({
    organizationId,
    projectId: project.id,
    fileKey: input.fileKey,
    pageIds,
  });
  const collectedByPageId = new Map(pages.map((page) => [page.pageId, page]));
  const jobs = await listFigmaFileJobs({
    auth: input.auth,
    projectId: project.id,
    fileKey: input.fileKey,
  });

  const sourceLocale = project.sourceLocale?.trim() || "en";
  const targetLocales = project.targetLocales ?? [];

  const sourcePages: FigmaLocalePageStatus[] = pageIds.map((pageId) => ({
    pageId,
    status: collectedByPageId.has(pageId) ? "succeeded" : "missing",
  }));

  const locales: FigmaLocaleStatusesResult["locales"] = [
    {
      locale: sourceLocale,
      isSource: true,
      pages: sourcePages,
    },
  ];

  const wantedLocales = targetLocales
    .map((locale) => locale.trim())
    .filter((locale) => locale && locale !== sourceLocale);
  const progressByLocaleAndPath = await loadFigmaPageProgress({
    organizationId,
    projectId: project.id,
    locales: wantedLocales,
    sourcePaths: pages.map((page) => page.sourcePath),
  });

  for (const locale of wantedLocales) {
    const localePages = pageIds.map((pageId): FigmaLocalePageStatus => {
      const collected = collectedByPageId.get(pageId);
      if (!collected) {
        return { pageId, status: "missing" };
      }
      const job = jobs.find(
        (candidate) =>
          figmaJobMatchesPage(candidate.inputPayload, { fileKey: input.fileKey, pageId }) &&
          readJobTargetLocales(candidate.inputPayload).some((target) =>
            figmaProjectLocalesMatch(target, locale),
          ),
      );
      const progress = progressByLocaleAndPath.get(
        figmaEditorTranslationLookupKey(locale, collected.sourcePath),
      ) ?? { total: 0, translated: 0, approved: 0 };
      return {
        pageId,
        status: figmaPageLocaleStatus(job ? publicFigmaJobStatus(job.status) : null, progress),
        stringCount: progress.total,
        translatedCount: progress.translated,
      };
    });
    locales.push({ locale, isSource: false, pages: localePages });
  }

  return { locales, pages };
}

export async function startFigmaLocalization(input: {
  auth: ApiAuthContext;
  apiKeyId: string;
  projectId: string;
  fileKey: string;
  pageId: string;
  fileName?: string;
  pageName?: string;
  sourceLocale: string;
  targetLocales: string[];
  segments: FigmaDesignSegment[];
  generate: boolean;
  jobQueue: JobQueue<TranslationJobEventData>;
  fileStorageAdapter?: FileStorageAdapter;
}): Promise<StartFigmaLocalizationResult> {
  const project = await getAccessibleFigmaProject(input.auth, input.projectId);
  if (!project) {
    throw new Error("figma_project_not_found");
  }

  const localeValidation = validateJobLocalesAgainstProject(project, {
    sourceLocale: input.sourceLocale,
    targetLocales: input.targetLocales,
  });
  if (isErr(localeValidation)) {
    throw new Error(localeValidation.error.code);
  }

  const organizationId = input.auth.organization.localOrganizationId;
  const collected = await collectFigmaPage({
    auth: input.auth,
    apiKeyId: input.apiKeyId,
    projectId: project.id,
    fileKey: input.fileKey,
    pageId: input.pageId,
    fileName: input.fileName,
    pageName: input.pageName,
    segments: input.segments,
    fileStorageAdapter: input.fileStorageAdapter,
  });

  const created = await createFileTranslationJob({
    organizationId,
    projectId: project.id,
    createdByUserId: input.auth.user.localUserId,
    ownerUserId: input.auth.user.localUserId,
    sourceFileId: collected.sourceFileId,
    sourceLocale: input.sourceLocale,
    targetLocales: input.targetLocales,
    metadata: {
      integration: "figma-plugin",
      figmaFileKey: input.fileKey,
      figmaPageId: input.pageId,
      sourcePath: collected.sourcePath,
    },
  });
  if (!created.ok) {
    throw new Error(created.code);
  }

  if (input.generate) {
    const ingestReady = await waitForFigmaSourceIngest({
      organizationId,
      projectId: project.id,
      sourcePaths: [collected.sourcePath],
    });
    if (!ingestReady) {
      throw new Error("figma_source_ingest_timeout");
    }
    const generated = await enqueueExistingFileTranslationJob({
      organizationId,
      jobId: created.jobId,
      jobQueue: input.jobQueue,
    });
    if (!generated.ok) {
      throw new Error(generated.code);
    }
  }

  return {
    jobId: created.jobId,
    generated: input.generate,
    projectId: project.id,
    sourcePath: collected.sourcePath,
  };
}

export async function generateFigmaLocalization(input: {
  auth: ApiAuthContext;
  jobId: string;
  jobQueue: JobQueue<TranslationJobEventData>;
}): Promise<{ jobId: string }> {
  const organizationId = input.auth.organization.localOrganizationId;
  const job = await getFigmaTranslationJobSnapshot({
    jobId: input.jobId,
    organizationId,
    auth: input.auth,
  });

  const generated = await enqueueExistingFileTranslationJob({
    organizationId,
    jobId: job.id,
    jobQueue: input.jobQueue,
  });
  if (!generated.ok) {
    throw new Error(generated.code);
  }

  return { jobId: generated.jobId };
}

export async function generateFigmaLocaleJobs(input: {
  auth: ApiAuthContext;
  projectId: string;
  fileKey: string;
  pageId: string;
  sourceLocale?: string;
  targetLocales: string[];
  jobQueue: JobQueue<TranslationJobEventData>;
}): Promise<StartFigmaLocalizationResult> {
  const project = await getAccessibleFigmaProject(input.auth, input.projectId);
  if (!project) {
    throw new Error("figma_project_not_found");
  }

  const sourceLocale = input.sourceLocale?.trim() || project.sourceLocale?.trim() || "";
  const localeValidation = validateJobLocalesAgainstProject(project, {
    sourceLocale,
    targetLocales: input.targetLocales,
  });
  if (isErr(localeValidation)) {
    throw new Error(localeValidation.error.code);
  }

  const collected = await findLatestFigmaCollectedPage({
    auth: input.auth,
    fileKey: input.fileKey,
    pageId: input.pageId,
    projectId: project.id,
  });
  if (!collected) {
    throw new Error("figma_page_not_collected");
  }

  const organizationId = input.auth.organization.localOrganizationId;
  const ingestReady = await waitForFigmaSourceIngest({
    organizationId,
    projectId: project.id,
    sourcePaths: [collected.sourcePath],
  });
  if (!ingestReady) {
    throw new Error("figma_source_ingest_timeout");
  }

  const created = await createFileTranslationJob({
    organizationId,
    projectId: project.id,
    createdByUserId: input.auth.user.localUserId,
    ownerUserId: input.auth.user.localUserId,
    sourceFileId: collected.sourceFileId,
    sourceLocale,
    targetLocales: input.targetLocales,
    metadata: {
      integration: "figma-plugin",
      figmaFileKey: input.fileKey,
      figmaPageId: input.pageId,
      sourcePath: collected.sourcePath,
    },
  });
  if (!created.ok) {
    throw new Error(created.code);
  }

  const generated = await enqueueExistingFileTranslationJob({
    organizationId,
    jobId: created.jobId,
    jobQueue: input.jobQueue,
  });
  if (!generated.ok) {
    throw new Error(generated.code);
  }

  return {
    jobId: created.jobId,
    generated: true,
    projectId: project.id,
    sourcePath: collected.sourcePath,
  };
}

async function findLatestFigmaCollectedPage(input: {
  auth: ApiAuthContext;
  fileKey: string;
  pageId: string;
  projectId: string;
}): Promise<{ sourceFileId: string; sourcePath: string } | null> {
  const organizationId = input.auth.organization.localOrganizationId;
  const pages = await listCollectedFigmaPages({
    organizationId,
    projectId: input.projectId,
    fileKey: input.fileKey,
    pageIds: [input.pageId],
  });
  const page = pages[0];
  if (!page) {
    return null;
  }
  return { sourceFileId: page.sourceFileId, sourcePath: page.sourcePath };
}

async function getFigmaTranslationJobSnapshot(input: {
  jobId: string;
  organizationId: string;
  auth: ApiAuthContext;
}) {
  const accessibleJobsWhere = await buildAccessibleJobsWhere(input.auth);
  const [job] = await db
    .select(figmaJobSelectFields())
    .from(schema.jobs)
    .leftJoin(schema.translationJobDetails, eq(schema.translationJobDetails.jobId, schema.jobs.id))
    .where(
      and(
        eq(schema.jobs.id, input.jobId),
        eq(schema.jobs.organizationId, input.organizationId),
        accessibleJobsWhere,
      ),
    )
    .limit(1);

  if (!job || !isFigmaIntegrationJob(job.inputPayload)) {
    throw new Error("translation_job_not_found");
  }

  return job;
}

export async function getFigmaLocalizationStatus(input: {
  auth: ApiAuthContext;
  jobId: string;
}): Promise<FigmaLocalizationStatus> {
  const job = await getFigmaTranslationJobSnapshot({
    jobId: input.jobId,
    organizationId: input.auth.organization.localOrganizationId,
    auth: input.auth,
  });

  return toFigmaPageJob({
    job,
    organizationId: input.auth.organization.localOrganizationId,
  });
}

async function findLatestFigmaPageJob(input: {
  auth: ApiAuthContext;
  fileKey: string;
  pageId: string;
  projectId?: string;
}): Promise<FigmaJobSnapshot | null> {
  const organizationId = input.auth.organization.localOrganizationId;
  const accessibleJobsWhere = await buildAccessibleJobsWhere(input.auth);
  const conditions = [
    eq(schema.jobs.organizationId, organizationId),
    eq(schema.jobs.kind, "translation"),
    accessibleJobsWhere,
    sql`${schema.jobs.inputPayload}->'metadata'->>'integration' = 'figma-plugin'`,
    sql`${schema.jobs.inputPayload}->'metadata'->>'figmaFileKey' = ${input.fileKey}`,
    sql`${schema.jobs.inputPayload}->'metadata'->>'figmaPageId' = ${input.pageId}`,
  ];

  if (input.projectId) {
    conditions.push(eq(schema.jobs.projectId, input.projectId));
  }

  const [job] = await db
    .select(figmaJobSelectFields())
    .from(schema.jobs)
    .leftJoin(schema.translationJobDetails, eq(schema.translationJobDetails.jobId, schema.jobs.id))
    .where(and(...conditions))
    .orderBy(desc(schema.jobs.createdAt))
    .limit(1);

  if (!job || !figmaJobMatchesPage(job.inputPayload, input) || !job.projectId) {
    return null;
  }

  return job;
}

export async function getCurrentFigmaPageJob(input: {
  auth: ApiAuthContext;
  fileKey: string;
  pageId: string;
  projectId?: string;
}): Promise<FigmaCurrentJobResult> {
  if (input.projectId) {
    const project = await getAccessibleFigmaProject(input.auth, input.projectId);
    if (!project) {
      throw new Error("figma_project_not_found");
    }
  }

  const job = await findLatestFigmaPageJob(input);
  if (!job) {
    return { job: null };
  }

  return {
    job: await toFigmaPageJob({
      job,
      organizationId: input.auth.organization.localOrganizationId,
    }),
  };
}

async function loadFigmaKnownTextsBySourcePath(input: {
  organizationId: string;
  projectId: string;
  sourcePaths: string[];
}): Promise<Map<string, string[]>> {
  const byKey = new Map<string, string[]>();
  if (input.sourcePaths.length === 0) {
    return byKey;
  }

  const rows = await db
    .select({
      key: schema.projectTranslationKeys.key,
      text: schema.projectTranslations.text,
      sourcePath: schema.repositorySourceFiles.sourcePath,
    })
    .from(schema.projectTranslations)
    .innerJoin(
      schema.projectTranslationKeys,
      eq(schema.projectTranslations.translationKeyId, schema.projectTranslationKeys.id),
    )
    .innerJoin(
      schema.repositorySourceFiles,
      eq(schema.projectTranslationKeys.repositorySourceFileId, schema.repositorySourceFiles.id),
    )
    .where(
      and(
        eq(schema.projectTranslations.organizationId, input.organizationId),
        eq(schema.projectTranslations.projectId, input.projectId),
        inArray(schema.repositorySourceFiles.sourcePath, input.sourcePaths),
      ),
    );

  for (const row of rows) {
    if (row.text.trim().length === 0 || !row.sourcePath || !isFigmaStampSegmentKey(row.key)) {
      continue;
    }
    const texts = byKey.get(row.key) ?? [];
    if (!texts.includes(row.text)) {
      texts.push(row.text);
    }
    byKey.set(row.key, texts);
  }

  return byKey;
}

export function buildFigmaSourcePullEntries(input: {
  sourceFile: Record<string, string>;
  knownTextsByKey: Map<string, string[]>;
}): FigmaSourcePullEntry[] {
  const entries: FigmaSourcePullEntry[] = [];
  for (const [key, sourceRaw] of Object.entries(input.sourceFile)) {
    if (!isFigmaStampSegmentKey(key)) {
      continue;
    }
    const source = sourceRaw.trim();
    if (!source) {
      continue;
    }
    const knownTexts = (input.knownTextsByKey.get(key) ?? []).filter(
      (text) => text.trim().length > 0 && text.trim() !== source,
    );
    entries.push({ key, source, knownTexts });
  }
  return entries;
}

export async function pullFigmaSourcePageForUpload(input: {
  auth: ApiAuthContext;
  projectId: string;
  fileKey: string;
  pageId: string;
}): Promise<FigmaSourcePullPage> {
  const project = await getAccessibleFigmaProject(input.auth, input.projectId);
  if (!project) {
    throw new Error("figma_project_not_found");
  }
  const projectSourceLocale = project.sourceLocale?.trim();
  if (!projectSourceLocale) {
    throw new Error("figma_project_source_locale_missing");
  }

  const organizationId = input.auth.organization.localOrganizationId;
  const sourcePathDefault = buildFigmaPageSourcePath({
    fileKey: input.fileKey,
    pageId: input.pageId,
  });

  const collected = await findLatestFigmaCollectedPage({
    auth: input.auth,
    fileKey: input.fileKey,
    pageId: input.pageId,
    projectId: project.id,
  });

  if (!collected) {
    return {
      locale: projectSourceLocale,
      sourcePath: sourcePathDefault,
      needsReupload: true,
      entries: [],
    };
  }

  const sourcePath = collected.sourcePath;
  const sourceFileId = collected.sourceFileId;

  let sourceFile: Record<string, string> = {};
  try {
    const { content } = await getStoredFileContent({
      organizationId,
      projectId: project.id,
      fileId: sourceFileId,
    });
    const parsed = JSON.parse(content.toString("utf8")) as Record<string, unknown>;
    sourceFile = parseTranslationFile(parsed);
  } catch {
    return {
      locale: projectSourceLocale,
      sourcePath,
      needsReupload: true,
      entries: [],
    };
  }

  const knownTextsByKey = await loadFigmaKnownTextsBySourcePath({
    organizationId,
    projectId: project.id,
    sourcePaths: [sourcePath],
  });
  const entries = buildFigmaSourcePullEntries({ sourceFile, knownTextsByKey });

  return {
    locale: projectSourceLocale,
    sourcePath,
    needsReupload: entries.length === 0,
    entries,
  };
}

export async function pullFigmaPageLocaleContent(input: {
  auth: ApiAuthContext;
  projectId: string;
  fileKey: string;
  pageId: string;
  locale?: string;
}): Promise<
  | { kind: "source"; sourcePage: FigmaSourcePullPage }
  | { kind: "job"; translations: { jobId: null; status: "not_found" } | FigmaPageJob }
> {
  const project = await getAccessibleFigmaProject(input.auth, input.projectId);
  if (!project) {
    throw new Error("figma_project_not_found");
  }
  const projectSourceLocale = project.sourceLocale?.trim();
  if (!projectSourceLocale) {
    throw new Error("figma_project_source_locale_missing");
  }

  const requestedLocale = input.locale?.trim();
  if (requestedLocale && isProjectSourceLocale(projectSourceLocale, requestedLocale)) {
    return {
      kind: "source",
      sourcePage: await pullFigmaSourcePageForUpload(input),
    };
  }

  return {
    kind: "job",
    translations: await pullFigmaTranslationsForPage(input),
  };
}

function readJobTargetLocalesIncludes(inputPayload: unknown, locale: string): boolean {
  return readJobTargetLocales(inputPayload).some((target) =>
    figmaProjectLocalesMatch(target, locale),
  );
}

async function findLatestFigmaPageJobForLocale(input: {
  auth: ApiAuthContext;
  fileKey: string;
  pageId: string;
  projectId: string;
  locale: string;
}): Promise<FigmaJobSnapshot | null> {
  const jobs = await listFigmaFileJobs({
    auth: input.auth,
    projectId: input.projectId,
    fileKey: input.fileKey,
  });
  return (
    jobs.find(
      (job) =>
        figmaJobMatchesPage(job.inputPayload, {
          fileKey: input.fileKey,
          pageId: input.pageId,
        }) && readJobTargetLocalesIncludes(job.inputPayload, input.locale),
    ) ?? null
  );
}

export async function pullFigmaTranslationsForPage(input: {
  auth: ApiAuthContext;
  projectId: string;
  fileKey: string;
  pageId: string;
  locale?: string;
}): Promise<{ jobId: null; status: "not_found" } | FigmaPageJob> {
  const project = await getAccessibleFigmaProject(input.auth, input.projectId);
  if (!project) {
    throw new Error("figma_project_not_found");
  }

  const organizationId = input.auth.organization.localOrganizationId;
  const requestedLocale = input.locale?.trim();

  if (!requestedLocale) {
    const job = await findLatestFigmaPageJob({
      auth: input.auth,
      fileKey: input.fileKey,
      pageId: input.pageId,
      projectId: project.id,
    });
    if (!job) {
      return { jobId: null, status: "not_found" };
    }
    return toFigmaPageJob({ job, organizationId });
  }

  const job = await findLatestFigmaPageJobForLocale({
    auth: input.auth,
    fileKey: input.fileKey,
    pageId: input.pageId,
    projectId: project.id,
    locale: requestedLocale,
  });
  const collected = await findLatestFigmaCollectedPage({
    auth: input.auth,
    fileKey: input.fileKey,
    pageId: input.pageId,
    projectId: project.id,
  });
  const pageJob = job ? await toFigmaPageJob({ job, organizationId }) : null;
  const jobSourceFileId = job && getJobInputPayloadString(job.inputPayload, "sourceFileId");
  if (pageJob && (!collected || collected.sourceFileId === jobSourceFileId)) {
    if (pickTranslationsForLocale(pageJob.translationsByLocale, requestedLocale)) {
      return sliceFigmaPageJobForLocale(pageJob, requestedLocale);
    }
  }
  if (!collected) {
    return { jobId: null, status: "not_found" };
  }

  const sourceByKey = await loadFigmaSourceByKey({
    organizationId,
    projectId: project.id,
    sourceFileId: collected.sourceFileId,
  });
  if (!sourceByKey) {
    return { jobId: null, status: "not_found" };
  }

  const editor = await loadFigmaEditorTranslationsBySourcePath({
    organizationId,
    projectId: project.id,
    locale: requestedLocale,
    sourcePath: collected.sourcePath,
    deliverableOnly: true,
  });
  const holdsBack = requiresApproval(
    await loadProjectDeliveryRequirement({ organizationId, projectId: project.id }),
  );
  // The page was uploaded again after its last job, maybe under another name. What the job has for
  // a string still holds while the string's source text is the same.
  const earlier: Record<string, string> = {};
  if (pageJob) {
    const jobSourceByKey = await loadFigmaSourceByKey({
      organizationId,
      projectId: project.id,
      sourceFileId: jobSourceFileId,
    });
    const jobTranslations =
      pickTranslationsForLocale(pageJob.translationsByLocale, requestedLocale) ?? {};
    for (const [key, text] of Object.entries(jobTranslations)) {
      if (jobSourceByKey?.[key] !== undefined && jobSourceByKey[key] === sourceByKey[key]) {
        earlier[key] = text;
      }
    }
  }
  const pulled = mergeFigmaPullTranslations(editor, earlier, sourceByKey);
  const merged = holdsBack ? pulled : propagateFigmaTranslationsBySharedSource(sourceByKey, pulled);
  if (countNonEmptyTranslations(merged) === 0) {
    return { jobId: null, status: "not_found" };
  }

  return {
    jobId: job?.id ?? "",
    status: job ? publicFigmaJobStatus(job.status) : "waiting_for_review",
    projectId: project.id,
    sourcePath: collected.sourcePath,
    targetLocales: job ? readJobTargetLocales(job.inputPayload) : [requestedLocale],
    lastError: job?.lastError ?? null,
    translationsByLocale: { [requestedLocale]: merged },
  };
}

/** @deprecated Use pullFigmaTranslationsForPage */
export async function pullLatestFigmaTranslations(input: {
  auth: ApiAuthContext;
  projectId: string;
  fileKey: string;
  pageId: string;
}): Promise<{ jobId: null; status: "not_found" } | FigmaPageJob> {
  return pullFigmaTranslationsForPage(input);
}

export { figmaProjectLocalesMatch, isProjectSourceLocale } from "@/lib/figma/figma-locale-match";
/** @deprecated Use figmaProjectLocalesMatch — exact project tags only. */
export const figmaLocalesMatch = figmaProjectLocalesMatch;
