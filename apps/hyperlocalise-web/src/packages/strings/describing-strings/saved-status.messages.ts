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

export const savedStatusMessages = defineMessages({
  statusNeedsReview: {
    defaultMessage: "Needs review",
    id: "MD3nwHbObk",
    description: "Multilingual table status for a translation waiting for review",
  },
  statusDraft: {
    defaultMessage: "Draft",
    id: "XREzwTw5rY",
    description: "Multilingual table status for a draft translation",
  },
  statusRejected: {
    defaultMessage: "Rejected",
    id: "ghYkxOtbrK",
    description: "Multilingual table status for a rejected translation",
  },
  approved: {
    defaultMessage: "Approved",
    id: "FxqkXT7ENB",
    description: "Multilingual table approved label",
  },
});
