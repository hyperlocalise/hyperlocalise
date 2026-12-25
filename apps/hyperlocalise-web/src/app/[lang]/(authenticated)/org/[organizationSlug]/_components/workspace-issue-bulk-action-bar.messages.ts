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

export const workspaceIssueBulkActionBarMessages = defineMessages({
  bulkUpdated: {
    defaultMessage: "{count, plural, one {# query updated} other {# queries updated}}",
    id: "FiEVrsVAC2",
    description: "In the bar for selected queries, after a bulk change: how many it changed",
  },
  bulkSkipped: {
    defaultMessage:
      "{count, plural, one {# query couldn't take this change and is still selected} other {# queries couldn't take this change and are still selected}}",
    id: "RbdHBpZqg4",
    description: "In the bar for selected queries, after a bulk change that some of them refused",
  },
  bulkStopped: {
    defaultMessage:
      "{count, plural, one {Stopped. # query was changed. The rest are still selected.} other {Stopped. # queries were changed. The rest are still selected.}}",
    id: "EFJA6eB5xF",
    description: "In the bar for selected queries, after the person stops a bulk change part way",
  },
  bulkFailed: {
    defaultMessage: "Couldn't update the selected queries",
    id: "BsV/yYYnSx",
    description: "In the bar for selected queries, when a request for a bulk change failed",
  },
});
