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
import type { ViewToolbarViewItem } from "@/components/ui/view-toolbar";

/** What a saved view holds, as plain JSON. Only its list knows what is in it. */
export type SavedViewState = Readonly<Record<string, unknown>>;

export type SavedView = {
  id: string;
  name: string;
  state: SavedViewState;
};

/** How one list keeps its filters, search and sort in a saved view. */
export type SavedViewFormat<TState> = {
  /**
   * What to save for this state. Leave out what is at its default, so that a list without filters
   * gives an empty object.
   */
  write: (state: TState) => SavedViewState;
  /**
   * The state to open, or null for a view that can't be shown here. The view may be older than the
   * list's filters, so ignore fields and values that the list doesn't know.
   */
  read: (saved: SavedViewState) => TState | null;
  /**
   * Whether what `write` gave is worth a view of its own. By default, when it holds anything. Set
   * it for a list whose built-in views are part of the state.
   */
  isWorthSaving?: (written: SavedViewState) => boolean;
};

/** The same text for the same state: fields in one order, and empty ones left out. */
function stateKey(value: unknown): string {
  const tidy = (part: unknown): unknown => {
    if (Array.isArray(part)) return part.map(tidy);
    if (part === null || typeof part !== "object") return part;
    return Object.fromEntries(
      Object.entries(part)
        .map(([key, field]) => [key, tidy(field)] as const)
        .filter(([, field]) => !isEmpty(field))
        .sort(([a], [b]) => (a < b ? -1 : 1)),
    );
  };
  return JSON.stringify(tidy(value));
}

function isEmpty(value: unknown) {
  return (
    value === undefined ||
    value === null ||
    value === "" ||
    (typeof value === "object" && Object.keys(value).length === 0)
  );
}

export type ResolvedSavedViews = {
  /** The views as the toolbar shows them, without those that can't be shown in this list. */
  items: ViewToolbarViewItem[];
  /** The view that shows exactly what the list shows now. */
  selectedViewId: string | null;
  /** The view that was opened last and no longer matches. */
  changedViewId: string | null;
  /** The list shows something that is worth saving, and no view holds it yet. */
  canSave: boolean;
};

/**
 * Works out which view is open. There is nothing to keep in sync: a view is open when it holds what
 * the list shows, however the list got there, such as from a link.
 */
export function resolveSavedViews<TState>({
  views,
  format,
  state,
  lastOpenedId,
}: {
  views: readonly SavedView[];
  format: SavedViewFormat<TState>;
  state: TState;
  /** The view that matched last, to tell a changed view from no view. */
  lastOpenedId: string | null;
}): ResolvedSavedViews {
  const written = format.write(state);
  const current = stateKey(written);
  const shown = views.flatMap((view) => {
    const read = format.read(view.state);
    return read === null ? [] : [{ ...view, key: stateKey(format.write(read)) }];
  });
  const isWorthSaving = format.isWorthSaving
    ? format.isWorthSaving(written)
    : stateKey(written) !== "{}";
  // Two views can hold the same filters. The one that was opened stays the open one.
  const matches = shown.filter((view) => view.key === current);
  const selected = matches.find((view) => view.id === lastOpenedId) ?? matches[0];
  const changed =
    !selected && isWorthSaving ? shown.find((view) => view.id === lastOpenedId) : undefined;
  return {
    items: shown.map((view) => ({
      id: view.id,
      label: view.name,
      kind: "saved",
      changed: view.id === changed?.id,
    })),
    selectedViewId: selected?.id ?? null,
    changedViewId: changed?.id ?? null,
    canSave: isWorthSaving && !selected,
  };
}

/** Finds a view by the name someone typed. Names that differ only in case are the same. */
export function findViewByName(views: readonly SavedView[], name: string) {
  const wanted = name.trim().toLowerCase();
  return views.find((view) => view.name.trim().toLowerCase() === wanted);
}

/** The saved fields as search params, for a list that already keeps its state in the address. */
export function savedViewSearchParams(saved: SavedViewState): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(saved)) {
    if (typeof value === "string") params.set(key, value);
  }
  return params;
}
