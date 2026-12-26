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

export const issueGroupedListMessages = defineMessages({
  loadingAria: {
    defaultMessage: "Loading queries",
    id: "9jPQXx40NP",
    description: "Accessible label while the grouped issue list is loading",
  },
  rowSelectAria: {
    defaultMessage: "Select query {title}",
    id: "OlsraxmfKn",
    description: "Accessible label for selecting an issue row for bulk actions",
  },
  loadMore: {
    defaultMessage: "Load more",
    id: "0h2AsWZyeE",
    description: "Button at the end of an issue list that loads the next issues",
  },
  loadingMore: {
    defaultMessage: "Loading…",
    id: "t+U4gZ1jHN",
    description:
      "Label of the load more button at the end of an issue list while the next issues load",
  },
});
