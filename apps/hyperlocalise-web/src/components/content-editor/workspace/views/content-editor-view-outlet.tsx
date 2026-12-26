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
import { lazy, Suspense, useEffect, type ComponentType } from "react";
import { observer } from "mobx-react-lite";

import { ContentEditorIntelligencePanel } from "@/components/content-editor/intelligence/content-editor-intelligence-panel";

import { useContentEditorLiveSync } from "../../project-file/live-sync/content-editor-live-sync-context";
import { ContentEditorPanelErrorBoundary } from "../content-editor-panel-error-boundary";
import { useContentEditorWorkspace } from "../content-editor-workspace-context";
import type { ContentEditorDetailsSectionId } from "@/packages/content-editor/describing-keys/details-sections-store";
import { isContentEditorDetailsViewId } from "@/packages/content-editor/arranging-panels/fixed-layouts";
import {
  CONTENT_EDITOR_VIEWS,
  getContentEditorView,
  type ContentEditorViewId,
} from "@/packages/content-editor/arranging-panels/panels";
import { ContentEditorViewUnavailable } from "@/packages/content-editor/arranging-panels/panel-unavailable";
import { CONTENT_EDITOR_VIEW_MODULES } from "./content-editor-view-modules";
import { useViewAvailabilityContext } from "./use-content-editor-view-availability";
import { readViewInputs, selectDetailsPanelProps } from "./content-editor-workspace-view-model";
import ContentEditorFilePreviewView from "./surfaces/content-editor-file-preview-view";
import ContentEditorFilesView from "./surfaces/content-editor-files-view";
import ContentEditorGridView from "./surfaces/content-editor-grid-view";
import ContentEditorMultilingualView from "./surfaces/content-editor-multilingual-view";
import ContentEditorSegmentView from "./surfaces/content-editor-segment-view";
import ContentEditorStringsView from "./surfaces/content-editor-strings-view";

/**
 * Views today's fixed layouts mount, bundled with the workspace so they render on the
 * first pass exactly as before. Every other view loads through its registry `load`.
 */
export const CONTENT_EDITOR_BUNDLED_VIEWS: Partial<Record<ContentEditorViewId, ComponentType>> = {
  files: ContentEditorFilesView,
  strings: ContentEditorStringsView,
  segment: ContentEditorSegmentView,
  grid: ContentEditorGridView,
  multilingual: ContentEditorMultilingualView,
  "file-preview": ContentEditorFilePreviewView,
};

const lazyViews = new Map<ContentEditorViewId, ComponentType>();

function lazyView(id: ContentEditorViewId): ComponentType {
  let view = lazyViews.get(id);
  if (!view) {
    const load = CONTENT_EDITOR_VIEW_MODULES[id];
    view = lazy(() =>
      load().catch((error: unknown) => {
        // React keeps the failure of a lazy component. Forget it, so that Try again loads it anew.
        lazyViews.delete(id);
        throw error;
      }),
    );
    lazyViews.set(id, view);
  }
  return view;
}

/** Loads the views that are not open yet, for people who lose the connection before opening one. */
async function preloadViews() {
  const views = CONTENT_EDITOR_VIEWS.filter(({ id }) => !(id in CONTENT_EDITOR_BUNDLED_VIEWS));
  // One that fails is loaded when it is opened.
  await Promise.allSettled(views.map(({ id }) => CONTENT_EDITOR_VIEW_MODULES[id]()));
}

/** A view of its own bundle. When it can't be loaded, the rest of the editor stays. */
function LazyView({ id }: { id: ContentEditorViewId }) {
  "use no memo";
  const View = lazyView(id);
  return (
    <Suspense fallback={null}>
      <View />
    </Suspense>
  );
}

/** Renders one registered view, or "Not available for this file" where it doesn't apply. */
export const ContentEditorViewOutlet = observer(function ContentEditorViewOutlet({
  id,
}: {
  id: ContentEditorViewId;
}) {
  const definition = getContentEditorView(id);
  const context = useViewAvailabilityContext();
  const canWorkOffline = useContentEditorLiveSync() !== null;
  useEffect(() => {
    if (canWorkOffline) void preloadViews();
  }, [canWorkOffline]);
  if (!definition.availableFor(context)) {
    return <ContentEditorViewUnavailable view={definition} />;
  }
  const BundledView = CONTENT_EDITOR_BUNDLED_VIEWS[id];
  if (BundledView) return <BundledView />;
  return (
    <ContentEditorPanelErrorBoundary scope="intelligence" resetKeys={[id]}>
      <LazyView id={id} />
    </ContentEditorPanelErrorBoundary>
  );
});

/** The Details tools stacked in one column, as the Details panel shows them. */
export const ContentEditorDetailsStackView = observer(function ContentEditorDetailsStackView({
  sections,
}: {
  sections: readonly ContentEditorDetailsSectionId[];
}) {
  const store = useContentEditorWorkspace();
  const segment = readViewInputs(store).selectedSegment;
  if (!segment) {
    return null;
  }

  return (
    <ContentEditorPanelErrorBoundary
      scope="intelligence"
      resetKeys={[segment.id, segment.targetText]}
    >
      <ContentEditorIntelligencePanel
        {...selectDetailsPanelProps(store, segment)}
        sections={sections}
      />
    </ContentEditorPanelErrorBoundary>
  );
});

/** One pane of a fixed layout: a single view, or a stack of Details tools. */
export function ContentEditorLayoutPane({ views }: { views: readonly ContentEditorViewId[] }) {
  if (views.length === 1) {
    return <ContentEditorViewOutlet id={views[0]} />;
  }
  return <ContentEditorDetailsStackView sections={views.filter(isContentEditorDetailsViewId)} />;
}
