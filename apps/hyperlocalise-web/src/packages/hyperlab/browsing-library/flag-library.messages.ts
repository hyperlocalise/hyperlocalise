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

export const flagLibraryMessages = defineMessages({
  tableLabel: {
    defaultMessage: "Flags",
    id: "dbXJa6Tjr+",
    description: "Names the list of flags for screen readers",
  },
  flagsEmptyTitle: {
    defaultMessage: "No flags yet",
    id: "eSoP3VgfaM",
    description: "Empty state title for the flags list",
  },
  flagsEmpty: {
    defaultMessage: "Create a flag for the headline, button, or checkout you want to try.",
    id: "vMMtDCVF4r",
    description: "Empty state for the flags list",
  },
  searchFlags: {
    defaultMessage: "Search flags",
    id: "yPY0lkuYMc",
    description: "Search field of the flag library",
  },
  columnUse: {
    defaultMessage: "Experiment or value",
    id: "TARFQaA+3U",
    description: "Flag library column for the experiments that use a flag, or its always-on value",
  },
  unassigned: {
    defaultMessage: "Unassigned",
    id: "zgFqWFQzeS",
    description: "Shown for an experiment flag that no experiment uses",
  },
  moreExperiments: {
    defaultMessage: "and {count, plural, one {# more experiment} other {# more experiments}}",
    id: "L+NZhgojid",
    description: "Shown after the first experiment that uses a flag",
  },
  noValue: {
    defaultMessage: "No value yet",
    id: "KZKkDQY5kN",
    description: "Shown for an always-on setting without a value",
  },
  flagCount: {
    defaultMessage: "{count, plural, one {# flag} other {# flags}}",
    id: "TnrljoJQAO",
    description: "Number of flags in the library",
  },
  manageKeys: {
    defaultMessage: "Manage Hyperlab API keys",
    id: "6GPx1JPJYH",
    description: "Link from the flag library to the Hyperlab API keys",
  },
});
