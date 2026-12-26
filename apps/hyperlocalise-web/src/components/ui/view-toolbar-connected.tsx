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
import { Fragment, useLayoutEffect, type ReactNode } from "react";

import {
  ViewToolbarActiveFilters,
  ViewToolbarDisplayMenu,
  ViewToolbarFilterMenu,
  ViewToolbarViews,
  type ViewToolbarVariant,
  type ViewToolbarViewsProps,
} from "./view-toolbar";
import type { ViewToolbarExtension, ViewToolbarStore } from "./view-toolbar-store";

/**
 * Registers an extension for as long as the calling component is mounted. Memoize the
 * extension: a new object re-registers it under the same id.
 */
export function useViewToolbarExtension(
  store: ViewToolbarStore | null | undefined,
  extension: ViewToolbarExtension | null | undefined,
) {
  useLayoutEffect(() => {
    if (!store || !extension) {
      return;
    }
    return store.register(extension);
  }, [store, extension]);
}

/**
 * The view strip, built from every registered extension's views. Making, editing and
 * deleting views show when an extension handles them.
 */
export const ViewToolbarExtensionViews = observer(function ViewToolbarExtensionViews({
  store,
  ...props
}: { store: ViewToolbarStore } & Pick<
  ViewToolbarViewsProps,
  "maxSavedViewNameLength" | "maxVisibleSavedViews"
>) {
  const views = store.views.map((view) =>
    view.kind === "saved"
      ? {
          ...view,
          canEdit: view.canEdit !== false && store.canEditView(view.id),
          canRename: view.canRename !== false && store.canRenameView(view.id),
          canDelete: view.canDelete !== false && store.canDeleteView(view.id),
        }
      : view,
  );
  if (views.length === 0 && !store.newView && !store.viewsFailedToLoad) {
    return null;
  }
  return (
    <ViewToolbarViews
      {...props}
      views={views}
      selectedViewId={store.selectedViewId}
      onSelectView={(viewId) => store.selectView(viewId)}
      onNewView={store.newView?.onStart}
      hasUnsavedState={store.newView?.unsaved}
      viewEditor={store.viewEditor}
      onCloseViewEditor={() => store.closeViewEditor()}
      onEditSavedView={store.canEditViews ? (viewId) => store.editView(viewId) : undefined}
      onUpdateSavedView={store.canUpdateViews ? (viewId) => store.updateView(viewId) : undefined}
      savedViewResult={store.savedViewResult}
      onRetrySavedViews={store.viewsFailedToLoad ? () => store.retryViews() : undefined}
      onRenameSavedView={
        store.canRenameViews ? (viewId, name) => store.renameView(viewId, name) : undefined
      }
      onDeleteSavedView={store.canDeleteViews ? (viewId) => store.deleteView(viewId) : undefined}
    />
  );
});

/** The filter menu, built from every registered extension's categories and quick filters. */
export const ViewToolbarExtensionFilterMenu = observer(function ViewToolbarExtensionFilterMenu({
  store,
  shortcutKey,
  ariaLabel,
}: {
  store: ViewToolbarStore;
  shortcutKey?: string | null;
  ariaLabel?: string;
}) {
  const categories = store.filterCategories;
  const quickFilters = store.quickFilters;
  if (categories.length === 0 && quickFilters.length === 0) {
    return null;
  }
  const activeLabel = store.activeFilterLabel;
  // A quick filter with no category value (an advanced filter, a sort) still marks the menu active.
  const activeCount = Math.max(
    store.activeFilters.length,
    activeLabel || store.hasActiveFilters ? 1 : 0,
  );
  return (
    <ViewToolbarFilterMenu
      categories={categories}
      selectedValues={store.selectedFilterValues}
      onToggleValue={(field, value) => store.toggleFilterValue(field, value)}
      quickFilters={quickFilters}
      activeCount={activeCount}
      activeLabel={activeLabel ?? undefined}
      shortcutKey={shortcutKey}
      ariaLabel={ariaLabel}
    />
  );
});

/** The display menu, built from every registered extension's display options. */
export const ViewToolbarExtensionDisplayMenu = observer(function ViewToolbarExtensionDisplayMenu({
  store,
  ariaLabel,
  triggerProps,
}: {
  store: ViewToolbarStore;
  ariaLabel?: string;
  triggerProps?: Record<`data-${string}`, string>;
}) {
  if (!store.hasDisplayOptions) {
    return null;
  }
  const { layouts, grouping, ordering } = store;
  const properties = store.displayProperties;
  return (
    <ViewToolbarDisplayMenu
      layouts={layouts?.options}
      layout={layouts?.value}
      onLayoutChange={layouts ? (value) => layouts.onChange(value) : undefined}
      groupOptions={grouping?.options}
      groupBy={grouping?.value}
      onGroupByChange={grouping ? (value) => grouping.onChange(value) : undefined}
      orderOptions={ordering?.options}
      orderBy={ordering?.value}
      onOrderByChange={ordering ? (value) => ordering.onChange(value) : undefined}
      orderDirection={ordering?.direction}
      onOrderDirectionToggle={ordering?.onDirectionToggle}
      toggles={store.displayToggles}
      properties={properties}
      onToggleProperty={
        properties.length > 0 ? (propertyId) => store.toggleDisplayProperty(propertyId) : undefined
      }
      propertiesLabel={store.displayPropertiesLabel ?? undefined}
      selects={store.displaySelects}
      steppers={store.displaySteppers}
      actions={store.displayActions}
      active={store.displayActive}
      triggerProps={triggerProps}
      ariaLabel={ariaLabel}
    />
  );
});

/** The active filter chip bar below the toolbar, for extension filters. */
export const ViewToolbarExtensionActiveFilters = observer(
  function ViewToolbarExtensionActiveFilters({
    store,
    trailing,
    clearKeys,
    variant,
  }: {
    store: ViewToolbarStore;
    trailing?: ReactNode;
    clearKeys?: string;
    variant?: ViewToolbarVariant;
  }) {
    return (
      <ViewToolbarActiveFilters
        filters={store.activeFilters}
        onRemove={(field) => store.clearFilterField(field)}
        onClearAll={() => store.clearAllFilters()}
        categories={store.filterCategories}
        selectedValues={store.selectedFilterValues}
        onToggleValue={(field, value) => store.toggleFilterValue(field, value)}
        match={store.filterMatch}
        trailing={trailing}
        clearKeys={clearKeys}
        variant={variant}
      />
    );
  },
);

/** Every registered extension's control, in extension order. Place inside `ViewToolbarControls`. */
export const ViewToolbarExtensionControls = observer(function ViewToolbarExtensionControls({
  store,
}: {
  store: ViewToolbarStore;
}) {
  return (
    <>
      {store.controls.map((control) => (
        <Fragment key={control.id}>{control.render()}</Fragment>
      ))}
    </>
  );
});
