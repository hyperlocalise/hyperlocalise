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

export const sampleStringsMessages = defineMessages({
  show: {
    defaultMessage: "Show",
    id: "Lt1VoeS/ki",
    description: "Names the choice of which strings to list",
  },
  withErrors: {
    defaultMessage: "With errors",
    id: "Zu4zLHnqjQ",
    description: "Choice: only the strings of a quality sample that have errors",
  },
  all: {
    defaultMessage: "All",
    id: "UlOu8srHeQ",
    description: "Choice: every string of a quality sample",
  },
  random: {
    defaultMessage: "Random, in the score",
    id: "YEYAUJKK+u",
    description: "Heading of the strings that chance picked for a quality sample",
  },
  risky: {
    defaultMessage: "Risky, not in the score",
    id: "eQo1eTUGt7",
    description: "Heading of the strings with a low AI estimate in a quality sample",
  },
  noErrors: {
    defaultMessage: "No string of this sample has an error.",
    id: "ELFujD6meh",
    description: "Shown instead of the list when the reviewer marked nothing",
  },
  notChecked: {
    defaultMessage: "Not checked",
    id: "parNA7b3oA",
    description: "Status of a string of a quality sample that nobody looked at",
  },
  showMore: {
    defaultMessage: "Show {count, number} more",
    id: "1F9UU5STLP",
    description: "Button under a long list of strings",
  },
});
