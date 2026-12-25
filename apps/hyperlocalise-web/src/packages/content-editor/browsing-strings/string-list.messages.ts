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

export const stringListMessages = defineMessages({
  queueTitle: {
    defaultMessage: "Queue",
    id: "EUZbcVhX5v",
    description: "Heading for the CAT segment queue panel",
  },
  loadingSegmentsAria: {
    defaultMessage: "Loading segments",
    id: "XUGFGcmuvI",
    description: "Accessible label while the CAT segment queue skeleton is shown",
  },

  paginationSummary: {
    defaultMessage: "{count, plural, one {# loaded} other {# loaded}}{more}",
    id: "s+9kMIBKb0",
    description: "Infinite-scroll summary for loaded CAT queue segments",
  },
  loadMore: {
    defaultMessage: "Load more",
    id: "4mrug10+v6",
    description: "Button label to load more CAT queue segments",
  },
  unsavedChangesAria: {
    defaultMessage: "Unsaved changes",
    id: "CHs2ugz7iN",
    description: "Accessible label for queue row indicator when a segment has unsaved edits",
  },
});
