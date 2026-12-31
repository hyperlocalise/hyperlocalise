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
import { StringSearchMatches } from "@/packages/content-editor/filtering-strings/string-search-matches";
import { reaction } from "mobx";
import { observer } from "mobx-react-lite";
import { useEffect } from "react";

import { ContentEditorWorkspaceQueueEmptyState } from "@/components/content-editor/queue/content-editor-workspace-queue-filters";
import { resolveContentEditorQueueEmptyCopy } from "@/packages/content-editor/browsing-strings/no-strings-reason";
import { isQueueTagSearchEnabled } from "@/packages/content-editor/filtering-strings/queue-filter";
import { ContentEditorWorkspaceImageGallery } from "@/components/content-editor/multilingual/content-editor-workspace-image-gallery";
import type { ContentEditorMultilingualConfig } from "@/components/content-editor/multilingual/content-editor-multilingual-config";
import { ContentEditorWorkspaceMultilingualTable } from "@/components/content-editor/multilingual/content-editor-workspace-multilingual-table";

import {
  contentEditorMultilingualGallerySegments,
  resolveCatFileViewCapabilities,
} from "../../content-editor-file-view-capabilities";
import {
  useContentEditorQueueStore,
  useContentEditorWorkspace,
} from "../../content-editor-workspace-context";
import { getContentEditorView } from "@/packages/content-editor/arranging-panels/panels";
import { ContentEditorViewUnavailable } from "@/packages/content-editor/arranging-panels/panel-unavailable";
import { readViewInputs, selectToggleSegmentChecked } from "../content-editor-workspace-view-model";

/** Every target language of each string at once; a gallery for image files. */
const ContentEditorMultilingualView = observer(function ContentEditorMultilingualView() {
  const store = useContentEditorWorkspace();
  const queue = useContentEditorQueueStore();
  const inputs = readViewInputs(store);
  // A save in the followed cell, typed or from a panel, runs that language's QA checks again.
  useEffect(
    () =>
      reaction(
        () => (store.panelLocale.focus ? store.panelLocale.savedText : null),
        (savedText) => {
          const focus = store.panelLocale.focus;
          const segment = focus ? store.getSegmentView(focus.segmentId) : undefined;
          if (focus && segment && savedText !== null) {
            void store.panelLocaleController.check(
              { ...segment, targetLocale: focus.locale, targetText: savedText },
              store.viewInputs.inputs?.dependencies.services,
            );
          }
        },
      ),
    [store],
  );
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
    <ContentEditorWorkspaceImageGallery
      key={`${multilingual.projectId}:${selectedSegment?.id ?? multilingual.sourcePath}`}
      config={multilingualConfig}
      segments={contentEditorMultilingualGallerySegments(queueSegments, selectedSegment)}
      generations={store.imageGenerations}
      generationController={store.imageGenerationController}
      isLoading={isLoading}
      onOpenTranslation={
        multilingual.onOpenTranslation
          ? (segment, locale) => {
              // The translation opens in the file preview, which may be docked out of sight.
              store.layout.openView("file-preview");
              multilingual.onOpenTranslation?.(segment, locale);
            }
          : undefined
      }
    />
  ) : (
    <StringSearchMatches search={inputs.queueSearch ?? ""} options={inputs.queueAdvanced}>
      <ContentEditorWorkspaceMultilingualTable
        key={`${multilingual.projectId}:${multilingual.sourcePath}`}
        config={multilingualConfig}
        segments={queueSegments}
        selectedSegmentId={shell.selectedSegmentId}
        isLoading={isLoading}
        empty={
          <ContentEditorWorkspaceQueueEmptyState
            className="py-8"
            copy={resolveContentEditorQueueEmptyCopy({
              ingestState: shell.fileContext.ingestState,
              ingestError: shell.fileContext.ingestError,
            })}
            filters={{
              queueFilter: inputs.queueFilter ?? "all",
              queueFilterQualifier: inputs.queueFilterQualifier,
              queueAdvanced: inputs.queueAdvanced,
              search: inputs.queueSearch ?? "",
              tagsShown: isQueueTagSearchEnabled(shell.fileContext.providerKind),
            }}
            onClearSearch={inputs.onClearQueueSearch}
            onClearFilters={inputs.onClearQueueFilters}
            onSearchComments={inputs.onSearchQueueComments}
            organizationSlug={inputs.organizationSlug}
            projectId={inputs.projectId}
          />
        }
        hasMore={inputs.hasMoreQueue ?? false}
        isLoadingMore={inputs.isQueueFetchingPage ?? false}
        onLoadMore={inputs.onLoadMoreQueue}
        drafts={store.multilingualDrafts}
        checkedSegmentIds={store.queue.checkedSegmentIds}
        showSelection={queue.selectionMode}
        textSize={store.ui.textSize}
        onToggleSegmentChecked={selectToggleSegmentChecked(store)}
        onOpenInLanguage={
          multilingual.onOpenTranslation
            ? (segment, locale) => {
                // This table shows every language, so the string opens beside its source instead.
                store.layout.openView("grid");
                multilingual.onOpenTranslation?.(segment, locale);
              }
            : undefined
        }
        onAddToIssueSheet={
          inputs.dependencies.review.onAddToIssueSheet
            ? (segmentId) => void inputs.dependencies.review.onAddToIssueSheet?.(segmentId)
            : undefined
        }
        // Opening a cell selects its string, and the tool panels follow the cell's language.
        onSelectCell={(segment, locale, cell) => {
          // A plural form only other languages use is not in this queue, so the tools cannot
          // show it: they let go of the cell rather than follow another form.
          if (!store.getSegmentView(segment.id)) {
            store.panelLocale.setFocus(null);
            return;
          }
          if (segment.id !== shell.selectedSegmentId) {
            inputs.dependencies.navigation.onSelectSegment(segment.id);
          }
          if (locale === shell.fileContext.targetLocale) {
            store.panelLocale.setFocus(null);
            return;
          }
          store.panelLocale.setFocus({
            segmentId: segment.id,
            locale,
            cellKey: cell.key,
            text: cell.text,
          });
          const view = store.getSegmentView(segment.id) ?? segment;
          void store.panelLocaleController.load(
            { ...view, targetLocale: locale, targetText: cell.text },
            inputs.dependencies.services,
          );
        }}
      />
    </StringSearchMatches>
  );
});

export default ContentEditorMultilingualView;
