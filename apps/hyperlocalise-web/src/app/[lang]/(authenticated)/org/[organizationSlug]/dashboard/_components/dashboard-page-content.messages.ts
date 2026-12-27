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

export const dashboardPageContentMessages = defineMessages({
  featureUnavailable: {
    defaultMessage: "This feature is not available for your workspace yet.",
    id: "0GW7ilY3Dj",
    description: "Toast when a user is redirected because a workspace feature is unavailable",
  },
  tryAgain: {
    defaultMessage: "Try again in a moment.",
    id: "Cx1KeWS6mg",
    description: "Reason under an error on a failed job's row when the service gave no reason",
  },
  failureChanged: {
    defaultMessage: "This job changed in the meantime. Reload the page to see how it is now.",
    id: "Kq+AGAqtW9",
    description:
      "Reason under an error when a failed job can't be dismissed because it was retried or deleted, or the person may no longer change it",
  },
});
