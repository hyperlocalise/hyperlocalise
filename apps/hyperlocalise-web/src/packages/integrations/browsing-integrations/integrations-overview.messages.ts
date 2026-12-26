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
"use client";

import { defineMessages } from "react-intl";

export const integrationsOverviewMessages = defineMessages({
  pageTitle: {
    defaultMessage: "Integrations",
    id: "9glYgHRgqB",
    description: "Integrations page heading",
  },
  pageDescription: {
    defaultMessage:
      "Bring in content and send translations back with the tools your team already uses.",
    id: "jZfYk830/C",
    description: "Under the heading of the Integrations page",
  },
  search: {
    defaultMessage: "Search integrations",
    id: "hTZb2nfzED",
    description: "Label and placeholder of the search field on the Integrations page",
  },
  inUse: {
    defaultMessage: "In use",
    id: "iCTSYUShtQ",
    description: "Heading above the connected products on the Integrations page",
  },
  nothingInUse: {
    defaultMessage: "Nothing is connected yet. Connect a tool below to bring in its content.",
    id: "vUSz8MWNIo",
    description: "Shown on the Integrations page when no product is connected",
  },
  workspaceConnectionsHidden: {
    defaultMessage:
      "You haven't connected a tool with your own account. Admins, localization managers and developers can see what the workspace has connected.",
    id: "1SIn/RZbF7",
    description:
      "Shown on the Integrations page in place of the connected products, to people who may not see the workspace's connections",
  },
  comingSoon: {
    defaultMessage: "Coming soon",
    id: "mvvHPzvDC/",
    description:
      "Heading above the products that people can't connect yet, on the Integrations page",
  },
  noMatch: {
    defaultMessage: "No integration matches “{search}”",
    id: "ouj0BD95ns",
    description: "Shown on the Integrations page when the search finds no product",
  },
  clearSearch: {
    defaultMessage: "Clear search",
    id: "/AFXZQJcAE",
    description: "Button that empties the search on the Integrations page",
  },
});
