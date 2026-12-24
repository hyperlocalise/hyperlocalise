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
import { useState } from "react";

import type { ViewToolbarViewItem, ViewToolbarViewsProps } from "@/components/ui/view-toolbar";
import type { ViewToolbarExtension } from "@/components/ui/view-toolbar-store";

import {
  findViewByName,
  resolveSavedViews,
  type ResolvedSavedViews,
  type SavedView,
  type SavedViewFormat,
  type SavedViewState,
} from "./saved-view";

/** Where the app keeps the views of one list. Each function says itself when it fails. */
export type SavedViewsSource = {
  views: readonly SavedView[];
  /** Set when the views didn't load. */
  retry?: () => void;
  create: (name: string, state: SavedViewState) => void;
  update: (viewId: string, change: { name?: string; state?: SavedViewState }) => void;
  remove: (viewId: string) => void;
};

export type SavedViews = ResolvedSavedViews & {
  retry?: () => void;
  open: (viewId: string) => void;
  /** Forgets the open view, for when someone picks a built-in view instead. */
  leave: () => void;
  /** Saves what the list shows. A name that is taken replaces that view. */
  save: (name: string) => void;
  update: (viewId: string) => void;
  rename: (viewId: string, name: string) => void;
  remove: (viewId: string) => void;
};

/**
 * Saved views for one list. The list says how its state is saved (`format`) and shows a view's
 * state when one is opened (`onOpen`).
 */
export function useSavedViews<TState>({
  source,
  format,
  state,
  onOpen,
}: {
  source: SavedViewsSource;
  format: SavedViewFormat<TState>;
  state: TState;
  onOpen: (state: TState) => void;
}): SavedViews {
  const [lastOpenedId, setLastOpenedId] = useState<string | null>(null);
  const resolved = resolveSavedViews({ views: source.views, format, state, lastOpenedId });
  // The open view, or the changed one, is the last opened. Clearing the filters forgets it.
  const openedId = resolved.selectedViewId ?? resolved.changedViewId;
  if (source.views.length > 0 && openedId !== lastOpenedId) {
    setLastOpenedId(openedId);
  }

  return {
    ...resolved,
    retry: source.retry,
    open(viewId) {
      const view = source.views.find((item) => item.id === viewId);
      const read = view && format.read(view.state);
      if (!read) return;
      setLastOpenedId(viewId);
      onOpen(read);
    },
    leave: () => setLastOpenedId(null),
    save(name) {
      const taken = findViewByName(source.views, name);
      if (taken) source.update(taken.id, { state: format.write(state) });
      else source.create(name, format.write(state));
    },
    update: (viewId) => source.update(viewId, { state: format.write(state) }),
    rename: (viewId, name) => source.update(viewId, { name }),
    remove: (viewId) => source.remove(viewId),
  };
}

/** Props for `ViewToolbarViews`, with the list's own built-in views first. */
export function savedViewsProps(
  saved: SavedViews,
  builtIn: {
    views: readonly ViewToolbarViewItem[];
    selectedViewId: string;
    /** `fromSaved` is true when a saved view was open, whose filters should go too. */
    onSelectView: (viewId: string, fromSaved: boolean) => void;
  },
): ViewToolbarViewsProps {
  const isSaved = (viewId: string) => saved.items.some((view) => view.id === viewId);
  return {
    views: [...builtIn.views, ...saved.items],
    selectedViewId: saved.selectedViewId ?? builtIn.selectedViewId,
    onSelectView(viewId) {
      if (isSaved(viewId)) {
        saved.open(viewId);
        return;
      }
      const fromSaved = Boolean(saved.selectedViewId ?? saved.changedViewId);
      saved.leave();
      builtIn.onSelectView(viewId, fromSaved);
    },
    canSave: saved.canSave,
    onSaveView: saved.save,
    onUpdateSavedView: saved.update,
    onRenameSavedView: saved.rename,
    onDeleteSavedView: saved.remove,
    onRetrySavedViews: saved.retry,
  };
}

/** The saved views as an extension, for a list whose toolbar is a `ViewToolbarStore`. */
export function savedViewsExtension(saved: SavedViews): ViewToolbarExtension {
  return {
    id: "saved-views",
    views: () => saved.items,
    selectedViewId: () => saved.selectedViewId,
    onSelectView: saved.open,
    canSaveView: () => saved.canSave,
    onSaveView: saved.save,
    onUpdateView: saved.update,
    onRenameView: saved.rename,
    onDeleteView: saved.remove,
    onRetryViews: saved.retry,
  };
}
