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

export const keysSectionMessages = defineMessages({
  tableLabel: {
    defaultMessage: "API keys",
    id: "YVP0SrEg8H",
    description: "Names the list of Hyperlab keys for screen readers",
  },
  create: {
    defaultMessage: "Create Hyperlab key",
    id: "gikJ2LjKeN",
    description: "Button and dialog title for creating a Hyperlab API key",
  },
  revoke: {
    defaultMessage: "Revoke",
    id: "Yc+TQAizSk",
    description: "Row action that revokes a Hyperlab API key",
  },
  revokeLabel: {
    defaultMessage: "Revoke {name}",
    id: "MFPkMfHiSv",
    description: "Accessible name of the row action that revokes a Hyperlab API key",
  },
  revokedToast: {
    defaultMessage: "{name} was revoked",
    id: "d3WD1htxx7",
    description: "Confirmation after revoking a Hyperlab API key",
  },
  columnName: {
    defaultMessage: "Name",
    id: "w33lPIqhCH",
    description: "API keys table column for the key name",
  },
  columnPrefix: {
    defaultMessage: "Prefix",
    id: "1VyQhc1q9g",
    description: "API keys table column for the visible start of a key",
  },
  columnCreated: {
    defaultMessage: "Created",
    id: "xlfYdYvcmg",
    description: "API keys table column for the date a key was created",
  },
  columnLastUsed: {
    defaultMessage: "Last used",
    id: "Oe6zRZGpkL",
    description: "API keys table column for the date a key was last used",
  },
  columnStatus: {
    defaultMessage: "Status",
    id: "ITOoOeubYp",
    description: "API keys table column for whether a key works",
  },
  columnActions: {
    defaultMessage: "Actions",
    id: "JVuOHQ3CQQ",
    description: "Accessible heading of the API keys table column with row actions",
  },
  intro: {
    defaultMessage: "These workspace keys let apps evaluate flags and select experiment variants.",
    id: "jiR4xEPw6F",
    description: "Introduction above the Hyperlab API keys table",
  },
  copyNote: {
    defaultMessage: "You can copy the full key only when you create it.",
    id: "mXXMr731lf",
    description: "Note below the Hyperlab API keys table",
  },
  guide: {
    defaultMessage: "Integration guide",
    id: "QNCKAEsuvT",
    description: "Link from Hyperlab API keys to the Hyperlab documentation",
  },
  emptyTitle: {
    defaultMessage: "No Hyperlab keys yet",
    id: "+vdXenYbnA",
    description: "Empty state title for Hyperlab API keys",
  },
  emptyDescription: {
    defaultMessage: "Create a key when an app is ready to read flags and experiments.",
    id: "UfIohvTnK4",
    description: "Empty state description for Hyperlab API keys for members who can create one",
  },
  emptyReadOnly: {
    defaultMessage: "An admin, localization manager or developer can create one.",
    id: "Z31HMariwl",
    description: "Empty state description for Hyperlab API keys for members who cannot create one",
  },
});
