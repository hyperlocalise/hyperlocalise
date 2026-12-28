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

export const webflowConnectionPanelMessages = defineMessages({
  fetchConnectionsFailed: {
    id: "EFnnHfrGBY",
    defaultMessage: "Couldn't load Webflow connections.",
    description: "Error toast when loading Webflow connections fails.",
  },
  saveFailed: {
    id: "cMDUoCpLgo",
    defaultMessage: "Couldn't save the Webflow connection.",
    description: "Error toast when saving the Webflow connection fails.",
  },
  saveLimitReached: {
    defaultMessage:
      "Your plan's integration limit is reached. Remove another integration or change the plan to connect Webflow.",
    id: "8vp25bzpIB",
    description:
      "Error toast when saving the Webflow connection fails because the workspace integration limit is reached.",
  },
  discoverFailed: {
    id: "s/rrHUJcb6",
    defaultMessage: "Couldn't find Webflow sites for this token.",
    description: "Error toast when Webflow site discovery fails.",
  },
  tokenRejected: {
    id: "G4hygQ2S9D",
    defaultMessage:
      "Webflow rejected the token. It may be wrong or expired. Create a new site token in Webflow, then test it here.",
    description:
      "Error under the site token field when Webflow answers that the token is not valid.",
  },
  noSites: {
    id: "DRHDmve4nE",
    defaultMessage:
      "Webflow returned no site for this token. Check that the token has the sites:read permission, then test it again.",
    description: "Error under the site token field when the token gives access to no Webflow site.",
  },
  displayNameLabel: {
    id: "RL75YfYQnw",
    defaultMessage: "Display name",
    description: "Label for the Webflow connection display name field.",
  },
  siteTokenLabel: {
    id: "euFZGdCjO7",
    defaultMessage: "Site API token",
    description: "Label for the Webflow site API token field.",
  },
  siteTokenDescription: {
    id: "G2B8B5FmrH",
    defaultMessage:
      "Create a site token in Webflow (Site settings → Apps & integrations → API access) with sites:read and cms:read. Add cms:write and components:read for push writeback.",
    description: "Help text explaining which Webflow API scopes the site token needs.",
  },
  siteLabel: {
    id: "MPyG43fCju",
    defaultMessage: "Site",
    description: "Label for the Webflow site picker.",
  },
  collectionsLabel: {
    id: "iR67ESPjLG",
    defaultMessage: "Collections",
    description: "Label for the Webflow collections multi-select.",
  },
  saveConnection: {
    id: "0ffRz2AzJV",
    defaultMessage: "Save connection",
    description: "Button that saves the Webflow connection.",
  },
  disconnect: {
    id: "nYssE5uByl",
    defaultMessage: "Disconnect",
    description: "Button that removes the Webflow connection.",
  },
  testDiscover: {
    id: "oYHNmKX1YV",
    defaultMessage: "Test token",
    description: "Button that validates the site token and discovers Webflow sites.",
  },
  showToken: {
    defaultMessage: "Show token",
    id: "ODjRZDfbin",
    description:
      "Screen reader name of the icon button that reveals the hidden Webflow site API token.",
  },
  hideToken: {
    defaultMessage: "Hide token",
    id: "rsO4uCZ3Kf",
    description:
      "Screen reader name of the icon button that masks the visible Webflow site API token.",
  },
  maskedToken: {
    defaultMessage: "Token {suffix}",
    id: "ySDyvAU/er",
    description: "Shows which Webflow token is saved. {suffix} is a masked ending such as …wxyz.",
  },
  siteTokenKeepPlaceholder: {
    defaultMessage: "Leave blank to keep current token",
    id: "wmJ0ACposq",
    description: "Placeholder of the Webflow site API token field when a token is already saved",
  },
  selectSite: {
    defaultMessage: "Select site",
    id: "TA91imOOQY",
    description: "Placeholder of the dropdown that picks a Webflow site",
  },
  disconnectBody: {
    defaultMessage:
      "Automations stop translating its content, and translations can't be saved to it. Translations that are already here and in Webflow stay.",
    id: "4SOJnUy8ru",
    description: "What happens after a Webflow connection is removed, in the question before it",
  },
  disconnectWarning: {
    defaultMessage: "To connect again, you need a site token.",
    id: "hE99F5L/I1",
    description: "What people need to connect Webflow again, in the question before it is removed",
  },
});
