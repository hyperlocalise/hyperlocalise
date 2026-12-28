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

export const reportSectionMessages = defineMessages({
  loadFailed: {
    id: "qe1BXDJ/y3",
    defaultMessage: "Couldn't load this report.",
    description: "Error shown when a section of the Reports page fails to load",
  },
  refreshFailed: {
    id: "IM65+Fn8Lw",
    defaultMessage: "Couldn't refresh these figures, so they may be out of date.",
    description: "Warning above figures on the Reports page when reloading them fails",
  },
  reportsBusy: {
    id: "xk6Ug/3teq",
    defaultMessage: "Reports is busy. Try again in a moment.",
    description: "Error shown when a section of the Reports page waited too long for its turn",
  },
  reportTooSlow: {
    id: "WoSyZZEH6N",
    defaultMessage: "This took too long to load. Try again, or narrow the report's filters.",
    description: "Error shown when a section of the Reports page took too long to read",
  },
  downloadFailed: {
    id: "2XD4nAvE+b",
    defaultMessage: "Couldn't download this.",
    description: "Error shown when a CSV download from the Reports page fails",
  },
  retry: {
    id: "yeQSCFltFQ",
    defaultMessage: "Try again",
    description: "Button that loads a failed Reports section again",
  },
  downloadCsv: {
    id: "nWSKQmdY9E",
    defaultMessage: "Download CSV",
    description: "Button that downloads a table as a CSV file",
  },
  previousPage: {
    id: "T538d2j6a5",
    defaultMessage: "Previous",
    description: "Button that shows the previous page of a table",
  },
  nextPage: {
    id: "Z05+60ddaD",
    defaultMessage: "Next",
    description: "Button that shows the next page of a table",
  },
  showingRows: {
    id: "WGbCyzb3ld",
    defaultMessage: "Showing {from}–{to} of {total}",
    description: "Which rows of a paged table are shown",
  },
  noData: {
    id: "eUDoVLjbvv",
    defaultMessage: "Nothing was recorded for these filters.",
    description: "Shown when a report has no rows",
  },
  noDataTitle: {
    id: "BeHj7U26Ab",
    defaultMessage: "No data",
    description: "Title shown when a report has no rows",
  },
  total: {
    id: "QZCevy1gP1",
    defaultMessage: "Total",
    description: "Label of a table's total row",
  },
  notCounted: {
    id: "AnOJcVyMRA",
    defaultMessage:
      "{count, plural, one {# string} other {# strings}} couldn't be counted, so they are left out.",
    description: "Note under a table when some strings' words or characters could not be counted",
  },
  charactersNote: {
    id: "i7u8SkwkJO",
    defaultMessage:
      "Characters suit languages written without spaces, such as Chinese and Japanese.",
    description: "Note added when counting characters",
  },
});
