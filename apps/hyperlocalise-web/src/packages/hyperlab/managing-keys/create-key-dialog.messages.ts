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

export const createKeyDialogMessages = defineMessages({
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
});
