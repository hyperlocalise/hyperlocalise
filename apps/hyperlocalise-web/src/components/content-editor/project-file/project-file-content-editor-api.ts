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
import type { ProjectFileContentEditorQueueResponse } from "@/api/routes/project/project.schema";
import type {
  ProjectFileContentEditorQueueFilter,
  ProjectFileContentEditorQueueSort,
} from "@/lib/projects/content-editor/queue-filter-schema";
import { defaultProjectFileContentEditorPageLimit } from "@/api/routes/project/project.schema";
import type { ContentEditorFormatMessageIntl } from "@/packages/strings/showing-messages/message-format-i18n";
import { readApiError } from "@/lib/api-error";
import { apiClient } from "@/lib/api-client-instance";
import {
  canUseGoSvcCat,
  type ContentEditorProjectSource,
} from "@/components/content-editor/shared/content-editor-native-project";
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import { goSvcErrorMessage, isCatDeferredToApp } from "@/lib/go-svc/go-svc-error";
import { advancedQueueTimeZoneParam } from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";
import { clampContentEditorSearch } from "@/lib/projects/content-editor/content-editor-workspace-query-params";

import { projectFileCatApiMessages } from "./project-file-content-editor-api.messages";

export type ProjectFileContentEditorQueuePage =
  ProjectFileContentEditorQueueResponse["contentEditorQueue"];

export function projectFileCatQueryKey(input: {
  organizationSlug: string;
  projectId: string;
  sourcePath: string;
  externalResourceId?: string | null;
  resourceType?: "file" | "key";
  targetLocale: string;
  search: string;
  queueFilter: ProjectFileContentEditorQueueFilter;
  queueSort: ProjectFileContentEditorQueueSort;
  queueFilterQualifier?: string;
  queueAdvanced?: string;
  limit: number;
  offset: number;
  sourcePaths?: string | null;
  grouped?: boolean;
  branch?: string | null;
}) {
  return [
    "project-file-content-editor-queue",
    input.organizationSlug,
    input.projectId,
    input.sourcePath,
    input.externalResourceId ?? null,
    input.resourceType ?? null,
    input.targetLocale,
    input.search,
    input.queueFilter,
    input.queueSort,
    input.queueFilterQualifier ?? null,
    input.queueAdvanced ?? null,
    input.limit,
    input.offset,
    input.sourcePaths ?? null,
    input.grouped ?? false,
    input.branch ?? null,
  ] as const;
}

export function projectFileCatBaseQueryKey(input: {
  organizationSlug: string;
  projectId: string;
  sourcePath: string;
  externalResourceId?: string | null;
  resourceType?: "file" | "key";
  targetLocale: string;
  search: string;
  queueFilter: ProjectFileContentEditorQueueFilter;
  queueSort: ProjectFileContentEditorQueueSort;
  queueFilterQualifier?: string;
  queueAdvanced?: string;
  limit: number;
  sourcePaths?: string | null;
  grouped?: boolean;
  branch?: string | null;
}) {
  return [
    "project-file-content-editor-queue",
    input.organizationSlug,
    input.projectId,
    input.sourcePath,
    input.externalResourceId ?? null,
    input.resourceType ?? null,
    input.targetLocale,
    input.search,
    input.queueFilter,
    input.queueSort,
    input.queueFilterQualifier ?? null,
    input.queueAdvanced ?? null,
    input.limit,
    input.sourcePaths ?? null,
    input.grouped ?? false,
    input.branch ?? null,
  ] as const;
}

const CAT_QUEUE_BASE_QUERY_KEY_LENGTH = 16;

function contentEditorQueuePlaceholderIdentity(key: readonly unknown[]) {
  if (
    key.length !== CAT_QUEUE_BASE_QUERY_KEY_LENGTH ||
    key[0] !== "project-file-content-editor-queue"
  ) {
    return null;
  }

  return [
    key[0],
    key[1],
    key[2],
    key[3],
    key[4],
    key[5],
    key[6],
    key[13],
    key[14],
    key[15],
  ] as const;
}

/**
 * Placeholder reuse keeps the CAT chrome mounted when search / filter / sort /
 * page size change. Callers must not treat placeholder or not-yet-ingested
 * segments as bulk-action targets (see ContentEditorQueueToolbar `isQueueLoading`).
 */
export function canReuseCatQueuePlaceholderData(
  previousKey: readonly unknown[],
  nextKey: readonly unknown[],
) {
  const previousIdentity = contentEditorQueuePlaceholderIdentity(previousKey);
  const nextIdentity = contentEditorQueuePlaceholderIdentity(nextKey);
  if (!previousIdentity || !nextIdentity) {
    return false;
  }

  return previousIdentity.every((value, index) => Object.is(value, nextIdentity[index]));
}

export type ProjectFileContentEditorQueuePageParam = {
  offset: number;
  /** The last string of the page before. go-svc starts after it where it can, and at `offset` elsewhere. */
  afterId?: string;
  phraseScanPage?: number;
  phraseScanSkip?: number;
  sortBucket?: number;
  sortBucketOffset?: number;
};

export async function fetchProjectFileContentEditorQueuePage(input: {
  organizationSlug: string;
  projectId: string;
  sourcePath: string;
  externalResourceId?: string | null;
  resourceType?: "file" | "key";
  targetLocale: string;
  search: string;
  queueFilter: ProjectFileContentEditorQueueFilter;
  queueSort: ProjectFileContentEditorQueueSort;
  queueFilterQualifier?: string;
  queueAdvanced?: string;
  limit: number;
  offset: number;
  afterId?: string;
  phraseScanPage?: number;
  phraseScanSkip?: number;
  sortBucket?: number;
  sortBucketOffset?: number;
  sourcePaths?: string | null;
  branch?: string | null;
  intl: ContentEditorFormatMessageIntl;
  signal?: AbortSignal;
  goSvcClient?: GoSvcClient;
  projectSource?: ContentEditorProjectSource | null;
}) {
  // A search longer than the server accepts would fail the read; send the part it takes.
  const search = clampContentEditorSearch(input.search);
  if (
    input.goSvcClient &&
    canUseGoSvcCat({
      projectId: input.projectId,
      projectSource: input.projectSource,
      externalResourceId: input.externalResourceId,
    })
  ) {
    try {
      const { contentEditorQueue } = await input.goSvcClient.cat.queue(
        input.organizationSlug,
        input.projectId,
        {
          sourcePath: input.sourcePath,
          targetLocale: input.targetLocale,
          ...(input.sourcePaths ? { sourcePaths: input.sourcePaths } : {}),
          ...(search ? { search } : {}),
          ...(input.queueFilter !== "all" ? { queueFilter: input.queueFilter } : {}),
          ...(input.queueSort !== "file_order" ? { queueSort: input.queueSort } : {}),
          ...(input.queueFilterQualifier
            ? { queueFilterQualifier: input.queueFilterQualifier }
            : {}),
          ...(input.queueAdvanced ? { queueAdvanced: input.queueAdvanced } : {}),
          ...advancedQueueTimeZoneParam(input.queueAdvanced),
          ...(input.branch ? { branch: input.branch } : {}),
          offset: input.offset,
          ...(input.afterId ? { afterId: input.afterId } : {}),
          limit: input.limit,
        },
        { signal: input.signal },
      );
      return contentEditorQueue;
    } catch (error) {
      if (!isCatDeferredToApp(error)) {
        throw new Error(
          goSvcErrorMessage(
            error,
            input.intl.formatMessage(projectFileCatApiMessages.failedToLoadQueue),
          ),
        );
      }
    }
  }

  const response = await apiClient.api.orgs[":organizationSlug"].projects[
    ":projectId"
  ].files.detail.cat.queue.$get(
    {
      param: { organizationSlug: input.organizationSlug, projectId: input.projectId },
      query: {
        sourcePath: input.sourcePath,
        ...(input.externalResourceId ? { externalResourceId: input.externalResourceId } : {}),
        ...(input.resourceType ? { resourceType: input.resourceType } : {}),
        ...(input.sourcePaths ? { sourcePaths: input.sourcePaths } : {}),
        targetLocale: input.targetLocale,
        offset: input.offset,
        limit: input.limit,
        ...(search ? { search } : {}),
        ...(input.queueFilter !== "all" ? { queueFilter: input.queueFilter } : {}),
        ...(input.queueSort !== "file_order" ? { queueSort: input.queueSort } : {}),
        ...(input.queueFilterQualifier ? { queueFilterQualifier: input.queueFilterQualifier } : {}),
        ...(input.queueAdvanced ? { queueAdvanced: input.queueAdvanced } : {}),
        ...(input.phraseScanPage != null ? { phraseScanPage: input.phraseScanPage } : {}),
        ...(input.phraseScanSkip != null ? { phraseScanSkip: input.phraseScanSkip } : {}),
        ...(input.sortBucket != null ? { sortBucket: input.sortBucket } : {}),
        ...(input.sortBucketOffset != null ? { sortBucketOffset: input.sortBucketOffset } : {}),
        ...(input.branch ? { branch: input.branch } : {}),
      },
    },
    { init: { signal: input.signal } },
  );

  if (response.status !== 200) {
    throw new Error(
      await readApiError(
        response,
        input.intl.formatMessage(projectFileCatApiMessages.failedToLoadQueue),
      ),
    );
  }

  const body = await response.json();
  return body.contentEditorQueue;
}

export async function fetchProjectFileContentEditorLabels(input: {
  organizationSlug: string;
  projectId: string;
  intl: ContentEditorFormatMessageIntl;
  signal?: AbortSignal;
}) {
  const response = await apiClient.api.orgs[":organizationSlug"].projects[
    ":projectId"
  ].files.detail.cat.labels.$get(
    {
      param: { organizationSlug: input.organizationSlug, projectId: input.projectId },
    },
    { init: { signal: input.signal } },
  );

  if (response.status !== 200) {
    throw new Error(
      await readApiError(
        response,
        input.intl.formatMessage(projectFileCatApiMessages.failedToLoadQueue),
      ),
    );
  }

  const body = await response.json();
  return body.labels;
}

/** @deprecated Use fetchProjectFileContentEditorQueuePage — queue panel loads via GET /cat/queue */
export const fetchProjectFileContentEditorPage = fetchProjectFileContentEditorQueuePage;

export const defaultCatPageLimit = defaultProjectFileContentEditorPageLimit;
