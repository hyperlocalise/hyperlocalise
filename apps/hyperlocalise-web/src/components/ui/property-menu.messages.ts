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

export const propertyMenuMessages = defineMessages({
  name: {
    defaultMessage: "{name}:",
    id: "FHNbAQ2iWB",
    description:
      "Read out before the value of a field that opens a list to change it, for example Status: Open",
  },
  loading: {
    defaultMessage: "Loading…",
    id: "03OWa7+t1V",
    description: "Shown in a field's list while its options load",
  },
  selectAll: {
    defaultMessage: "Select all",
    id: "vhzI+MY+f5",
    description: "First row of a field's list that holds several values: chooses all of them",
  },
  clear: {
    defaultMessage: "Clear",
    id: "K4ac7bXLpa",
    description: "Row at the top of a field's list that holds several values: chooses none of them",
  },
  empty: {
    defaultMessage: "No matches",
    id: "fYLUmgUrdD",
    description: "Shown in a field's list when the search finds nothing",
  },
});
