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

import { isNativeContentEditorProviderKind } from "@/components/content-editor/shared/content-editor-native-project";
import type { NearbyStrings } from "@/packages/content-editor/browsing-strings/nearby-strings";
import { isQueueTagSearchEnabled } from "@/packages/content-editor/filtering-strings/queue-filter";
import { ContentEditorWorkspaceQueuePanel } from "@/components/content-editor/queue/content-editor-workspace-queue-panel";

import { useNearbyStringsOfList } from "../../use-nearby-strings";
import { ContentEditorPanelErrorBoundary } from "../../content-editor-panel-error-boundary";
import {
  useContentEditorQueueStore,
  useContentEditorWorkspace,
} from "../../content-editor-workspace-context";
import {
  readViewInputs,
  selectFilteredWordCount,
  selectToggleSegmentChecked,
} from "../content-editor-workspace-view-model";

/** The list of strings in the open file. */
const ContentEditorStringsView = observer(function ContentEditorStringsView() {
  const store = useContentEditorWorkspace();
  return store.ui.showNearbyStrings &&
    isNativeContentEditorProviderKind(store.fileContext.providerKind) ? (
    <ContentEditorStringsWithNearby />
  ) : (
    <ContentEditorStrings />
  );
});

const ContentEditorStringsWithNearby = observer(function ContentEditorStringsWithNearby() {
  return <ContentEditorStrings nearbyStrings={useNearbyStringsOfList()} />;
});

const ContentEditorStrings = observer(function ContentEditorStrings({
  nearbyStrings,
}: {
  nearbyStrings?: NearbyStrings;
}) {
  const store = useContentEditorWorkspace();
  const queue = useContentEditorQueueStore();
  const inputs = readViewInputs(store);
  const { queueSegments, selectedSegment, queueSearch, queueFilter } = inputs;
  const { navigation } = inputs.dependencies;
  const selectedSegmentId = selectedSegment?.id ?? "";

  return (
    <ContentEditorPanelErrorBoundary
      scope="queue"
      resetKeys={
        selectedSegment
          ? [queueSegments.length, selectedSegmentId, queueSearch, queueFilter]
          : [queueSearch, queueFilter]
      }
    >
      <ContentEditorWorkspaceQueuePanel
        segments={queueSegments}
        nearbyStrings={nearbyStrings}
        selectedSegmentId={selectedSegmentId}
        dirtySegmentIds={selectedSegment ? store.segments.dirtySegmentIds : undefined}
        onSelectSegment={(segmentId) => {
          navigation.onSelectSegment(segmentId);
          if (selectedSegment && store.viewInputs.isCompact) {
            store.viewInputs.showCompactPanel("edit");
          }
        }}
        search={queueSearch}
        queueFilter={queueFilter}
        queueFilterQualifier={inputs.queueFilterQualifier}
        queueAdvanced={inputs.queueAdvanced}
        tagsShown={isQueueTagSearchEnabled(store.fileContext.providerKind)}
        onClearSearch={inputs.onClearQueueSearch}
        onClearFilters={inputs.onClearQueueFilters}
        onSearchComments={inputs.onSearchQueueComments}
        organizationSlug={inputs.organizationSlug}
        projectId={inputs.projectId}
        checkedSegmentIds={store.queue.checkedSegmentIds}
        onToggleSegmentChecked={selectToggleSegmentChecked(store)}
        showSelection={queue.selectionMode}
        isFetchingPage={inputs.isQueueFetchingPage ?? false}
        isQueueLoading={inputs.isQueueListLoading ?? false}
        pagination={inputs.queuePagination ?? null}
        filteredWordCount={selectFilteredWordCount(store)}
        hasMoreQueue={inputs.hasMoreQueue ?? false}
        onLoadMoreQueue={inputs.onLoadMoreQueue}
        ingestState={store.fileContext.ingestState}
        ingestError={store.fileContext.ingestError}
        density={store.ui.density}
        textSize={store.ui.textSize}
      />
    </ContentEditorPanelErrorBoundary>
  );
});

export default ContentEditorStringsView;
