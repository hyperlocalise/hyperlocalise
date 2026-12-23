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
  trigger: {
    defaultMessage: "{name}: {value}",
    id: "emKvH4fI5v",
    description:
      "Accessible name of a field that opens a list to change it, for example Status: Open",
  },
  loading: {
    defaultMessage: "Loading…",
    id: "03OWa7+t1V",
    description: "Shown in a field's list while its options load",
  },
  empty: {
    defaultMessage: "No matches",
    id: "fYLUmgUrdD",
    description: "Shown in a field's list when the search finds nothing",
  },
});
