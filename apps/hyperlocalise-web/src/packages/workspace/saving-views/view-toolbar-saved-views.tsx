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
import { BookmarkIcon } from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";

import {
  ViewToolbarViews,
  type ViewToolbarViewEditor,
  type ViewToolbarViewItem,
} from "@/components/ui/view-toolbar";
import type { ViewToolbarExtension } from "@/components/ui/view-toolbar-store";
import {
  parseProjectIcon,
  type ProjectIcon,
} from "@/packages/projects/choosing-project-icons/project-icon";
import { ProjectIconGlyph } from "@/packages/projects/choosing-project-icons/project-icon-tile";

import type { SavedViews } from "./saved-views-store";

/** A view's own icon in its color, or the bookmark. */
function SavedViewIcon({ icon }: { icon: ProjectIcon | null }) {
  const own = parseProjectIcon(icon);
  return own ? (
    <ProjectIconGlyph
      icon={own}
      colored
      className={own.type === "emoji" ? "text-xs" : "size-3.5"}
    />
  ) : (
    <BookmarkIcon className="size-3.5" weight="duotone" aria-hidden />
  );
}

function toolbarItems(savedViews: SavedViews): ViewToolbarViewItem[] {
  return savedViews.items.map(({ id, name, description, icon, changed }) => ({
    id,
    kind: "saved",
    label: name,
    description,
    icon: <SavedViewIcon icon={icon} />,
    changed,
  }));
}

function toolbarEditor({ draft }: SavedViews): ViewToolbarViewEditor | null {
  if (!draft) return null;
  const { name, icon } = draft.details;
  return { viewId: draft.viewId, label: name.trim(), icon: <SavedViewIcon icon={icon} /> };
}

/** The views at the start of a `ViewToolbar`: the list's own first, then the saved ones. */
export const ViewToolbarSavedViews = observer(function ViewToolbarSavedViews({
  savedViews,
  views = [],
  selectedViewId = "",
  onSelectView,
  maxVisibleSavedViews,
}: {
  savedViews: SavedViews;
  /** The built-in views, for a list that has some. */
  views?: readonly ViewToolbarViewItem[];
  selectedViewId?: string;
  /** `fromSaved` is true when a saved view was open, whose filters should go too. */
  onSelectView?: (viewId: string, fromSaved: boolean) => void;
  /** Fewer than usual for a toolbar that needs the room for something else. */
  maxVisibleSavedViews?: number;
}) {
  return (
    <ViewToolbarViews
      views={[...views, ...toolbarItems(savedViews)]}
      selectedViewId={savedViews.selectedViewId ?? selectedViewId}
      onSelectView={(viewId) => {
        if (savedViews.items.some((view) => view.id === viewId)) {
          savedViews.open(viewId);
          return;
        }
        // While someone makes or edits a view, a built-in one is a part of it like any filter.
        const fromSaved = savedViews.hasOpenView && !savedViews.draft;
        if (fromSaved) savedViews.leave();
        onSelectView?.(viewId, fromSaved);
      }}
      maxVisibleSavedViews={maxVisibleSavedViews}
      onNewView={savedViews.canStartView ? savedViews.startView : undefined}
      hasUnsavedState={savedViews.hasUnsavedState}
      viewEditor={toolbarEditor(savedViews)}
      onCloseViewEditor={savedViews.cancelDraft}
      onEditSavedView={savedViews.editView}
      onUpdateSavedView={savedViews.update}
      onRenameSavedView={savedViews.rename}
      onDeleteSavedView={savedViews.remove}
      savedViewResult={savedViews.result}
      onRetrySavedViews={savedViews.canRetry ? savedViews.retry : undefined}
    />
  );
});

/**
 * The saved views as an extension, for a list whose toolbar is a `ViewToolbarStore`. It reads the
 * store as it changes, so register it once.
 */
export function savedViewsExtension(savedViews: SavedViews): ViewToolbarExtension {
  return {
    id: "saved-views",
    views: () => toolbarItems(savedViews),
    selectedViewId: () => savedViews.selectedViewId,
    onSelectView: savedViews.open,
    newView: () =>
      savedViews.canStartView
        ? { onStart: savedViews.startView, unsaved: savedViews.hasUnsavedState }
        : null,
    viewEditor: () => toolbarEditor(savedViews),
    onCloseViewEditor: savedViews.cancelDraft,
    onEditView: savedViews.editView,
    onUpdateView: savedViews.update,
    onRenameView: savedViews.rename,
    onDeleteView: savedViews.remove,
    viewResult: () => savedViews.result,
    viewsRetry: () => (savedViews.canRetry ? savedViews.retry : null),
  };
}
