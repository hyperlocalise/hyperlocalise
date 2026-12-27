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

export const listingByFieldsMessages = defineMessages({
  noValue: {
    defaultMessage: "No value",
    id: "Q67wozSJX2",
    description: "Filter for jobs or projects that have no value for a custom field",
  },
  group: {
    defaultMessage: "Group",
    id: "kk44Wn7fCS",
    description: "Menu to group a list by a custom field",
  },
  groupedBy: {
    defaultMessage: "Grouped by {name}",
    id: "rHgDi+1P/T",
    description: "Shown while a list is grouped by a custom field",
  },
  groupSearch: {
    defaultMessage: "Group by…",
    id: "/UzbpX/kCf",
    description: "Placeholder of the search in the menu to group a list",
  },
  columns: {
    defaultMessage: "Columns",
    id: "1ZCDcBkfQf",
    description: "Menu to show and hide the columns of a list",
  },
  columnsSearch: {
    defaultMessage: "Show or hide…",
    id: "li5GT6DZOb",
    description: "Placeholder of the search in the menu to show and hide columns",
  },
  addField: {
    defaultMessage: "Add field",
    id: "yH43i0gKBb",
    description: "Button that adds a custom field to a list",
  },
  setField: {
    defaultMessage: "Set field",
    id: "Xt+OZ9JY0t",
    description: "Gives the selected jobs or projects a value of a custom field",
  },
  clearValue: {
    defaultMessage: "Clear",
    id: "07LVjvMkyC",
    description: "Removes the value of a custom field from the selected jobs or projects",
  },
  selectAll: {
    defaultMessage: "Select all",
    id: "ch2DleZWYq",
    description: "Checkbox that selects every row of a list",
  },
  selectNamed: {
    defaultMessage: "Select {name}",
    id: "P3h3hCr4hf",
    description: "Checkbox that selects one job or project",
  },
  noGroupValue: {
    defaultMessage: "No value for {name}",
    id: "+o9qBJrW6B",
    description:
      "Heading of the rows without a value for the custom field that a list is grouped by",
  },
  sortUp: {
    defaultMessage: "Sort ascending",
    id: "0bFVfxDgNZ",
    description: "Sorts a list by a custom field, smallest or first first",
  },
  sortDown: {
    defaultMessage: "Sort descending",
    id: "MFFnjhpaMZ",
    description: "Sorts a list by a custom field, largest or last first",
  },
  stopSorting: {
    defaultMessage: "Stop sorting",
    id: "DxxfkHIFHo",
    description: "Puts a list back in its usual order",
  },
  groupByThis: {
    defaultMessage: "Group by this field",
    id: "b2RO5+3s8i",
    description: "Groups a list by a custom field",
  },
  stopGrouping: {
    defaultMessage: "Stop grouping",
    id: "Y9is8UUGIl",
    description: "Shows a list without groups",
  },
  hideColumn: {
    defaultMessage: "Hide column",
    id: "xxFnB9b/i0",
    description: "Hides the column of a custom field",
  },
  editField: {
    defaultMessage: "Edit field",
    id: "I1b5Sp3QA2",
    description: "Opens the dialog to change a custom field",
  },
  deleteField: {
    defaultMessage: "Delete field",
    id: "UBqfCexWnk",
    description: "Asks to delete a custom field",
  },
});
