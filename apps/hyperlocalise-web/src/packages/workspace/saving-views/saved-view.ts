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
import {
  parseTableColumnLayout,
  type TableColumnLayout,
} from "@/components/ui/table-column-layout";
import type { ProjectIcon } from "@/packages/projects/choosing-project-icons/project-icon";

/** What a saved view holds, as plain JSON. Only its list knows what is in it. */
export type SavedViewState = Readonly<Record<string, unknown>>;

/**
 * What people write about a view themselves. The editor, the store and the source pass it on whole, so
 * a new field needs its type here, a control in `SavedViewEditor` and a place on the server.
 */
export type SavedViewDetails = {
  name: string;
  /** Empty when there is none. */
  description: string;
  /** Null for a view that keeps the bookmark. */
  icon: ProjectIcon | null;
};

/** A view that isn't saved yet. */
export type NewSavedView = SavedViewDetails & { state: SavedViewState };

export type SavedView = NewSavedView & { id: string };

export const EMPTY_VIEW_DETAILS: SavedViewDetails = { name: "", description: "", icon: null };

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

/** Where a view keeps the columns of its list, beside the fields of the list's own format. */
const COLUMNS_FIELD = "columns";

/** The columns that a view shows, or null for one that was saved without them. */
export function savedViewColumns(saved: SavedViewState): TableColumnLayout | null {
  const columns = saved[COLUMNS_FIELD];
  return columns ? parseTableColumnLayout(columns) : null;
}

export function withSavedViewColumns(
  saved: SavedViewState,
  columns: TableColumnLayout | null,
): SavedViewState {
  return columns ? { ...saved, [COLUMNS_FIELD]: columns } : saved;
}

export function isSameColumns(a: TableColumnLayout, b: TableColumnLayout) {
  return stateKey(a) === stateKey(b);
}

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

/** A saved view in the toolbar. */
export type SavedViewItem = SavedViewDetails & {
  id: string;
  /** It was opened last, and the list no longer shows what it holds. */
  changed: boolean;
};

export type ResolvedSavedViews = {
  /** The views without those that can't be shown in this list. */
  items: SavedViewItem[];
  /** The view that shows exactly what the list shows now. */
  selectedViewId: string | null;
  /** The view that was opened last and no longer matches. */
  changedViewId: string | null;
  /** The list shows something that is worth a view. */
  isWorthSaving: boolean;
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
    items: shown.map(({ id, name, description, icon }) => ({
      id,
      name,
      description,
      icon,
      changed: id === changed?.id,
    })),
    selectedViewId: selected?.id ?? null,
    changedViewId: changed?.id ?? null,
    isWorthSaving,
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
