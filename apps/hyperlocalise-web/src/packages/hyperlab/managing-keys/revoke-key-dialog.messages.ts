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

export const revokeKeyDialogMessages = defineMessages({
  revokeFailedTitle: {
    defaultMessage: "Couldn't revoke the key",
    id: "MjG4kOwS0p",
    description: "Title of the failure when a Hyperlab key could not be revoked",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "7aNVFHioas",
    description: "Cancel button in Hyperlab API key dialogs",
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
});
