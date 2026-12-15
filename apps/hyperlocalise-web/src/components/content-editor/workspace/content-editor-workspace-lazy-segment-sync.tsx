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
import { useLayoutEffect, useEffect, useMemo, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNativeTargetLoader } from "../project-file/content-editor-native-target-context";
import {
  createSegmentTargetQuerySource,
  segmentTargetQueryIdentity,
} from "../project-file/use-content-editor-segment-target";
import { observer } from "mobx-react-lite";

import type { ProjectFileContentEditorQueueFile } from "@/api/routes/project/project.schema";

import { resolveCatFileIdentity } from "@/components/content-editor/project-file/project-file-content-editor-mapper";
import type { ContentEditorSegmentFileIdentityLookupRef } from "@/components/content-editor/project-file/use-content-editor-mutations";
import { useContentEditorSegmentComments } from "@/components/content-editor/project-file/use-content-editor-segment-comments";
import {
  useContentEditorSegmentTarget,
  useContentEditorSegmentTargets,
} from "@/components/content-editor/project-file/use-content-editor-segment-target";

import { useContentEditorWorkspace } from "./content-editor-workspace-context";
import { isSegmentTargetQuerySettledWithoutData } from "./content-editor-workspace-segment-target-query-status";
import type { ContentEditorViewId } from "./views/content-editor-view-registry";

type QueueFileSegment = ProjectFileContentEditorQueueFile["segments"][number];

const queueSegmentIndexes = new WeakMap<object, Map<string, QueueFileSegment>>();

/** The loaded rows by id, built once per loaded list instead of a scan per lookup. */
function queueSegmentsById(
  contentEditorFile: ProjectFileContentEditorQueueFile | null | undefined,
): ReadonlyMap<string, QueueFileSegment> | undefined {
  const segments = contentEditorFile?.segments;
  if (!segments) return undefined;
  let index = queueSegmentIndexes.get(segments);
  if (!index) {
    index = new Map(segments.map((segment) => [segment.externalStringId, segment]));
    queueSegmentIndexes.set(segments, index);
  }
  return index;
}

/** Views that don't read the selected string's own target and comments. */
const MULTILINGUAL_ONLY_VIEWS: ReadonlySet<ContentEditorViewId> = new Set([
  "multilingual",
  "files",
]);

function useCatSegmentLazySync(input: {
  organizationSlug: string;
  projectId: string;
  sourcePath: string;
  targetLocale: string;
  externalResourceId?: string | null;
  resourceType?: "file" | "key";
  contentEditorFile: ProjectFileContentEditorQueueFile | null | undefined;
  enabled: boolean;
  segmentId: string | null;
  syncComments: boolean;
  syncTargetLoading: boolean;
  syncCommentsLoading?: boolean;
}) {
  const store = useContentEditorWorkspace();
  const segmentId = input.segmentId
    ? (store.findSegmentIdByKeyOrId(input.segmentId) ?? input.segmentId)
    : null;
  const hasContentEditorFile = Boolean(input.contentEditorFile);

  const queueSegment = segmentId
    ? queueSegmentsById(input.contentEditorFile)?.get(segmentId)
    : null;

  const { externalResourceId: resolvedExternalResourceId, resourceType: resolvedResourceType } =
    resolveCatFileIdentity({
      externalResourceId: queueSegment?.externalResourceId ?? input.externalResourceId,
      resourceType: queueSegment?.resourceType ?? input.resourceType,
      contentEditorFile: input.contentEditorFile,
    });

  const resolvedSourcePath = queueSegment?.sourcePath?.trim() || input.sourcePath;

  const segmentTargetQuery = useContentEditorSegmentTarget({
    organizationSlug: input.organizationSlug,
    projectId: input.projectId,
    sourcePath: resolvedSourcePath,
    externalResourceId: resolvedExternalResourceId,
    resourceType: resolvedResourceType,
    targetLocale: input.targetLocale,
    externalStringId: segmentId,
    enabled: input.enabled && Boolean(input.contentEditorFile && segmentId),
  });

  const segmentCommentsQuery = useContentEditorSegmentComments({
    organizationSlug: input.organizationSlug,
    projectId: input.projectId,
    sourcePath: resolvedSourcePath,
    externalResourceId: resolvedExternalResourceId,
    resourceType: resolvedResourceType,
    targetLocale: input.targetLocale,
    externalStringId: segmentId,
    enabled: input.enabled && input.syncComments && Boolean(input.contentEditorFile && segmentId),
  });

  useEffect(() => {
    if (!segmentId || segmentTargetQuery.data === undefined) {
      return;
    }

    store.applySegmentTarget(segmentId, segmentTargetQuery.data);
  }, [segmentId, segmentTargetQuery.data, store]);

  useEffect(() => {
    if (!segmentId || !segmentCommentsQuery.data || !input.syncComments) {
      return;
    }

    store.applySegmentComments(segmentId, segmentCommentsQuery.data);
  }, [input.syncComments, segmentCommentsQuery.data, segmentId, store]);

  useEffect(() => {
    if (!input.syncCommentsLoading || !segmentId) {
      return;
    }

    store.setCommentsLoading(
      segmentCommentsQuery.isFetching && !segmentCommentsQuery.data,
      segmentId,
    );
  }, [
    input.syncCommentsLoading,
    segmentCommentsQuery.data,
    segmentCommentsQuery.isFetching,
    segmentId,
    store,
  ]);

  useEffect(() => {
    if (!input.syncTargetLoading || !segmentId) {
      return;
    }

    const queryEnabled = input.enabled && hasContentEditorFile;
    const isLoading =
      queryEnabled &&
      segmentTargetQuery.isFetching &&
      segmentTargetQuery.data === undefined &&
      !(segmentId && store.drafts.get(segmentId)?.targetText.trim());

    store.setSegmentTargetLoading(isLoading, segmentId);
    if (isLoading) {
      store.clearSegmentTargetLoadFailed(segmentId);
    } else if (queryEnabled && isSegmentTargetQuerySettledWithoutData(segmentTargetQuery)) {
      store.markSegmentTargetLoadFailed(segmentId);
    }
  }, [
    hasContentEditorFile,
    input.enabled,
    input.syncTargetLoading,
    segmentId,
    segmentTargetQuery.data,
    segmentTargetQuery.fetchStatus,
    segmentTargetQuery.isError,
    segmentTargetQuery.isFetching,
    store,
  ]);

  return {
    segmentId,
    isTargetLoading:
      Boolean(segmentId) &&
      segmentTargetQuery.isFetching &&
      segmentTargetQuery.data === undefined &&
      !(segmentId && store.drafts.get(segmentId)?.targetText.trim()),
    isCommentsFetching: segmentCommentsQuery.isFetching,
    comments: segmentId ? store.segmentComments.get(segmentId) : undefined,
  };
}

function useCatLoadedQueueTargetsSync(input: {
  organizationSlug: string;
  projectId: string;
  sourcePath: string;
  targetLocale: string;
  externalResourceId?: string | null;
  resourceType?: "file" | "key";
  contentEditorFile: ProjectFileContentEditorQueueFile | null | undefined;
  enabled: boolean;
  segmentIds: string[];
}) {
  const store = useContentEditorWorkspace();
  const segmentIds = useMemo(
    () =>
      Array.from(
        new Set(
          input.segmentIds
            .map((segmentId) => store.findSegmentIdByKeyOrId(segmentId) ?? segmentId)
            .filter((segmentId) => segmentId.trim().length > 0),
        ),
      ),
    [input.segmentIds, store],
  );

  const { externalResourceId: resolvedExternalResourceId, resourceType: resolvedResourceType } =
    resolveCatFileIdentity({
      externalResourceId: input.externalResourceId,
      resourceType: input.resourceType,
      contentEditorFile: input.contentEditorFile,
    });

  const targetsEnabled = input.enabled && Boolean(input.contentEditorFile) && segmentIds.length > 0;

  const loadedSegments = queueSegmentsById(input.contentEditorFile);
  const targetSegments = useMemo(
    () =>
      segmentIds.map((externalStringId) => {
        const queueSegment = loadedSegments?.get(externalStringId);
        return {
          externalStringId,
          sourcePath: queueSegment?.sourcePath?.trim() || input.sourcePath,
          externalResourceId: queueSegment?.externalResourceId ?? resolvedExternalResourceId,
          resourceType: queueSegment?.resourceType ?? resolvedResourceType,
        };
      }),
    [
      loadedSegments,
      input.sourcePath,
      resolvedExternalResourceId,
      resolvedResourceType,
      segmentIds,
    ],
  );

  const targetQueries = useContentEditorSegmentTargets({
    organizationSlug: input.organizationSlug,
    projectId: input.projectId,
    sourcePath: input.sourcePath,
    externalResourceId: resolvedExternalResourceId,
    resourceType: resolvedResourceType,
    targetLocale: input.targetLocale,
    segments: targetSegments,
    enabled: targetsEnabled,
  });

  // useQueries() returns a new array every render. Depend on result fingerprints
  // instead so applying targets / loading ids does not form a MobX update loop.
  const targetQueriesRef = useRef(targetQueries);
  targetQueriesRef.current = targetQueries;
  const targetDataSyncKey = targetQueries
    .map((query) => `${query.dataUpdatedAt}:${query.status}`)
    .join("|");
  const targetLoadingSyncKey = targetQueries
    .map(
      (query) =>
        `${query.isFetching}:${query.data === undefined}:${query.status}:${query.fetchStatus}`,
    )
    .join("|");

  useEffect(() => {
    targetQueriesRef.current.forEach((query, index) => {
      const segmentId = segmentIds[index];
      if (!segmentId || query.data === undefined) {
        return;
      }

      store.applySegmentTarget(segmentId, query.data);
    });
  }, [segmentIds, store, targetDataSyncKey]);

  useEffect(() => {
    if (!targetsEnabled) {
      store.setQueueTargetLoadingSegmentIds([]);
      return;
    }

    // Track fetch-in-flight only. Draft text is filtered in `loadingSegmentIds`
    // so typing during a fetch clears the skeleton without needing this effect
    // to re-run on draft changes.
    const loadingIds: string[] = [];
    const failedIds: string[] = [];
    segmentIds.forEach((segmentId, index) => {
      const query = targetQueriesRef.current[index];
      if (!query) {
        return;
      }

      if (query.isFetching && query.data === undefined) {
        loadingIds.push(segmentId);
        return;
      }

      if (isSegmentTargetQuerySettledWithoutData(query)) {
        failedIds.push(segmentId);
      }
    });

    store.setQueueTargetLoadingSegmentIds(loadingIds);
    for (const segmentId of failedIds) {
      store.markSegmentTargetLoadFailed(segmentId);
    }
  }, [segmentIds, store, targetLoadingSyncKey, targetsEnabled]);
}

export const ContentEditorWorkspaceLazySegmentSync = observer(
  function ContentEditorWorkspaceLazySegmentSync({
    organizationSlug,
    projectId,
    sourcePath,
    targetLocale,
    externalResourceId = null,
    resourceType,
    contentEditorFile,
    retainedSegmentIdentityRef,
    enabled,
  }: {
    organizationSlug: string;
    projectId: string;
    sourcePath: string;
    targetLocale: string;
    externalResourceId?: string | null;
    resourceType?: "file" | "key";
    contentEditorFile: ProjectFileContentEditorQueueFile | null | undefined;
    retainedSegmentIdentityRef?: ContentEditorSegmentFileIdentityLookupRef;
    enabled: boolean;
  }) {
    const store = useContentEditorWorkspace();
    const nativeLoader = useNativeTargetLoader();
    const queryClient = useQueryClient();
    useLayoutEffect(() => {
      if (!nativeLoader) return;
      // The store keeps meta for the selected segment after its queue page is evicted.
      // Mutations read it from here so they still resolve the segment's real source file.
      if (retainedSegmentIdentityRef) {
        retainedSegmentIdentityRef.current = (externalStringId) =>
          store.segmentMeta.get(externalStringId);
      }
      const detach = store.attachServerTargetSource(
        createSegmentTargetQuerySource(queryClient, {
          organizationSlug,
          projectId,
          targetLocale,
          // File-level ids are null for All Files. Each row's query key uses its own.
          identityFor: (externalStringId) =>
            segmentTargetQueryIdentity(store.segmentMeta.get(externalStringId), {
              sourcePath,
              externalResourceId,
              resourceType,
            }),
        }),
      );
      return () => {
        detach();
        if (retainedSegmentIdentityRef) {
          retainedSegmentIdentityRef.current = null;
        }
      };
    }, [
      nativeLoader,
      queryClient,
      store,
      organizationSlug,
      projectId,
      sourcePath,
      targetLocale,
      externalResourceId,
      resourceType,
      retainedSegmentIdentityRef,
    ]);
    const selectedSegmentId = store.selectedSegmentId;
    const isSideBySideView = store.showsGrid;
    // The all-languages grid loads its own translations: skip the per-string sync while
    // nothing else on screen reads the selected string.
    const multilingualOnly =
      store.showsMultilingual &&
      store.layout.visibleViews.every((view) => MULTILINGUAL_ONLY_VIEWS.has(view));
    const loadSideBySideSegmentIds = store.ui.loadSideBySideSegmentIds;

    const adjacentSegmentIds = useMemo(() => {
      const segments = contentEditorFile?.segments ?? [];
      const index = segments.findIndex((segment) => segment.externalStringId === selectedSegmentId);
      return index < 0
        ? []
        : segments
            .slice(Math.max(0, index - 1), index + 3)
            .map((segment) => segment.externalStringId);
    }, [contentEditorFile, selectedSegmentId]);

    useCatLoadedQueueTargetsSync({
      organizationSlug,
      projectId,
      sourcePath,
      targetLocale,
      externalResourceId,
      resourceType,
      contentEditorFile,
      enabled: enabled && !multilingualOnly,
      segmentIds: isSideBySideView ? loadSideBySideSegmentIds : adjacentSegmentIds,
    });

    useCatSegmentLazySync({
      organizationSlug,
      projectId,
      sourcePath,
      targetLocale,
      externalResourceId,
      resourceType,
      contentEditorFile,
      enabled: enabled && !multilingualOnly,
      segmentId: selectedSegmentId || null,
      syncComments: true,
      syncTargetLoading: true,
      syncCommentsLoading: true,
    });

    return null;
  },
);
