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

export const projectFilesHeaderMessages = defineMessages({
  loading: {
    defaultMessage: "Loading files…",
    id: "l3no2eM157",
    description: "Title above the project's files while they load",
  },
  fileCount: {
    defaultMessage: "{count, plural, one {# file} other {# files}}",
    id: "33h6LWiVo9",
    description: "Count of project files shown in the tree panel header",
  },
  fileCountMore: {
    defaultMessage: "{count, plural, one {#+ file} other {#+ files}}",
    id: "FKtF++TJXJ",
    description: "Count when more project files are available beyond the loaded page",
  },
  left: {
    defaultMessage:
      "{count, plural, one {<n>#</n> <l>string left</l>} other {<n>#</n> <l>strings left</l>}}",
    id: "WDmg590ri1",
    description:
      "How many strings of all the project's files are still to translate, above the list",
  },
  toReview: {
    defaultMessage:
      "{count, plural, one {<n>#</n> <l>to review</l>} other {<n>#</n> <l>to review</l>}}",
    id: "eqwMxfsN2q",
    description:
      "How many translated strings of all the project's files wait for approval, above the list",
  },
  approved: {
    defaultMessage:
      "{count, plural, one {<n>#</n> <l>approved</l>} other {<n>#</n> <l>approved</l>}}",
    id: "XYnD0DVYXq",
    description: "How many strings of all the project's files are approved, above the list",
  },
});
