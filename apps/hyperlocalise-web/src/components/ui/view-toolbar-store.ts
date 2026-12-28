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
import { makeAutoObservable, observableShallow } from "mobx";
import type { ReactNode } from "react";

import type {
  ViewToolbarActiveFilter,
  ViewToolbarDisplayAction,
  ViewToolbarDisplayProperty,
  ViewToolbarDisplaySelect,
  ViewToolbarDisplayStepper,
  ViewToolbarFilterCategory,
  ViewToolbarFilterMatch,
  ViewToolbarLayoutOption,
  ViewToolbarQuickFilter,
  ViewToolbarSelectOption,
  ViewToolbarToggleOption,
  ViewToolbarViewEditor,
  ViewToolbarViewItem,
} from "./view-toolbar";
import { activeFiltersOf } from "./view-toolbar-filter-values";

/** Extensions without an `order` sort after ordered ones, in registration order. */
const DEFAULT_EXTENSION_ORDER = 1000;

/** A single-choice display setting (layout or grouping) one extension owns. */
export type ViewToolbarChoiceContribution<TOption> = {
  options: readonly TOption[];
  value: string;
  onChange: (value: string) => void;
};

export type ViewToolbarOrderingContribution =
  ViewToolbarChoiceContribution<ViewToolbarSelectOption> & {
    direction?: "asc" | "desc";
    onDirectionToggle?: () => void;
  };

/**
 * One feature's contribution to a `ViewToolbar`. Every field is optional, so an extension
 * can add a single filter category or control without owning views.
 *
 * Getters run inside MobX derivations: read observable state in them and the toolbar
 * re-renders when that state changes. Keep them pure; do the work in the handlers.
 *
 * Handlers are routed to the extension that owns the item: a view's handlers go to the
 * extension whose `views` lists it, a filter field's to the one whose `filterCategories`
 * lists it, a display property's to the one whose `displayProperties` lists it.
 */
export type ViewToolbarExtension = {
  /** Unique within the store. Registering the same id again replaces the earlier one. */
  id: string;
  /** Lower comes first. Single-owner slots (new view, layout, grouping, ordering) go to the first extension that fills them. */
  order?: number;

  /* Views ------------------------------------------------------------------ */
  views?: () => readonly ViewToolbarViewItem[];
  /** The selected view among this extension's views, or null when none of them is. */
  selectedViewId?: () => string | null;
  onSelectView?: (viewId: string) => void;
  /** Starts a new view, or null while that isn't possible. `unsaved` offers to save the filters. */
  newView?: () => { onStart: () => void; unsaved: boolean } | null;
  /** Set while the form for a new or an existing view is open. */
  viewEditor?: () => ViewToolbarViewEditor | null;
  onCloseViewEditor?: () => void;
  /** Opens the form for one of this extension's saved views. */
  onEditView?: (viewId: string) => void;
  /** Saves the current state in one of this extension's views that is `changed`. */
  onUpdateView?: (viewId: string) => void;
  /** Says that one of this extension's saved views was just updated or deleted. */
  viewResult?: () => ReactNode;
  /** Loads this extension's saved views again. Null unless they didn't load. */
  viewsRetry?: () => (() => void) | null;
  /** Customize view: renames one of this extension's saved views. */
  onRenameView?: (viewId: string, name: string) => void;
  /** Customize view: deletes one of this extension's saved views. */
  onDeleteView?: (viewId: string) => void;

  /* Filters ---------------------------------------------------------------- */
  filterCategories?: () => readonly ViewToolbarFilterCategory[];
  /** Selected values per field, for this extension's categories. */
  selectedFilterValues?: () => Readonly<Partial<Record<string, readonly string[]>>>;
  onToggleFilterValue?: (field: string, value: string) => void;
  /** Clears one field. Without it, the store toggles each selected value off. */
  onClearFilterField?: (field: string) => void;
  /** Clears all of this extension's fields in one change. Without it, the store clears each field. */
  onClearAllFilters?: () => void;
  /** Whether an item has to match all of the filters or any of them, or null for no choice. */
  filterMatch?: () => ViewToolbarFilterMatch | null;
  quickFilters?: () => readonly ViewToolbarQuickFilter[];
  /** Names the active filter on the trigger pill instead of a count. */
  activeFilterLabel?: () => string | null;

  /* Display options -------------------------------------------------------- */
  layouts?: () => ViewToolbarChoiceContribution<ViewToolbarLayoutOption> | null;
  grouping?: () => ViewToolbarChoiceContribution<ViewToolbarSelectOption> | null;
  ordering?: () => ViewToolbarOrderingContribution | null;
  displayToggles?: () => readonly ViewToolbarToggleOption[];
  displayProperties?: () => readonly ViewToolbarDisplayProperty[];
  onToggleDisplayProperty?: (propertyId: string) => void;
  /** Heading over the property pills when this extension's properties come first. */
  displayPropertiesLabel?: () => string | null;
  displaySelects?: () => readonly ViewToolbarDisplaySelect[];
  displaySteppers?: () => readonly ViewToolbarDisplayStepper[];
  displayActions?: () => readonly ViewToolbarDisplayAction[];
  /** True while this extension's display state is not the default; the trigger becomes a pill. */
  displayActive?: () => boolean;

  /* Controls --------------------------------------------------------------- */
  /** Rendered in the toolbar's right-hand controls, inside an `observer`. */
  renderControl?: () => ReactNode;
};

type RegisteredExtension = { extension: ViewToolbarExtension; sequence: number };

/**
 * Registry behind a `ViewToolbar`: features register views, filters, display options, and
 * controls, and the connected toolbar parts render the merged result.
 *
 * The store holds contributions only. Each feature keeps its own state (the selected filter,
 * the saved views, the sort) and exposes it through its extension's getters and handlers.
 */
export class ViewToolbarStore {
  private registered = new Map<string, RegisteredExtension>();
  private sequence = 0;

  constructor() {
    makeAutoObservable<this, "registered" | "sequence">(
      this,
      { registered: observableShallow, sequence: false },
      { autoBind: true },
    );
  }

  /** Adds an extension and returns its disposer. */
  register(extension: ViewToolbarExtension): () => void {
    const entry = { extension, sequence: this.sequence++ };
    this.registered.set(extension.id, entry);
    return () => this.unregister(extension.id, entry);
  }

  private unregister(id: string, entry: RegisteredExtension) {
    // A later registration under the same id owns the slot now; leave it.
    if (this.registered.get(id) === entry) {
      this.registered.delete(id);
    }
  }

  get extensions(): readonly ViewToolbarExtension[] {
    return [...this.registered.values()]
      .sort(
        (a, b) =>
          (a.extension.order ?? DEFAULT_EXTENSION_ORDER) -
            (b.extension.order ?? DEFAULT_EXTENSION_ORDER) || a.sequence - b.sequence,
      )
      .map((entry) => entry.extension);
  }

  /* Views ------------------------------------------------------------------ */

  get views(): readonly ViewToolbarViewItem[] {
    return this.extensions.flatMap((extension) => extension.views?.() ?? []);
  }

  /** The first selected view any extension reports, or "" when none is selected. */
  get selectedViewId(): string {
    for (const extension of this.extensions) {
      const selected = extension.selectedViewId?.();
      if (selected != null) {
        return selected;
      }
    }
    return "";
  }

  private viewOwner(viewId: string) {
    return this.extensions.find((extension) =>
      extension.views?.().some((view) => view.id === viewId),
    );
  }

  /** Hands the selection to the extension that owns the view. */
  selectView(viewId: string) {
    this.viewOwner(viewId)?.onSelectView?.(viewId);
  }

  /** The first extension that can start a new view does it. */
  get newView(): { onStart: () => void; unsaved: boolean } | null {
    return this.firstContribution((extension) => extension.newView?.());
  }

  get viewEditor(): ViewToolbarViewEditor | null {
    return this.firstContribution((extension) => extension.viewEditor?.());
  }

  closeViewEditor() {
    this.extensions.find((extension) => extension.viewEditor?.())?.onCloseViewEditor?.();
  }

  get canEditViews(): boolean {
    return this.extensions.some((extension) => extension.onEditView);
  }

  canEditView(viewId: string): boolean {
    return Boolean(this.viewOwner(viewId)?.onEditView);
  }

  editView(viewId: string) {
    this.viewOwner(viewId)?.onEditView?.(viewId);
  }

  get canUpdateViews(): boolean {
    return this.extensions.some((extension) => extension.onUpdateView);
  }

  updateView(viewId: string) {
    this.viewOwner(viewId)?.onUpdateView?.(viewId);
  }

  get savedViewResult(): ReactNode {
    for (const extension of this.extensions) {
      const result = extension.viewResult?.();
      if (result) return result;
    }
    return null;
  }

  get viewsFailedToLoad(): boolean {
    return this.extensions.some((extension) => extension.viewsRetry?.());
  }

  retryViews() {
    for (const extension of this.extensions) extension.viewsRetry?.()?.();
  }

  get canRenameViews(): boolean {
    return this.extensions.some((extension) => extension.onRenameView);
  }

  canRenameView(viewId: string): boolean {
    return Boolean(this.viewOwner(viewId)?.onRenameView);
  }

  renameView(viewId: string, name: string) {
    this.viewOwner(viewId)?.onRenameView?.(viewId, name);
  }

  get canDeleteViews(): boolean {
    return this.extensions.some((extension) => extension.onDeleteView);
  }

  canDeleteView(viewId: string): boolean {
    return Boolean(this.viewOwner(viewId)?.onDeleteView);
  }

  deleteView(viewId: string) {
    this.viewOwner(viewId)?.onDeleteView?.(viewId);
  }

  /* Filters ---------------------------------------------------------------- */

  get filterCategories(): readonly ViewToolbarFilterCategory[] {
    return this.extensions.flatMap((extension) => extension.filterCategories?.() ?? []);
  }

  get selectedFilterValues(): Readonly<Partial<Record<string, readonly string[]>>> {
    const merged: Partial<Record<string, readonly string[]>> = {};
    for (const extension of this.extensions) {
      const fields = new Set(extension.filterCategories?.().map((category) => category.id));
      for (const [field, values] of Object.entries(extension.selectedFilterValues?.() ?? {})) {
        if (fields.has(field) && values && values.length > 0) {
          merged[field] = values;
        }
      }
    }
    return merged;
  }

  get activeFilterCount(): number {
    return Object.values(this.selectedFilterValues).reduce(
      (sum, values) => sum + (values?.length ?? 0),
      0,
    );
  }

  /** One chip per field with a selection, for `ViewToolbarActiveFilters`. */
  get activeFilters(): readonly ViewToolbarActiveFilter[] {
    return activeFiltersOf(this.filterCategories, this.selectedFilterValues);
  }

  private filterOwner(field: string) {
    return this.extensions.find((extension) =>
      extension.filterCategories?.().some((category) => category.id === field),
    );
  }

  toggleFilterValue(field: string, value: string) {
    this.filterOwner(field)?.onToggleFilterValue?.(field, value);
  }

  clearFilterField(field: string) {
    const owner = this.filterOwner(field);
    if (!owner) {
      return;
    }
    if (owner.onClearFilterField) {
      owner.onClearFilterField(field);
      return;
    }
    for (const value of this.selectedFilterValues[field] ?? []) {
      owner.onToggleFilterValue?.(field, value);
    }
  }

  clearAllFilters() {
    const fields = Object.keys(this.selectedFilterValues);
    const owners = new Set(fields.map((field) => this.filterOwner(field)));
    for (const owner of owners) {
      owner?.onClearAllFilters?.();
    }
    for (const field of fields) {
      if (!this.filterOwner(field)?.onClearAllFilters) this.clearFilterField(field);
    }
  }

  get filterMatch(): ViewToolbarFilterMatch | null {
    return this.firstContribution((extension) => extension.filterMatch?.());
  }

  get quickFilters(): readonly ViewToolbarQuickFilter[] {
    return this.extensions.flatMap((extension) => extension.quickFilters?.() ?? []);
  }

  /** The first extension's label for the active filter, when only one filter is active. */
  get activeFilterLabel(): string | null {
    return this.firstContribution((extension) => extension.activeFilterLabel?.());
  }

  /** Extension filters plus quick filters and labels that count as active. */
  get hasActiveFilters(): boolean {
    return this.activeFilterCount > 0 || this.quickFilters.some((filter) => filter.active);
  }

  /* Display options -------------------------------------------------------- */

  private firstContribution<T>(read: (extension: ViewToolbarExtension) => T | null | undefined) {
    for (const extension of this.extensions) {
      const value = read(extension);
      if (value) {
        return value;
      }
    }
    return null;
  }

  get layouts(): ViewToolbarChoiceContribution<ViewToolbarLayoutOption> | null {
    return this.firstContribution((extension) => extension.layouts?.());
  }

  get grouping(): ViewToolbarChoiceContribution<ViewToolbarSelectOption> | null {
    return this.firstContribution((extension) => extension.grouping?.());
  }

  get ordering(): ViewToolbarOrderingContribution | null {
    return this.firstContribution((extension) => extension.ordering?.());
  }

  get displayToggles(): readonly ViewToolbarToggleOption[] {
    return this.extensions.flatMap((extension) => extension.displayToggles?.() ?? []);
  }

  get displayProperties(): readonly ViewToolbarDisplayProperty[] {
    return this.extensions.flatMap((extension) => extension.displayProperties?.() ?? []);
  }

  toggleDisplayProperty(propertyId: string) {
    this.extensions
      .find((extension) =>
        extension.displayProperties?.().some((property) => property.id === propertyId),
      )
      ?.onToggleDisplayProperty?.(propertyId);
  }

  get displayPropertiesLabel(): string | null {
    return this.firstContribution((extension) =>
      extension.displayProperties?.().length ? extension.displayPropertiesLabel?.() : null,
    );
  }

  get displaySelects(): readonly ViewToolbarDisplaySelect[] {
    return this.extensions.flatMap((extension) => extension.displaySelects?.() ?? []);
  }

  get displaySteppers(): readonly ViewToolbarDisplayStepper[] {
    return this.extensions.flatMap((extension) => extension.displaySteppers?.() ?? []);
  }

  get displayActions(): readonly ViewToolbarDisplayAction[] {
    return this.extensions.flatMap((extension) => extension.displayActions?.() ?? []);
  }

  get displayActive(): boolean {
    return this.extensions.some((extension) => extension.displayActive?.() ?? false);
  }

  get hasDisplayOptions(): boolean {
    return Boolean(
      this.layouts ||
      this.grouping ||
      this.ordering ||
      this.displayToggles.length > 0 ||
      this.displayProperties.length > 0 ||
      this.displaySelects.length > 0 ||
      this.displaySteppers.length > 0 ||
      this.displayActions.length > 0,
    );
  }

  /* Controls --------------------------------------------------------------- */

  get controls(): readonly { id: string; render: () => ReactNode }[] {
    return this.extensions.flatMap((extension) =>
      extension.renderControl ? [{ id: extension.id, render: extension.renderControl }] : [],
    );
  }
}
