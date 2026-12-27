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

export const tableColumnsMessages = defineMessages({
  columnMenu: {
    defaultMessage: "{name} column",
    id: "kWLDEGlc21",
    description:
      "Accessible name of the button in a table heading that opens the actions for its column",
  },
  textUp: {
    defaultMessage: "A to Z",
    id: "KqHosQonQV",
    description: "In the menu of a table column: sorts words",
  },
  textDown: {
    defaultMessage: "Z to A",
    id: "p4AnJE6eZs",
    description: "In the menu of a table column: sorts words the other way round",
  },
  numberUp: {
    defaultMessage: "Smallest first",
    id: "Iy/Vh6Bu60",
    description: "In the menu of a table column with numbers: sorts them",
  },
  numberDown: {
    defaultMessage: "Largest first",
    id: "EFnekxFONP",
    description: "In the menu of a table column with numbers: sorts them",
  },
  dateUp: {
    defaultMessage: "Earliest first",
    id: "vS8nMq3DeM",
    description: "In the menu of a table column with dates: sorts them",
  },
  dateDown: {
    defaultMessage: "Latest first",
    id: "hLbg6jfrlr",
    description: "In the menu of a table column with dates: sorts them",
  },
  statusUp: {
    defaultMessage: "Needs work first",
    id: "d2o7Gco1oO",
    description:
      "In the menu of a table column with statuses: sorts what failed or waits for someone first",
  },
  statusDown: {
    defaultMessage: "Finished first",
    id: "4S1gy9Or8f",
    description: "In the menu of a table column with statuses: sorts what is done first",
  },
  choiceUp: {
    defaultMessage: "First choice first",
    id: "ASqilTWGoY",
    description:
      "In the menu of a table column with choices, such as a list of clients: sorts them in the order the choices have",
  },
  choiceDown: {
    defaultMessage: "Last choice first",
    id: "yIkuV+AG2Y",
    description:
      "In the menu of a table column with choices, such as a list of clients: sorts them in the opposite order",
  },
  yesNoUp: {
    defaultMessage: "Not ticked first",
    id: "uYtsfYWN34",
    description: "In the menu of a table column with ticks: sorts what isn't ticked first",
  },
  yesNoDown: {
    defaultMessage: "Ticked first",
    id: "ZQQeq7mFCK",
    description: "In the menu of a table column with ticks: sorts what is ticked first",
  },
  fit: {
    defaultMessage: "Fit to content",
    id: "HvTLGjaEfu",
    description: "In the menu of a table column: makes it as wide as its longest value",
  },
  moveBack: {
    defaultMessage: "Move back",
    id: "YSLzWTHLmK",
    description: "In the menu of a table column: moves it one place towards the start",
  },
  moveForward: {
    defaultMessage: "Move forward",
    id: "W2wtap1YLY",
    description: "In the menu of a table column: moves it one place towards the end",
  },
  hide: {
    defaultMessage: "Hide column",
    id: "lSoYlme05C",
    description: "In the menu of a table column: hides it from the table",
  },
  resized: {
    defaultMessage: "{name}, {width, number} pixels wide",
    id: "EXYB6I7Gij",
    description: "Read out by screen readers when a table column is resized",
  },
  moved: {
    defaultMessage: "{name}, column {position, number} of {total, number}",
    id: "Ok0BtNfJmJ",
    description: "Read out by screen readers when a table column is moved",
  },
  hiddenColumn: {
    defaultMessage: "{name} hidden",
    id: "FdpPOINjul",
    description: "Read out by screen readers when a table column is hidden",
  },
  columns: {
    defaultMessage: "Columns",
    id: "+HVg7TeGHr",
    description:
      "Button above a list, and the heading in its menu, for choosing the row size and which columns to show",
  },
  rowSize: {
    defaultMessage: "Row size in every list",
    id: "t9cVvth4qE",
    description: "Heading in the Columns menu above a list. The choice counts for all lists",
  },
  compact: {
    defaultMessage: "Compact, one line",
    id: "tgX+yAMm1U",
    description: "In the Columns menu above a list: low rows with everything on one line",
  },
  comfortable: {
    defaultMessage: "Comfortable, two lines",
    id: "5LGi6zcX8R",
    description: "In the Columns menu above a list: taller rows with a second line under the name",
  },
  reset: {
    defaultMessage: "Reset columns",
    id: "VB8MBNJXPP",
    description:
      "In the Columns menu above a list: goes back to the usual order, widths and columns",
  },
});
