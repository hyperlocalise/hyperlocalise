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
  saveView: {
    id: "4PL259BcQd",
    defaultMessage: "Save view",
    description: "Button beside a list's views that saves its current filters, search and sort",
  },
  newView: {
    defaultMessage: "New view",
    id: "03ESxunVem",
    description: "Button beside a list's views that opens a form for a new saved view",
  },
  saveAsNewView: {
    defaultMessage: "Save as new view",
    id: "TgfGGG62kw",
    description:
      "Button that saves changed filters as a view of its own, beside one that updates the open view",
  },
  editView: {
    defaultMessage: "Edit view",
    id: "iGZPvZZWZG",
    description: "Item in a saved view's menu that changes its name, description, icon and filters",
  },
  updateNamedView: {
    id: "YBPqlzlyY0",
    defaultMessage: "Update “{name}”",
    description: "Button that saves the current filters in the saved view with this name",
  },
  updateView: {
    id: "UKa1jl1FkO",
    defaultMessage: "Update to current filters",
    description: "Item in a saved view's menu. The view was opened and its filters changed since",
  },
  renameView: {
    id: "XKGRe9xAmf",
    defaultMessage: "Rename",
    description: "Item in a saved view's menu that edits its name",
  },
  deleteView: {
    id: "HbGPb7EMJx",
    defaultMessage: "Delete",
    description: "Item in a saved view's menu that deletes the view",
  },
  savedViewOptions: {
    id: "XJN8m7kBHO",
    defaultMessage: "Options for {name}",
    description: "Accessible label for the menu button on a saved view",
  },
  viewChanged: {
    id: "KBlHjqKbUf",
    defaultMessage: ", changed",
    description:
      "Read by screen readers after a saved view's name when the filters no longer match it",
  },
  moreViews: {
    id: "y+Gw8TOIdr",
    defaultMessage: "{count, plural, one {# more} other {# more}}",
    description: "Button that opens a menu with the saved views that don't fit in the bar",
  },
  retrySavedViews: {
    id: "D2WP9pPCQz",
    defaultMessage: "Saved views didn't load. Try again",
    description: "Button in place of a list's saved views that loads them again",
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
  filterBy: {
    defaultMessage: "Filter by…",
    id: "Htjvqn7cLX",
    description: "Search box at the top of a filter menu. It finds fields and values",
  },
  noMatchingFilters: {
    defaultMessage: "No matching filters",
    id: "oR2QVE95nZ",
    description: "Shown when the search in a filter menu finds no field and no value",
  },
  addFilter: {
    defaultMessage: "Filter",
    id: "2jZO0heriw",
    description: "Button after the active filters that adds another one",
  },
  is: {
    defaultMessage: "is",
    id: "5Gt40j2Zfl",
    description: "Between a filter's field and its one value, as in: Status is Approved",
  },
  isAnyOf: {
    defaultMessage: "any of",
    id: "gCIRF6cWsu",
    description: "Between a filter's field and several values, as in: Status any of New, Done",
  },
  matchAllFilters: {
    defaultMessage: "Match all filters",
    id: "aC+8jeCC85",
    description:
      "Before the active filters of a list, and in the menu it opens: an item has to match every filter",
  },
  matchAnyFilter: {
    defaultMessage: "Match any filter",
    id: "r6ZDeHIAwt",
    description:
      "Before the active filters of a list, and in the menu it opens: an item has to match at least one filter",
  },
  changeFilterMatch: {
    defaultMessage: "{match}. Change",
    id: "uvvg+MasDR",
    description:
      "Accessible label for the button that changes between Match all filters and Match any filter",
  },
  changeMatch: {
    defaultMessage: "{field}: {match}. Change how it matches",
    id: "XFOqsQTKrI",
    description: "Accessible label for the button that changes any of to all of or none of",
  },
  changeFilter: {
    defaultMessage: "{field}: {value}. Change",
    id: "dGGcsvyVot",
    description: "Accessible label for the button that changes the values of an active filter",
  },
  today: {
    defaultMessage: "Today",
    id: "ewSFTyQEKx",
    description: "Period of a date filter",
  },
  last7Days: {
    defaultMessage: "Last 7 days",
    id: "Xsq7F3Rib/",
    description: "Period of a date filter",
  },
  last30Days: {
    defaultMessage: "Last 30 days",
    id: "p3xjtqklYC",
    description: "Period of a date filter",
  },
  sinceDate: {
    defaultMessage: "Since {date}",
    id: "YTHen+BFSu",
    description: "Active date filter with a start and no end",
  },
  untilDate: {
    defaultMessage: "Until {date}",
    id: "fuK+C+AS3q",
    description: "Active date filter with an end and no start",
  },
  dateFrom: {
    defaultMessage: "From",
    id: "u6TwHEG8qv",
    description: "Label of the first day of a date filter",
  },
  dateTo: {
    defaultMessage: "To",
    id: "EQPRD5VpNO",
    description: "Label of the last day of a date filter",
  },
});
