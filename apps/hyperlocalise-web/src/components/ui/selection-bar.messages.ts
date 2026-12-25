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

export const selectionBarMessages = defineMessages({
  label: {
    defaultMessage: "Actions for selected rows",
    id: "Ynf49bIdw+",
    description: "Accessible name of the bar with actions for the rows selected in a list",
  },
  selected: {
    defaultMessage: "{count, plural, one {# selected} other {# selected}}",
    id: "1Bf8DeHRFx",
    description: "In the bar for selected rows: how many rows are selected",
  },
  announcement: {
    defaultMessage: "{count, plural, one {# row selected} other {# rows selected}}",
    id: "tpPAcw/H8s",
    description: "Read out by screen readers when the number of selected rows changes",
  },
  selectAll: {
    defaultMessage: "{total, plural, one {Select all #} other {Select all #}}",
    id: "VcZheFXidi",
    description: "In the bar for selected rows: selects every row in the list",
  },
  selectAllOnPage: {
    defaultMessage:
      "{total, plural, one {Select # on this page} other {Select all # on this page}}",
    id: "UOYVjFGll4",
    description: "In the bar for selected rows: selects every row on this page of a longer list",
  },
  selectAllLoaded: {
    defaultMessage: "{total, plural, one {Select # loaded} other {Select all # loaded}}",
    id: "y1C2SgVloj",
    description:
      "In the bar for selected rows: selects every row loaded so far, while the list can load more",
  },
  dismissResult: {
    defaultMessage: "Dismiss",
    id: "2PKiI6ZM02",
    description:
      "In the bar for selected rows: closes the message that says what a bulk action changed and why some rows stayed as they were",
  },
  toggleAll: {
    defaultMessage: "Select all rows",
    id: "lULT9YdN0G",
    description: "Accessible name of the checkbox in the bar for selected rows",
  },
  clear: {
    defaultMessage: "Clear",
    id: "+Bi4v9L1e7",
    description: "In the bar for selected rows: unselects every row",
  },
  clearSelection: {
    defaultMessage: "Clear selection",
    id: "rI+d0zCNek",
    description:
      "Accessible name of the Clear button in the bar for selected rows, and its name in the list of keyboard shortcuts",
  },
  shortcuts: {
    defaultMessage: "Selected rows",
    id: "Rip7pqxGY+",
    description: "Heading in the list of keyboard shortcuts, for a list with selected rows",
  },
  selectRange: {
    defaultMessage: "Select or clear every row in between",
    id: "Z3ao0Qc7uq",
    description:
      "In the list of keyboard shortcuts: what clicking a checkbox while holding Shift does",
  },
});
