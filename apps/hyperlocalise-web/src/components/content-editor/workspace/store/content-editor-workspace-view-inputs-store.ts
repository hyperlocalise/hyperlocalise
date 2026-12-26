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
import type { ContentEditorViewId } from "@/packages/content-editor/arranging-panels/panels";
import type { ContentEditorCompactPanel } from "@/packages/content-editor/arranging-panels/visible-panels";
import { makeAutoObservable, observable, observableRef } from "mobx";

import type { ContentEditorPageActions } from "@/components/content-editor/page/content-editor-page-shell";
import type { ContentEditorWorkspaceViewProps } from "@/components/content-editor/shared/dependencies";

/** What a workspace view needs from the page: data, flags and callbacks. */
export type ContentEditorWorkspaceViewInputs = Omit<ContentEditorWorkspaceViewProps, "className">;

/** The tab the narrow (single-column) workspace shows. */
/**
 * Holds what the page hands the workspace, so every view reads it from the store
 * instead of from props passed down by the layout that mounts it.
 */
export class ContentEditorWorkspaceViewInputsStore {
  /** Empty until the workspace view syncs its first inputs. */
  inputs: ContentEditorWorkspaceViewInputs | null = null;
  pageActions: ContentEditorPageActions | null = null;
  /** True when the workspace is too narrow for side-by-side panes. */
  isCompact = false;
  compactPanel: ContentEditorCompactPanel = "edit";
  /** The panel open over the narrow workspace, which has no rail to dock it in. */
  compactTool: ContentEditorViewId | null = null;
  /** The New query dialog, opened from the Queries panel or from Key details. */
  isNewIssueOpen = false;
  readonly uploadingVisualContextSegmentIds = observable.set<string>();

  constructor() {
    makeAutoObservable(
      this,
      { inputs: observableRef, pageActions: observableRef },
      { autoBind: true },
    );
  }

  get isReady() {
    return this.inputs !== null;
  }

  /** Replaces the inputs when any of them changed, so views re-render only then. */
  sync(next: ContentEditorWorkspaceViewInputs) {
    const current = this.inputs;
    if (current && shallowEqual(current, next)) {
      return;
    }
    this.inputs = next;
  }

  setPageActions(actions: ContentEditorPageActions) {
    this.pageActions = actions;
  }

  setCompact(isCompact: boolean) {
    this.isCompact = isCompact;
    if (!isCompact) {
      this.compactTool = null;
    }
  }

  showCompactPanel(panel: ContentEditorCompactPanel) {
    this.compactPanel = panel;
  }

  setNewIssueOpen(open: boolean) {
    this.isNewIssueOpen = open;
  }

  setCompactTool(view: ContentEditorViewId | null) {
    this.compactTool = view;
  }

  beginVisualContextUpload(segmentId: string) {
    this.uploadingVisualContextSegmentIds.add(segmentId);
  }

  endVisualContextUpload(segmentId: string) {
    this.uploadingVisualContextSegmentIds.delete(segmentId);
  }
}

function shallowEqual(a: object, b: object) {
  const aEntries = Object.entries(a);
  if (aEntries.length !== Object.keys(b).length) {
    return false;
  }
  return aEntries.every(([key, value]) => Object.is(value, (b as Record<string, unknown>)[key]));
}
