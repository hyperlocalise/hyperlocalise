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

export const exportMemoryDialogMessages = defineMessages({
  exportTitle: {
    defaultMessage: "Export translation memory",
    id: "NiKahdIm+v",
    description: "Title for the translation memory TMX export dialog",
  },
  exportDescription: {
    defaultMessage:
      "Download the full memory, or limit the file to one source and target language pair. Choose a file format and the details to include.",
    id: "8NBYDa2QuI",
    description: "Description for the translation memory export dialog",
  },
  exportDownload: {
    defaultMessage: "Download",
    id: "loEDrbkn4I",
    description: "Button that exports a translation memory with the options that are chosen",
  },
  exportLocalesLabel: {
    defaultMessage: "Languages",
    id: "RD7MuzumkK",
    description: "Label for the locales a translation memory export includes: all, or one pair",
  },
  exportLocalesAll: {
    defaultMessage: "All languages",
    id: "8QMctZypU3",
    description: "Export option: include every locale of the translation memory",
  },
  exportLocalesTo: {
    defaultMessage: "to",
    id: "AQn6Sd7JW0",
    description:
      "Stands between the source locale and the target locale of an export, as in English to French",
  },
  exportFailed: {
    defaultMessage: "Couldn't export the translation memory",
    id: "wEgzPUTkQH",
    description: "Fallback error when translation memory export fails",
  },
  exportReviewStatusLabel: {
    defaultMessage: "Entries",
    id: "eDsiCWv81q",
    description: "Label for choosing which review statuses a translation memory export includes",
  },
  exportReviewStatusApproved: {
    defaultMessage: "Approved only",
    id: "FhXtHoxazd",
    description: "Export option: include only approved translation memory entries",
  },
  exportReviewStatusAll: {
    defaultMessage: "All, with status",
    id: "qOJ6NsW/tv",
    description:
      "Export option: include entries of every review status and record each status in the file",
  },
  exportEstimate: {
    defaultMessage: "About {count, plural, one {# entry} other {# entries}}",
    id: "29/LHoYW6p",
    description: "Estimated size of a translation memory export with the options that are chosen",
  },
  exportEstimateLoading: {
    defaultMessage: "Counting entries...",
    id: "E8S6gbcNrb",
    description: "Status while the translation memory export dialog counts entries",
  },
  exportEstimateFailed: {
    defaultMessage: "The entry count is not available. You can still export.",
    id: "OkPsHwY0TV",
    description: "Shown when the translation memory export dialog cannot count entries",
  },
  sourceLocaleLabel: {
    defaultMessage: "Source language",
    id: "0NLyBwLt56",
    description: "Label for the optional TMX export source locale",
  },
  targetLocaleLabel: {
    defaultMessage: "Target language",
    id: "k5W9E3mr1z",
    description: "Label for the optional TMX export target locale",
  },
});
