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
import { lazy, Suspense, type ComponentType } from "react";
import { observer } from "mobx-react-lite";

import { ContentEditorIntelligencePanel } from "@/components/content-editor/intelligence/content-editor-intelligence-panel";

import { ContentEditorPanelErrorBoundary } from "../content-editor-panel-error-boundary";
import { useContentEditorWorkspace } from "../content-editor-workspace-context";
import type { ContentEditorDetailsSectionId } from "../store/content-editor-details-sections-store";
import { isContentEditorDetailsViewId } from "./content-editor-view-layouts";
import {
  getContentEditorView,
  type ContentEditorViewAvailabilityContext,
  type ContentEditorViewId,
} from "./content-editor-view-registry";
import { ContentEditorViewUnavailable } from "./content-editor-view-unavailable";
import {
  readViewInputs,
  selectDetailsPanelProps,
  selectFileFamily,
} from "./content-editor-workspace-view-model";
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

function resolveViewComponent(id: ContentEditorViewId): ComponentType {
  const bundled = CONTENT_EDITOR_BUNDLED_VIEWS[id];
  if (bundled) {
    return bundled;
  }
  let view = lazyViews.get(id);
  if (!view) {
    view = lazy(getContentEditorView(id).load);
    lazyViews.set(id, view);
  }
  return view;
}

function useViewAvailabilityContext(): ContentEditorViewAvailabilityContext {
  const store = useContentEditorWorkspace();
  return {
    fileFamily: selectFileFamily(store),
    persona: store.ui.adaptiveWorkspaceEnabled ? store.ui.resolvedPersona : undefined,
  };
}

/** Renders one registered view, or "Not available for this file" where it doesn't apply. */
export const ContentEditorViewOutlet = observer(function ContentEditorViewOutlet({
  id,
}: {
  id: ContentEditorViewId;
}) {
  const definition = getContentEditorView(id);
  const context = useViewAvailabilityContext();
  if (!definition.availableFor(context)) {
    return <ContentEditorViewUnavailable view={definition} />;
  }
  const View = resolveViewComponent(id);
  return (
    <Suspense fallback={null}>
      <View />
    </Suspense>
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
