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
import { observer } from "mobx-react-lite";

import { ContentEditorMultilingualImageGallery } from "@/components/content-editor/multilingual/content-editor-multilingual-image-gallery";
import {
  ContentEditorMultilingualTable,
  type ContentEditorMultilingualConfig,
} from "@/components/content-editor/multilingual/content-editor-multilingual-table";

import {
  contentEditorMultilingualGallerySegments,
  resolveCatFileViewCapabilities,
} from "../../content-editor-file-view-capabilities";
import { useContentEditorWorkspace } from "../../content-editor-workspace-context";
import { getContentEditorView } from "../content-editor-view-registry";
import { ContentEditorViewUnavailable } from "../content-editor-view-unavailable";
import { readViewInputs, selectToggleSegmentChecked } from "../content-editor-workspace-view-model";

/** Every target language of each string at once; a gallery for image files. */
const ContentEditorMultilingualView = observer(function ContentEditorMultilingualView() {
  const store = useContentEditorWorkspace();
  const inputs = readViewInputs(store);
  const { multilingual, shell, queueSegments, selectedSegment } = inputs;
  if (!multilingual) {
    // Pages without every language's translations can't show this view.
    return <ContentEditorViewUnavailable view={getContentEditorView("multilingual")} />;
  }

  const isLoading = Boolean(inputs.isQueueListLoading || inputs.isQueueDataPending);
  const multilingualConfig: ContentEditorMultilingualConfig = {
    ...multilingual,
    onSaveTranslation: multilingual.onSaveTranslation
      ? (segment, locale, text) =>
          multilingual.onSaveTranslation!(
            segment,
            locale,
            text,
            store.intelligenceState.segmentFormatChecks[segment.id],
          )
      : undefined,
  };
  const isImageFile =
    resolveCatFileViewCapabilities({
      sourcePath: selectedSegment?.sourcePath ?? shell.fileContext.sourcePath,
      contentKind: selectedSegment?.contentKind,
    }).family === "image";

  return isImageFile ? (
    <ContentEditorMultilingualImageGallery
      key={`${multilingual.projectId}:${selectedSegment?.id ?? multilingual.sourcePath}`}
      config={multilingualConfig}
      segments={contentEditorMultilingualGallerySegments(queueSegments, selectedSegment)}
      generations={store.imageGenerations}
      isLoading={isLoading}
      onOpenTranslation={
        multilingual.onOpenTranslation
          ? (segment, locale) => {
              store.ui.setViewMode("file");
              multilingual.onOpenTranslation?.(segment, locale);
            }
          : undefined
      }
    />
  ) : (
    <ContentEditorMultilingualTable
      key={`${multilingual.projectId}:${multilingual.sourcePath}`}
      config={multilingualConfig}
      segments={queueSegments}
      selectedSegmentId={shell.selectedSegmentId}
      isLoading={isLoading}
      hasMore={inputs.hasMoreQueue ?? false}
      isLoadingMore={inputs.isQueueFetchingPage ?? false}
      onLoadMore={inputs.onLoadMoreQueue}
      drafts={store.multilingualDrafts}
      checkedSegmentIds={store.checkedSegmentIds}
      showSelection={store.selectionMode}
      onToggleSegmentChecked={selectToggleSegmentChecked(store)}
    />
  );
});

export default ContentEditorMultilingualView;
