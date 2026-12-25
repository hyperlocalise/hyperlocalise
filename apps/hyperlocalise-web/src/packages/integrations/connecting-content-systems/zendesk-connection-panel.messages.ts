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

export const zendeskConnectionPanelMessages = defineMessages({
  fetchFailed: {
    defaultMessage: "Couldn't load Zendesk connections.",
    id: "r2Aqo0AVfk",
    description: "Error when the list of Zendesk connections fails to load",
  },
  saveFailed: {
    defaultMessage: "Couldn't save the Zendesk connection.",
    id: "MdIhFExRO4",
    description: "Error when saving a Zendesk connection fails",
  },
  invalidPayload: {
    defaultMessage: "Check the subdomain. Enter it as in acme.zendesk.com.",
    id: "EHDDf0+xim",
    description: "Error when the subdomain of a new Zendesk connection cannot be read",
  },
  invalidCredentials: {
    defaultMessage: "Zendesk refused the identifier or secret. Check both and try again.",
    id: "LIy3iMD8h+",
    description: "Error when Zendesk refuses the OAuth client of a connection",
  },
  accountNotFound: {
    defaultMessage: "Zendesk has no account or help center at this subdomain.",
    id: "Cg/uMiQYhD",
    description: "Error when the subdomain of a Zendesk connection does not exist",
  },
  accessDenied: {
    defaultMessage:
      "Zendesk signed in but refused the help center. The OAuth client's admin needs access to it.",
    id: "1XfF8jw3KU",
    description: "Error when the OAuth client may not read the Zendesk help center",
  },
  alreadyConnected: {
    defaultMessage: "This help center is already connected.",
    id: "pz4PCSDSoL",
    description: "Error when a workspace connects the same Zendesk help center twice",
  },
  secretSuffix: {
    defaultMessage: "{address} · Secret {suffix}",
    id: "o6iDkIccDW",
    description:
      "Below the name of a Zendesk connection: the address of its help center and the last characters of its secret",
  },
  edit: {
    defaultMessage: "Edit",
    id: "vN4rmBmPgn",
    description: "Button that opens the form for an existing Zendesk connection",
  },
  editLabel: {
    defaultMessage: "Edit {name}",
    id: "/yqzgHW0ce",
    description: "Screen reader name of the button that edits a Zendesk connection",
  },
  disconnect: {
    defaultMessage: "Disconnect",
    id: "8IK0VOU340",
    description: "Button that removes a Zendesk connection",
  },
  disconnectLabel: {
    defaultMessage: "Disconnect {name}",
    id: "SzGDCwtT4H",
    description: "Screen reader name of the button that removes a Zendesk connection",
  },
  addConnection: {
    defaultMessage: "Add another help center",
    id: "e7AzBJ6EWv",
    description: "Button that opens the form for one more Zendesk connection",
  },
  clientHelp: {
    defaultMessage:
      "In Zendesk Admin Center, go to Apps and integrations → APIs → OAuth clients and add a client of the kind Confidential. Paste its identifier and secret here.",
    id: "1Sc/zKIyC4",
    description:
      "Tells a Zendesk admin where to create the OAuth client. The names are menu entries in Zendesk.",
  },
  displayNameLabel: {
    defaultMessage: "Name",
    id: "m6pCaK/oD/",
    description: "Label of the name of a Zendesk connection",
  },
  subdomainLabel: {
    defaultMessage: "Zendesk subdomain",
    id: "hZFs2QUx8t",
    description: "Label of the field for the subdomain of the Zendesk account",
  },
  subdomainHelp: {
    defaultMessage: "The first part of your account's address, such as acme in acme.zendesk.com.",
    id: "JVVdfGP4yf",
    description: "Help text of the field for the subdomain of the Zendesk account",
  },
  brandLabel: {
    defaultMessage: "Brand subdomain (optional)",
    id: "emFllxGrkg",
    description: "Label of the field for the subdomain of a brand in Zendesk",
  },
  brandHelp: {
    defaultMessage: "Fill this in when the help center belongs to a brand with its own subdomain.",
    id: "Cb+kIheq34",
    description: "Help text of the field for the subdomain of a brand in Zendesk",
  },
  clientIdLabel: {
    defaultMessage: "OAuth client identifier",
    id: "s4WIE/BYO+",
    description: "Label of the field for the identifier of the Zendesk OAuth client",
  },
  clientSecretLabel: {
    defaultMessage: "OAuth client secret",
    id: "qeJCF8FVfy",
    description: "Label of the field for the secret of the Zendesk OAuth client",
  },
  secretKeepHelp: {
    defaultMessage: "Leave empty to keep the saved secret.",
    id: "iuIUvW91cj",
    description: "Help text of the secret field when a Zendesk connection is edited",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "LmE36uP/Fl",
    description: "Button that closes the form of a Zendesk connection without saving",
  },
  save: {
    defaultMessage: "Save connection",
    id: "nBEM+U2cH2",
    description: "Button that checks and saves a Zendesk connection",
  },
  disconnectBody: {
    defaultMessage:
      "Automations stop translating its articles, and translations can't be saved to it. Translations that are already here and in Zendesk stay.",
    id: "cokiAI30rF",
    description: "What happens after a Zendesk connection is removed, in the question before it",
  },
  disconnectWarning: {
    defaultMessage: "To connect again, you need the OAuth client's identifier and secret.",
    id: "+utZOKZtti",
    description: "What people need to connect Zendesk again, in the question before it is removed",
  },
});
