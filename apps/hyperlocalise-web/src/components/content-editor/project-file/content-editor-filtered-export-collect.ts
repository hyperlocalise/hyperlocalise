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
  ProjectFileCatTargetRow,
  ProjectFileCatTargetsInput,
  ProjectFileContentEditorSegment,
} from "@/api/routes/project/project.schema";
import type {
  ProjectFileContentEditorQueueFilter,
  ProjectFileContentEditorQueueSort,
} from "@/lib/projects/content-editor/queue-filter-schema";
import {
  CAT_TARGET_BATCH_MAX_SEGMENTS,
  maxProjectFileContentEditorPageLimit,
} from "@/api/routes/project/project.schema";
import type { ContentEditorFormatMessageIntl } from "@/packages/strings/showing-messages/message-format-i18n";
import { fetchProjectFileContentEditorQueuePage } from "@/components/content-editor/project-file/project-file-content-editor-api";
import { projectFileCatApiMessages } from "@/components/content-editor/project-file/project-file-content-editor-api.messages";
import { fetchProjectFileContentEditorSegmentTarget } from "@/components/content-editor/project-file/use-content-editor-segment-target";
import { canUseGoSvcCat } from "@/components/content-editor/shared/content-editor-native-project";
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import { goSvcErrorMessage, isCatDeferredToApp } from "@/lib/go-svc/go-svc-error";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import type { TranslationOrigin } from "@/lib/projects/translations/translation-origin-rule";
import {
  maxCatFilteredExportSegments,
  type ContentEditorFilteredExportRow,
} from "@/lib/projects/content-editor/content-editor-filtered-export";

const SEGMENT_TARGET_CONCURRENCY = 8;
/** Matches the editor's target batcher, so an export does not crowd out the editor's own reads. */
const TARGET_BATCH_CONCURRENCY = 2;

type ExportTarget = { text: string; origin?: TranslationOrigin };

export type ContentEditorFilteredExportCollectDeps = {
  loadQueuePage: typeof fetchProjectFileContentEditorQueuePage;
  loadSegmentTarget: typeof fetchProjectFileContentEditorSegmentTarget;
  /** Reads one rectangle of native targets. Returns null when go-svc defers the project to the app. */
  loadTargetBatch: (input: {
    goSvcClient: GoSvcClient;
    organizationSlug: string;
    projectId: string;
    body: ProjectFileCatTargetsInput;
    intl: ContentEditorFormatMessageIntl;
  }) => Promise<ProjectFileCatTargetRow[] | null>;
};

async function fetchNativeTargetBatch(
  input: Parameters<ContentEditorFilteredExportCollectDeps["loadTargetBatch"]>[0],
) {
  try {
    const { targets } = await input.goSvcClient.cat.targets(
      input.organizationSlug,
      input.projectId,
      input.body,
    );
    return targets;
  } catch (error) {
    if (isCatDeferredToApp(error)) {
      return null;
    }
    throw new Error(
      goSvcErrorMessage(
        error,
        input.intl.formatMessage(projectFileCatApiMessages.failedToLoadSegmentTranslation),
      ),
    );
  }
}

const defaultCollectDeps: ContentEditorFilteredExportCollectDeps = {
  loadQueuePage: fetchProjectFileContentEditorQueuePage,
  loadSegmentTarget: fetchProjectFileContentEditorSegmentTarget,
  loadTargetBatch: fetchNativeTargetBatch,
};

type LoadPageTargetsInput = {
  deps: ContentEditorFilteredExportCollectDeps;
  organizationSlug: string;
  projectId: string;
  defaultSourcePath: string;
  externalResourceId?: string | null;
  resourceType?: "file" | "key";
  targetLocale: string;
  segments: ProjectFileContentEditorSegment[];
  batchNativeTargets: boolean;
  intl: ContentEditorFormatMessageIntl;
  goSvcClient?: GoSvcClient;
};

function targetKey(sourcePath: string, externalStringId: string) {
  return JSON.stringify([sourcePath, externalStringId]);
}

function segmentSourcePath(input: LoadPageTargetsInput, segment: ProjectFileContentEditorSegment) {
  return segment.sourcePath ?? input.defaultSourcePath;
}

async function loadTargetsOneByOne(
  input: LoadPageTargetsInput,
  segments: ProjectFileContentEditorSegment[],
) {
  return mapWithConcurrency(segments, SEGMENT_TARGET_CONCURRENCY, async (segment) => {
    const sourcePath = segmentSourcePath(input, segment);
    const target = await input.deps.loadSegmentTarget({
      organizationSlug: input.organizationSlug,
      projectId: input.projectId,
      sourcePath,
      externalResourceId: segment.externalResourceId ?? input.externalResourceId,
      resourceType: segment.resourceType ?? input.resourceType,
      targetLocale: input.targetLocale,
      externalStringId: segment.externalStringId,
      intl: input.intl,
      goSvcClient: input.goSvcClient,
    });
    return [
      targetKey(sourcePath, segment.externalStringId),
      { text: target?.text ?? "", origin: target?.origin },
    ] as const;
  });
}

/**
 * Reads native targets in rectangles of up to 50 segments. Returns null when go-svc
 * defers the project to the app, so the caller falls back to one read per segment.
 */
async function loadTargetsInBatches(
  input: LoadPageTargetsInput & { goSvcClient: GoSvcClient },
  segments: ProjectFileContentEditorSegment[],
) {
  const identities = new Map<string, { sourcePath: string; externalStringId: string }>();
  for (const segment of segments) {
    const sourcePath = segmentSourcePath(input, segment);
    identities.set(targetKey(sourcePath, segment.externalStringId), {
      sourcePath,
      externalStringId: segment.externalStringId,
    });
  }
  const unique = [...identities.values()];
  const chunks: (typeof unique)[] = [];
  for (let index = 0; index < unique.length; index += CAT_TARGET_BATCH_MAX_SEGMENTS) {
    chunks.push(unique.slice(index, index + CAT_TARGET_BATCH_MAX_SEGMENTS));
  }

  const batches = await mapWithConcurrency(chunks, TARGET_BATCH_CONCURRENCY, (chunk) =>
    input.deps.loadTargetBatch({
      goSvcClient: input.goSvcClient,
      organizationSlug: input.organizationSlug,
      projectId: input.projectId,
      body: { segments: chunk, targetLocales: [input.targetLocale] },
      intl: input.intl,
    }),
  );
  if (batches.some((rows) => rows === null)) {
    return null;
  }

  const pairs: (readonly [string, ExportTarget])[] = [];
  for (const rows of batches) {
    for (const row of rows ?? []) {
      const target = row.targets[input.targetLocale];
      pairs.push([
        targetKey(row.sourcePath, row.externalStringId),
        { text: target?.text ?? "", origin: target?.origin },
      ]);
    }
  }
  return pairs;
}

async function loadPageTargets(input: LoadPageTargetsInput): Promise<Map<string, ExportTarget>> {
  const goSvcClient = input.goSvcClient;
  const batchable: ProjectFileContentEditorSegment[] = [];
  const oneByOne: ProjectFileContentEditorSegment[] = [];
  for (const segment of input.segments) {
    const canBatch =
      input.batchNativeTargets &&
      goSvcClient !== undefined &&
      canUseGoSvcCat({
        projectId: input.projectId,
        externalResourceId: segment.externalResourceId ?? input.externalResourceId,
      });
    (canBatch ? batchable : oneByOne).push(segment);
  }

  const batched =
    goSvcClient && batchable.length > 0
      ? await loadTargetsInBatches({ ...input, goSvcClient }, batchable)
      : [];
  if (batched === null) {
    return new Map(await loadTargetsOneByOne(input, input.segments));
  }

  const single = oneByOne.length > 0 ? await loadTargetsOneByOne(input, oneByOne) : [];
  return new Map([...batched, ...single]);
}

export async function collectCatFilteredExportRows(
  input: {
    organizationSlug: string;
    projectId: string;
    sourcePath: string;
    targetLocale: string;
    sourceLocale: string;
    search: string;
    queueFilter: ProjectFileContentEditorQueueFilter;
    queueSort?: ProjectFileContentEditorQueueSort;
    queueFilterQualifier?: string;
    queueAdvanced?: string;
    externalResourceId?: string | null;
    resourceType?: "file" | "key";
    sourcePaths?: string | null;
    /** Read targets through go-svc's batch endpoint. Set for native projects, as the editor does. */
    batchNativeTargets?: boolean;
    /**
     * Keep only this string, by key or id. The search finds every string whose key contains a
     * linked string's key; the list shows the linked one alone, and so does the export.
     */
    onlySegment?: string | null;
    /** The version branch the editor has open. Without it, the strings of the main one are read. */
    branch?: string | null;
    /** Leaves out the strings it returns false for. */
    includeSegment?: (segment: ProjectFileContentEditorSegment) => boolean;
    /** Called after each page, with the strings read so far and all there are to read. */
    onProgress?: (completed: number, total: number | undefined) => void;
    intl: ContentEditorFormatMessageIntl;
    goSvcClient?: GoSvcClient;
  },
  deps: ContentEditorFilteredExportCollectDeps = defaultCollectDeps,
): Promise<
  { kind: "ok"; rows: ContentEditorFilteredExportRow[]; truncated: boolean } | { kind: "empty" }
> {
  const rows: ContentEditorFilteredExportRow[] = [];
  let total: number | undefined;
  let offset = 0;
  let afterId: string | undefined;
  let phraseScanPage: number | undefined;
  let phraseScanSkip: number | undefined;
  let sortBucket: number | undefined;
  let sortBucketOffset: number | undefined;
  let truncated = false;
  const queueSort = input.queueSort ?? "file_order";
  const onlySegment = input.onlySegment?.trim();

  while (rows.length < maxCatFilteredExportSegments) {
    const remaining = maxCatFilteredExportSegments - rows.length;
    const limit = Math.min(maxProjectFileContentEditorPageLimit, remaining);
    const contentEditorQueue = await deps.loadQueuePage({
      organizationSlug: input.organizationSlug,
      projectId: input.projectId,
      sourcePath: input.sourcePath,
      externalResourceId: input.externalResourceId,
      resourceType: input.resourceType,
      sourcePaths: input.sourcePaths,
      targetLocale: input.targetLocale,
      search: input.search,
      queueFilter: input.queueFilter,
      queueSort,
      queueFilterQualifier: input.queueFilterQualifier,
      queueAdvanced: input.queueAdvanced,
      limit,
      offset,
      afterId,
      phraseScanPage,
      phraseScanSkip,
      sortBucket,
      sortBucketOffset,
      branch: input.branch,
      intl: input.intl,
      goSvcClient: input.goSvcClient,
    });

    if (contentEditorQueue.segments.length === 0) {
      const pagination = contentEditorQueue.pagination;
      if (!pagination?.hasMore) {
        break;
      }

      const nextOffset = pagination.offset + pagination.returnedCount;
      const progressed =
        nextOffset > offset ||
        pagination.nextPhraseScanPage !== phraseScanPage ||
        pagination.nextPhraseScanSkip !== phraseScanSkip ||
        pagination.nextSortBucket !== sortBucket ||
        pagination.nextSortBucketOffset !== sortBucketOffset;
      if (!progressed) {
        break;
      }

      offset = nextOffset;
      phraseScanPage = pagination.nextPhraseScanPage;
      phraseScanSkip = pagination.nextPhraseScanSkip;
      sortBucket = pagination.nextSortBucket;
      sortBucketOffset = pagination.nextSortBucketOffset;
      continue;
    }

    const pageSegments = contentEditorQueue.segments.filter(
      (segment) =>
        (!onlySegment || segment.key === onlySegment || segment.externalStringId === onlySegment) &&
        (input.includeSegment?.(segment) ?? true),
    );

    const targetById = await loadPageTargets({
      deps,
      organizationSlug: input.organizationSlug,
      projectId: input.projectId,
      defaultSourcePath: input.sourcePath,
      externalResourceId: input.externalResourceId,
      resourceType: input.resourceType,
      targetLocale: input.targetLocale,
      segments: pageSegments,
      batchNativeTargets: input.batchNativeTargets ?? false,
      intl: input.intl,
      goSvcClient: input.goSvcClient,
    });

    for (const segment of pageSegments) {
      const target = targetById.get(
        targetKey(segment.sourcePath ?? input.sourcePath, segment.externalStringId),
      );
      rows.push({
        key: segment.key,
        sourceText: segment.sourceText,
        targetText: target?.text ?? "",
        origin: target?.origin,
        sourceLocale: input.sourceLocale,
        targetLocale: input.targetLocale,
        sourcePath: segment.sourcePath ?? input.sourcePath,
        ...(segment.inlineTags ? { inlineTags: segment.inlineTags } : {}),
      });
    }

    const pagination = contentEditorQueue.pagination;
    if (pagination) {
      // Only the first page counts the whole list. The later ones count up to their own end.
      total ??= Math.min(pagination.totalCount, maxCatFilteredExportSegments);
      input.onProgress?.(pagination.offset + pagination.returnedCount, total);
    }
    if (!pagination?.hasMore) {
      break;
    }

    offset = pagination.offset + pagination.returnedCount;
    afterId = contentEditorQueue.segments.at(-1)?.externalStringId;
    phraseScanPage = pagination.nextPhraseScanPage;
    phraseScanSkip = pagination.nextPhraseScanSkip;
    sortBucket = pagination.nextSortBucket;
    sortBucketOffset = pagination.nextSortBucketOffset;

    if (rows.length >= maxCatFilteredExportSegments && pagination.hasMore) {
      truncated = true;
      break;
    }
  }

  if (rows.length === 0) {
    return { kind: "empty" };
  }

  return { kind: "ok", rows, truncated };
}
