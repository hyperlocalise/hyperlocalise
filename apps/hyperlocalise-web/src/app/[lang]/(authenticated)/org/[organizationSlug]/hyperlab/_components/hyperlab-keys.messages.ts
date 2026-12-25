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

export const hyperlabKeysMessages = defineMessages({
  namePlaceholder: {
    defaultMessage: "Key name, such as Production website",
    id: "UTArRNbiNn",
    description: "Placeholder of the name of a new Hyperlab key",
  },
  nameMissing: {
    defaultMessage: "Enter a key name.",
    id: "nwg6vd5r2U",
    description: "Error under the name of a new Hyperlab key",
  },
  createFailedTitle: {
    defaultMessage: "Couldn't create the key",
    id: "T97fAH7jGp",
    description: "Title of the failure when a Hyperlab key could not be created",
  },
  createFailed: {
    defaultMessage: "Check your connection and try again.",
    id: "BwXKV0hdVR",
    description: "Why a Hyperlab key could not be created, when the server did not answer",
  },
  revealTitle: {
    defaultMessage: "Hyperlab key created",
    id: "GdPILL48VI",
    description: "Title of the dialog that shows a new Hyperlab key once",
  },
  revokeFailedTitle: {
    defaultMessage: "Couldn't revoke the key",
    id: "MjG4kOwS0p",
    description: "Title of the failure when a Hyperlab key could not be revoked",
  },
  create: {
    defaultMessage: "Create Hyperlab key",
    id: "gikJ2LjKeN",
    description: "Button and dialog title for creating a Hyperlab API key",
  },
  createDescription: {
    defaultMessage:
      "Use this key to evaluate flags and retrieve experiment variants for this workspace.",
    id: "IZ3IjOeDyn",
    description: "Description in the dialog for creating a Hyperlab API key",
  },
  nameLabel: {
    defaultMessage: "Key name",
    id: "WVFwDcgePy",
    description: "Label for the Hyperlab API key name field",
  },
  createSubmit: {
    defaultMessage: "Create key",
    id: "XjnJesOefX",
    description: "Submit button in the dialog for creating a Hyperlab API key",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "7aNVFHioas",
    description: "Cancel button in Hyperlab API key dialogs",
  },
  copy: {
    defaultMessage: "Copy key",
    id: "ug9aljRAcQ",
    description: "Button that copies a new Hyperlab API key",
  },
  revealNote: {
    defaultMessage: "The key list will show only the prefix {prefix}.",
    id: "mokxNAJ4Vv",
    description: "Explains what stays visible after the Hyperlab API key dialog closes",
  },
  dismissDescription: {
    defaultMessage:
      "You cannot see this key again. If you lose it, create a replacement, switch your app to it, then revoke {name}.",
    id: "Tw2NGhhKsD",
    description: "Explains how to replace a Hyperlab API key that was not copied",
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
  revokeTitle: {
    defaultMessage: "Revoke {name}?",
    id: "fDR1uVdY0N",
    description: "Dialog title for revoking a Hyperlab API key",
  },
  revokeDescription: {
    defaultMessage:
      "Apps using this key will lose access to Hyperlab as soon as it is revoked. This cannot be undone.",
    id: "I8OQoJ8GiL",
    description: "Explains what revoking a Hyperlab API key does",
  },
  revokeAdvice: {
    defaultMessage: "To avoid an interruption, switch your app to a replacement key first.",
    id: "OXEFOVtWZB",
    description: "Advice before revoking a Hyperlab API key",
  },
  revokeConfirm: {
    defaultMessage: "Revoke key",
    id: "GZ3dJG1MT2",
    description: "Confirms revoking a Hyperlab API key",
  },
  revokeFailedDescription: {
    defaultMessage: "Apps can still use this key. Try again.",
    id: "9fqg+dbmtG",
    description: "Error description when revoking a Hyperlab API key failed",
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
  columnType: {
    defaultMessage: "Type",
    id: "NXS8kUifgY",
    description: "API keys table column for the kind of key",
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
  neverUsed: {
    defaultMessage: "Never",
    id: "gSpN76BPRl",
    description: "Shown when a Hyperlab API key was never used",
  },
  statusActive: {
    defaultMessage: "Active",
    id: "4fTuXIixQc",
    description: "Status of an API key that works",
  },
  statusRevoked: {
    defaultMessage: "Revoked",
    id: "qHoCzlJRDK",
    description: "Status of an API key that no longer works",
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
  viewFlags: {
    defaultMessage: "View Hyperlab flags",
    id: "maVlPfm0rI",
    description: "Link from API keys to the Hyperlab flag library",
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
  loadFailed: {
    defaultMessage: "Couldn't load Hyperlab keys.",
    id: "X+oVLgjIpK",
    description: "Error when the list of Hyperlab API keys failed to load",
  },
});
