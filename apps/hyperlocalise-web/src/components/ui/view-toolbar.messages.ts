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
import { defineMessages } from "react-intl";

export const viewToolbarMessages = defineMessages({
  builtInViews: {
    id: "D6xiOyx3uq",
    defaultMessage: "Built-in views",
    description: "Accessible group label for built-in view tabs in ViewToolbar",
  },
  savedViews: {
    id: "vV8M0efDOJ",
    defaultMessage: "Saved views",
    description: "Accessible group label for user-saved view pills in ViewToolbar",
  },
  saveCurrentView: {
    id: "piMGvfdjRz",
    defaultMessage: "Save current view",
    description: "Button label to save the current filter and display state as a view",
  },
  saveCustomViewTitle: {
    id: "ukPdvdqpSK",
    defaultMessage: "Save custom view",
    description: "Popover title when naming a new saved view",
  },
  viewNamePlaceholder: {
    id: "FcwQn5lqg4",
    defaultMessage: "Name this view…",
    description: "Placeholder for custom saved view name input",
  },
  save: {
    id: "cwFAFhCI3b",
    defaultMessage: "Save",
    description: "Confirm button to save a custom view",
  },
  deleteSavedView: {
    id: "nGa4Z8ZjA5",
    defaultMessage: "Delete {name}",
    description: "Accessible label for removing a saved view",
  },
  renameSavedView: {
    id: "AFInH14Ds8",
    defaultMessage: "Rename {name}",
    description: "Accessible label for the inline field that renames a saved view",
  },
  loadingOptions: {
    id: "XPTDa7b46M",
    defaultMessage: "Loading…",
    description: "Shown in a ViewToolbar filter category while its options load",
  },
  filterAriaLabel: {
    id: "cXCcBaJaHm",
    defaultMessage: "Filter",
    description: "Accessible label for the ViewToolbar filter popover trigger",
  },
  quickFilters: {
    id: "2KcYUSDoLM",
    defaultMessage: "Quick filters",
    description: "Heading for one-click quick filter chips inside the filter popover",
  },
  filterOptionsPlaceholder: {
    id: "pgHwnc4LRE",
    defaultMessage: "Filter {field}…",
    description: "Search input placeholder inside a filter category submenu",
  },
  noMatchingOptions: {
    id: "GqNewqggKx",
    defaultMessage: "No matching options",
    description: "Empty state text inside a filter category submenu",
  },
  displayAriaLabel: {
    id: "oKKtZXxTuB",
    defaultMessage: "Display options",
    description: "Accessible label for the ViewToolbar display options popover trigger",
  },
  layoutLabel: {
    id: "InlTqAkxhp",
    defaultMessage: "Layout",
    description: "Section heading for layout switcher inside Display options",
  },
  groupingLabel: {
    id: "GXc1XATs5Q",
    defaultMessage: "Grouping",
    description: "Row label for grouping selector inside Display options",
  },
  orderingLabel: {
    id: "b7W/MXtkI1",
    defaultMessage: "Ordering",
    description: "Row label for ordering selector inside Display options",
  },
  flipOrderDirection: {
    id: "b+Cv55dSc/",
    defaultMessage: "Reverse sort direction",
    description: "Accessible label for sort direction toggle button",
  },
  displayPropertiesLabel: {
    id: "C8dfcvlTSl",
    defaultMessage: "Display properties",
    description: "Section heading for visible property pill toggles inside Display options",
  },
  clearFilters: {
    id: "3liJ7Hzjfi",
    defaultMessage: "Clear",
    description: "Button label to clear all active filters",
  },
  removeFilter: {
    id: "VLP4xyMxnd",
    defaultMessage: "Remove {field} filter",
    description: "Accessible label for removing an individual active filter chip",
  },
  backToCategories: {
    id: "Cbiye7YeNL",
    defaultMessage: "Back to filter fields",
    description:
      "Accessible label for returning from submenu to filter categories on narrow screens",
  },
});
