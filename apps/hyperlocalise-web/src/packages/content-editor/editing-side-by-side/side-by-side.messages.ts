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

export const sideBySideMessages = defineMessages({
  noTranslation: {
    defaultMessage: "No translation yet",
    id: "2JTdlEzKQS",
    description: "Placeholder shown in a locked side-by-side row that has no translation",
  },
  segmentNumberColumn: {
    defaultMessage: "Segment number",
    id: "LuhXF4FQ5O",
    description:
      "Screen reader name of the # column heading, which shows each segment's number in side-by-side CAT view",
  },
  statusColumn: {
    defaultMessage: "Status",
    id: "02MXJJxV6e",
    description: "Column heading for segment status in side-by-side CAT view",
  },
  matchColumn: {
    defaultMessage: "Match",
    id: "mNyCPVMVmd",
    description:
      "Column heading for each string's best translation memory match percentage in side-by-side CAT view",
  },
  screenshotColumn: {
    defaultMessage: "Screenshot",
    id: "IuYtu9qool",
    description: "Column heading, for screen readers, of each string's small screenshot",
  },
  sourceColumn: {
    defaultMessage: "Source",
    id: "fD0M5CBs5I",
    description: "Column heading for source strings in side-by-side CAT view",
  },
  stringCount: {
    defaultMessage: "{count, plural, one {# string} other {# strings}}",
    id: "mV5y3xzAdJ",
    description: "Number of strings in the current file, shown next to the file name",
  },
  previousString: {
    defaultMessage: "Previous string",
    id: "kXSIqlVgAT",
    description: "Pager button that focuses the previous string in side-by-side CAT view",
  },
  nextString: {
    defaultMessage: "Next string",
    id: "c7wP+cCtlF",
    description: "Pager button that focuses the next string in side-by-side CAT view",
  },
  translationColumn: {
    defaultMessage: "Translation",
    id: "uuXWiAkNhO",
    description: "Column heading for translations in side-by-side CAT view",
  },
  segmentPosition: {
    defaultMessage: "{position} / {total}",
    id: "gLK1qAKU2c",
    description: "Current segment position in side-by-side CAT view footer",
  },
  clickToLocalizeImage: {
    defaultMessage: "Click to localize image",
    id: "Ga0sjgCRoD",
    description: "Placeholder when a side-by-side image row has no localized image yet",
  },
  clickToLocalizeVideo: {
    defaultMessage: "Click to localize video",
    id: "mz+/0gx1Ho",
    description: "Placeholder when a side-by-side video row has no localized video yet",
  },
});
