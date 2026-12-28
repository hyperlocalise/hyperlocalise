"use client";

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
import { useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import type { ContentEditorFormatMessageIntl } from "@/packages/strings/showing-messages/message-format-i18n";
import type { ContentEditorProjectSource } from "@/components/content-editor/shared/content-editor-native-project";
import { canUseGoSvcCat } from "@/components/content-editor/shared/content-editor-native-project";
import { readApiError } from "@/lib/api-error";
import { apiClient } from "@/lib/api-client-instance";
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import { goSvcErrorMessage, isCatDeferredToApp } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import {
  parseProjectFileCatSegmentCommentsQueryKey,
  projectFileCatSegmentCommentsQueryKey,
} from "./content-editor-segment-comments-key";
import { useContentEditorLiveSync } from "./live-sync/content-editor-live-sync-context";
import type { ContentEditorLiveSync } from "./live-sync/content-editor-live-sync";
import { isContentEditorFileLive } from "./live-sync/content-editor-live-registry";
import { projectFileCatApiMessages } from "./project-file-content-editor-api.messages";

export async function fetchProjectFileContentEditorSegmentComments(input: {
  organizationSlug: string;
  projectId: string;
  sourcePath: string;
  externalResourceId?: string | null;
  resourceType?: "file" | "key";
  targetLocale: string;
  externalStringId: string;
  intl: ContentEditorFormatMessageIntl;
  goSvcClient?: GoSvcClient;
  projectSource?: ContentEditorProjectSource | null;
}) {
  if (
    input.goSvcClient &&
    canUseGoSvcCat({
      projectId: input.projectId,
      projectSource: input.projectSource,
      externalResourceId: input.externalResourceId,
    })
  ) {
    try {
      const { comments } = await input.goSvcClient.cat.segmentComments(
        input.organizationSlug,
        input.projectId,
        input.externalStringId,
        {
          sourcePath: input.sourcePath,
          targetLocale: input.targetLocale,
          ...(input.resourceType ? { resourceType: input.resourceType } : {}),
        },
      );
      return comments;
    } catch (error) {
      if (!isCatDeferredToApp(error)) {
        throw new Error(
          goSvcErrorMessage(
            error,
            input.intl.formatMessage(projectFileCatApiMessages.failedToLoadSegmentComments),
          ),
        );
      }
    }
  }

  const response = await apiClient.api.orgs[":organizationSlug"].projects[
    ":projectId"
  ].files.detail.cat.segments[":externalStringId"].comments.$get({
    param: {
      organizationSlug: input.organizationSlug,
      projectId: input.projectId,
      externalStringId: input.externalStringId,
    },
    query: {
      sourcePath: input.sourcePath,
      ...(input.externalResourceId ? { externalResourceId: input.externalResourceId } : {}),
      ...(input.resourceType ? { resourceType: input.resourceType } : {}),
      targetLocale: input.targetLocale,
    },
  });

  if (response.status !== 200) {
    throw new Error(
      await readApiError(
        response,
        input.intl.formatMessage(projectFileCatApiMessages.failedToLoadSegmentComments),
      ),
    );
  }

  const body = await response.json();
  return body.comments;
}

export type ContentEditorSegmentCommentsQueryOptionsInput = {
  organizationSlug: string;
  projectId: string;
  sourcePath: string;
  externalResourceId?: string | null;
  resourceType?: "file" | "key";
  targetLocale: string;
  externalStringId: string | null;
  enabled?: boolean;
};

function contentEditorSegmentCommentsQueryOptions(
  input: ContentEditorSegmentCommentsQueryOptionsInput & {
    intl: ContentEditorFormatMessageIntl;
    goSvcClient?: GoSvcClient;
    live?: ContentEditorLiveSync | null;
  },
) {
  const externalStringId = input.externalStringId ?? "";
  const isLive = () => input.live?.isLive(input.sourcePath, input.targetLocale) ?? false;

  return {
    queryKey: projectFileCatSegmentCommentsQueryKey({
      organizationSlug: input.organizationSlug,
      projectId: input.projectId,
      sourcePath: input.sourcePath,
      externalResourceId: input.externalResourceId,
      resourceType: input.resourceType,
      targetLocale: input.targetLocale,
      externalStringId,
    }),
    enabled:
      input.enabled !== false &&
      Boolean(input.externalStringId) &&
      Boolean(input.targetLocale) &&
      Boolean(input.sourcePath),
    // The feed writes a live file's comments into the cache as they change.
    staleTime: () => (isLive() ? Infinity : 30_000),
    initialData: () => input.live?.comments({ ...input, externalStringId }),
    // Comments kept from an earlier visit show at once and are read again.
    initialDataUpdatedAt: () => (isLive() ? Date.now() : 0),
    queryFn: () =>
      fetchProjectFileContentEditorSegmentComments({
        organizationSlug: input.organizationSlug,
        projectId: input.projectId,
        sourcePath: input.sourcePath,
        externalResourceId: input.externalResourceId,
        resourceType: input.resourceType,
        targetLocale: input.targetLocale,
        externalStringId,
        intl: input.intl,
        goSvcClient: input.goSvcClient,
      }),
  };
}

export type ContentEditorSegmentCommentsQueryOptions = ReturnType<
  typeof contentEditorSegmentCommentsQueryOptions
>;

/**
 * Builds segment comments query options outside React, for adapters that observe the query
 * cache directly. Same options as {@link useContentEditorSegmentComments}.
 */
export function useContentEditorSegmentCommentsQueryOptionsFactory() {
  const intl = useIntl();
  const { client: goSvcClient } = useGoSvcClient();
  const live = useContentEditorLiveSync();

  return useMemo(
    () => (input: ContentEditorSegmentCommentsQueryOptionsInput) =>
      contentEditorSegmentCommentsQueryOptions({ ...input, intl, goSvcClient, live }),
    [goSvcClient, intl, live],
  );
}

export function useContentEditorSegmentComments(
  input: ContentEditorSegmentCommentsQueryOptionsInput,
) {
  const intl = useIntl();
  const { client: goSvcClient } = useGoSvcClient();
  const live = useContentEditorLiveSync();

  return useQuery(contentEditorSegmentCommentsQueryOptions({ ...input, intl, goSvcClient, live }));
}

export function useInvalidateCatSegmentComments() {
  const queryClient = useQueryClient();

  return async (input: {
    organizationSlug: string;
    projectId: string;
    sourcePath: string;
    externalResourceId?: string | null;
    resourceType?: "file" | "key";
    targetLocale: string;
    externalStringId: string;
  }) => {
    if (isContentEditorFileLive(queryClient, input)) return;
    await queryClient.invalidateQueries({
      queryKey: projectFileCatSegmentCommentsQueryKey(input),
    });
  };
}

/** Reads the loaded comments of several strings again, except in files whose feed brings them. */
export function useInvalidateCommentsOfStrings() {
  const queryClient = useQueryClient();

  return async (input: {
    organizationSlug: string;
    projectId: string;
    targetLocale: string;
    externalStringIds: readonly string[];
  }) => {
    const stringIds = new Set(input.externalStringIds);
    await queryClient.invalidateQueries({
      predicate: ({ queryKey }) => {
        const key = parseProjectFileCatSegmentCommentsQueryKey(queryKey);
        return (
          key !== null &&
          key.organizationSlug === input.organizationSlug &&
          key.projectId === input.projectId &&
          key.targetLocale === input.targetLocale &&
          stringIds.has(key.externalStringId) &&
          !isContentEditorFileLive(queryClient, key)
        );
      },
    });
  };
}
