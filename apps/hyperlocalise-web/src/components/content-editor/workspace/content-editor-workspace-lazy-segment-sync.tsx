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
import { useLayoutEffect, useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { reaction } from "mobx";

import type { ProjectFileContentEditorQueueFile } from "@/api/routes/project/project.schema";

import {
  multilingualCellId,
  parseMultilingualCellId,
} from "@/packages/content-editor/keeping-drafts/drafts-store";
import { useNativeTargetLoader } from "@/components/content-editor/project-file/content-editor-native-target-context";
import { useContentEditorRefusedSaves } from "@/packages/content-editor/working-together/refused-saves";
import { resolveCatFileIdentity } from "@/components/content-editor/project-file/project-file-content-editor-mapper";
import { useContentEditorLiveSync } from "@/components/content-editor/project-file/live-sync/content-editor-live-sync-context";
import type { ContentEditorCell } from "@/packages/content-editor/working-together/conflicts-store";
import type { ContentEditorSegmentFileIdentityLookupRef } from "@/components/content-editor/project-file/use-content-editor-mutations";
import {
  createSegmentCommentsQuerySource,
  useContentEditorSegmentCommentsQueryOptionsFactory,
} from "@/components/content-editor/project-file/use-content-editor-segment-comments";
import {
  createSegmentTargetQuerySource,
  useContentEditorSegmentTargetQueryOptionsFactory,
} from "@/components/content-editor/project-file/use-content-editor-segment-target";
import { segmentTargetQueryIdentity } from "@/components/content-editor/project-file/content-editor-segment-target-key";

import type { ContentEditorSegmentQueryPorts } from "./controllers/content-editor-segment-query-controller";
import { selectSegmentFormatChecks } from "./views/content-editor-workspace-view-model";
import { useContentEditorWorkspace } from "./content-editor-workspace-context";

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

/** The selected row, the one before it and the two after it in the loaded page. */
export function adjacentQueueSegmentIds(
  contentEditorFile: ProjectFileContentEditorQueueFile | null | undefined,
  selectedSegmentId: string,
): string[] {
  const segments = contentEditorFile?.segments ?? [];
  const index = segments.findIndex((segment) => segment.externalStringId === selectedSegmentId);
  return index < 0
    ? []
    : segments.slice(Math.max(0, index - 1), index + 3).map((segment) => segment.externalStringId);
}

/**
 * Hands the workspace what it needs to observe the selected string's target and comments,
 * and its neighbours' targets. The workspace applies query results itself
 * ({@link ContentEditorSegmentQueryController}); this component only supplies ports.
 */
export function ContentEditorWorkspaceLazySegmentSync({
  organizationSlug,
  projectId,
  sourcePath,
  targetLocale,
  externalResourceId = null,
  resourceType,
  contentEditorFile,
  retainedSegmentIdentityRef,
  enabled,
  fileScopeKey,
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
  /** The file and locale these props describe; see `ContentEditorSegmentQueryPorts`. */
  fileScopeKey?: string;
}) {
  const store = useContentEditorWorkspace();
  const nativeLoader = useNativeTargetLoader();
  const queryClient = useQueryClient();
  const targetQueryOptions = useContentEditorSegmentTargetQueryOptionsFactory();
  const commentsQueryOptions = useContentEditorSegmentCommentsQueryOptionsFactory();

  useLayoutEffect(() => {
    if (!nativeLoader) return;
    // The store keeps meta for the selected segment after its queue page is evicted.
    // Mutations read it from here so they still resolve the segment's real source file.
    if (retainedSegmentIdentityRef) {
      retainedSegmentIdentityRef.current = (externalStringId) =>
        store.queue.segmentMeta.get(externalStringId);
    }
    const detach = store.attachServerTargetSource(
      createSegmentTargetQuerySource(queryClient, {
        organizationSlug,
        projectId,
        targetLocale,
        // File-level ids are null for All Files. Each row's query key uses its own.
        identityFor: (externalStringId) =>
          segmentTargetQueryIdentity(store.queue.segmentMeta.get(externalStringId), {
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

  const { externalResourceId: fileResourceId, resourceType: fileResourceType } =
    resolveCatFileIdentity({ externalResourceId, resourceType, contentEditorFile });
  // Each row's query key uses the row's own file in All Files, else the file's.
  const identityFor = useMemo(
    () => (segmentId: string) =>
      segmentTargetQueryIdentity(
        // The store keeps the selected row after its queue page is evicted.
        queueSegmentsById(contentEditorFile)?.get(segmentId) ??
          store.queue.segmentMeta.get(segmentId),
        { sourcePath, externalResourceId: fileResourceId, resourceType: fileResourceType },
      ),
    [contentEditorFile, fileResourceId, fileResourceType, sourcePath, store],
  );
  // Attached again for another file: the store then reads every row's comments under its new key.
  useLayoutEffect(
    () =>
      store.attachServerCommentsSource(
        createSegmentCommentsQuerySource(queryClient, {
          organizationSlug,
          projectId,
          targetLocale,
          identityFor: (segmentId) =>
            segmentTargetQueryIdentity(store.queue.segmentMeta.get(segmentId), {
              sourcePath,
              externalResourceId: fileResourceId,
              resourceType: fileResourceType,
            }),
        }),
      ),
    [
      fileResourceId,
      fileResourceType,
      organizationSlug,
      projectId,
      queryClient,
      sourcePath,
      store,
      targetLocale,
    ],
  );

  const ports = useMemo<ContentEditorSegmentQueryPorts>(() => {
    const scope = { organizationSlug, projectId, targetLocale };

    return {
      queryClient,
      fileScopeKey,
      enabled: enabled && Boolean(contentEditorFile),
      adjacentSegmentIds: (selectedSegmentId) =>
        adjacentQueueSegmentIds(contentEditorFile, selectedSegmentId),
      targetQuery: (segmentId, options) =>
        targetQueryOptions({
          ...scope,
          ...identityFor(segmentId),
          externalStringId: segmentId,
          enabled: options.enabled,
          priority: options.priority,
        }),
      commentsQuery: (segmentId, options) =>
        commentsQueryOptions({
          ...scope,
          ...identityFor(segmentId),
          externalStringId: segmentId || null,
          enabled: options.enabled,
        }),
    };
  }, [
    commentsQueryOptions,
    contentEditorFile,
    enabled,
    fileScopeKey,
    identityFor,
    organizationSlug,
    projectId,
    queryClient,
    targetLocale,
    targetQueryOptions,
  ]);

  const liveSync = useContentEditorLiveSync();
  const refusedSaves = useContentEditorRefusedSaves();
  useLayoutEffect(() => {
    const { segments, multilingualDrafts } = store;
    // The key of the All languages view's cells.
    const multilingualKey = (cell: ContentEditorCell) =>
      JSON.stringify([projectId, cell.sourcePath, cell.segmentId, cell.targetLocale]);
    const dirtyMultilingualCell = (cell: ContentEditorCell) => {
      const draft = multilingualDrafts.cells.get(multilingualKey(cell));
      return draft?.dirty ? draft : undefined;
    };
    const conflicts = liveSync ? liveSync.edits.conflicts : refusedSaves?.conflicts;
    const detachDrafts = (liveSync ?? refusedSaves)?.attachDrafts({
      isDirty: (segmentId, locale) =>
        multilingualDrafts.dirtyCellIds.has(multilingualCellId(segmentId, locale)) ||
        (locale === targetLocale &&
          (Boolean(segments.drafts.get(segmentId)?.isDirty) ||
            segments.pendingWrites.has(segmentId))),
      subscribe: (listener) =>
        reaction(
          () =>
            [
              ...segments.dirtySegmentIds,
              ...segments.pendingWrites.keys(),
              ...multilingualDrafts.dirtyCellIds,
            ].join("\0"),
          () => listener(),
        ),
      restore: ({ text, savedText, ...cell }) =>
        cell.targetLocale !== targetLocale || store.visibleViews.has("multilingual")
          ? multilingualDrafts.restore(multilingualKey(cell), savedText, text)
          : store.restoreRefusedText(cell.segmentId, text),
      unsavedText: (cell) => {
        const multilingual = dirtyMultilingualCell(cell);
        if (multilingual) return multilingual.text;
        const draft =
          cell.targetLocale === targetLocale ? segments.drafts.get(cell.segmentId) : undefined;
        return draft?.isDirty ? draft.targetText : undefined;
      },
      typedOverText: (cell) => {
        const multilingual = dirtyMultilingualCell(cell);
        if (multilingual) return multilingual.savedText;
        const draft =
          cell.targetLocale === targetLocale ? segments.drafts.get(cell.segmentId) : undefined;
        return draft?.isDirty ? draft.savedTargetText : undefined;
      },
      sourceText: (segmentId) => store.queue.segmentMeta.get(segmentId)?.sourceText,
      reportedChecks: (cell) =>
        cell.targetLocale === targetLocale
          ? selectSegmentFormatChecks(store, cell.segmentId)
          : store.panelLocale.entry?.formatChecks,
      discard: ({ savedText, ...cell }) => {
        dirtyMultilingualCell(cell)?.accept(savedText);
        if (cell.targetLocale === targetLocale) store.discardDraft(cell.segmentId);
      },
    });
    // Remembers the source under each unsaved text from its first keystroke.
    const stopFollowing = reaction(
      () =>
        [
          ...[...segments.dirtySegmentIds, ...segments.pendingWrites.keys()].map((segmentId) =>
            multilingualCellId(segmentId, targetLocale),
          ),
          ...multilingualDrafts.dirtyCellIds,
        ].join("\n"),
      (cellIds) =>
        conflicts?.typedOver.follow(
          (cellIds ? cellIds.split("\n") : []).map((cellId) => {
            const { segmentId, locale } = parseMultilingualCellId(cellId);
            const file = store.queue.segmentMeta.get(segmentId)?.sourcePath;
            return { segmentId, targetLocale: locale, sourcePath: file ?? sourcePath };
          }),
        ),
      { fireImmediately: true },
    );
    return () => {
      stopFollowing();
      detachDrafts?.();
    };
  }, [liveSync, projectId, sourcePath, refusedSaves, store, targetLocale]);
  useLayoutEffect(() => {
    if (!liveSync) return;
    const detachPresence = store.attachPresence(liveSync.presence);
    const detachEdits = store.attachEdits(liveSync.edits);
    return () => {
      detachPresence();
      detachEdits();
    };
  }, [liveSync, store]);

  const segmentQueries = store.segmentQueries;
  useLayoutEffect(() => {
    segmentQueries.start();
    return () => segmentQueries.dispose();
  }, [segmentQueries]);

  // Ports are external service inputs; everything selection-driven stays in MobX.
  useLayoutEffect(() => {
    segmentQueries.configure(ports);
  }, [segmentQueries, ports]);

  return null;
}
