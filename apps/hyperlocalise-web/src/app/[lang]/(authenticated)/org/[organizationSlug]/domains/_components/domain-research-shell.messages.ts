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

export const domainResearchShellMessages = defineMessages({
  editLocales: {
    defaultMessage: "Edit languages",
    id: "3LWxjz3bsY",
    description: "Manage domain locales from research",
  },
  noLocalesTitle: {
    defaultMessage: "No research languages yet",
    id: "KZD01S5l0i",
    description: "Title when a verified domain has no saved research locales",
  },
  noLocalesDescription: {
    defaultMessage: "This domain has no research languages.",
    id: "ANnHXTIN8R",
    description: "Explanation when a verified domain has no saved research locales",
  },
  loading: {
    defaultMessage: "Loading domain research…",
    id: "x0FiVbjynu",
    description: "Loading state for a live linked domain research page",
  },
  loadError: {
    defaultMessage: "Couldn't load domain research.",
    id: "kTtxd1f7uo",
    description: "Error state when live domain research fails to load",
  },
});
