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

export const termUsageStatusMessages = defineMessages({
  statusPreferred: {
    defaultMessage: "Preferred",
    id: "QAbTTwWytT",
    description: "Term status: the term to use in translations",
  },
  statusAdmitted: {
    defaultMessage: "Admitted",
    id: "Xur3wbqBQi",
    description: "Term status: an accepted alternative to the preferred term",
  },
  statusDeprecated: {
    defaultMessage: "Deprecated",
    id: "USYSnPPye/",
    description: "Term status: a term that should no longer be used",
  },
  statusForbidden: {
    defaultMessage: "Forbidden",
    id: "6E93GLufBJ",
    description: "Term status: a term that must not appear in translations",
  },
});
