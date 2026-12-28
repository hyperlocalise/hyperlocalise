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

export const projectFileCatApiMessages = defineMessages({
  failedToLoadQueue: {
    defaultMessage: "Couldn't load the Content Editor queue",
    id: "0aIoGUUlU0",
    description: "Fallback error when the project file Content Editor queue request fails",
  },
  failedToLoadSegmentComments: {
    defaultMessage: "Couldn't load string comments",
    id: "37U+cw7hOS",
    description: "Fallback error when loading CAT segment comments fails",
  },
  failedToLoadSegmentTranslation: {
    defaultMessage: "Couldn't load the string translation",
    id: "X2Ly+a0ud6",
    description: "Fallback error when loading a CAT segment target translation fails",
  },
  failedToExportQueue: {
    defaultMessage: "Couldn't download the filtered view",
    id: "7IGb+A6WDi",
    description: "Fallback error when downloading the filtered CAT queue export fails",
  },
  filteredExportEmpty: {
    defaultMessage: "There are no strings to export with these filters.",
    id: "8NldirI4Bp",
    description: "Error when a filtered Content Editor export has no matching segments",
  },
  filteredExportIncomplete: {
    defaultMessage: "Couldn't download every string",
    id: "1TKeyUzUP3",
    description:
      "Above the string list, when a download holds only the first strings. How many, and how to get the rest, follows",
  },
  filteredExportTruncated: {
    defaultMessage:
      "Only the first {count, plural, one {# string is} other {# strings are}} in the file. Filter the list to download the rest.",
    id: "HpHsqDIX2B",
    description:
      "Warning after a filtered Content Editor download, when more strings match than one file can hold",
  },
});
