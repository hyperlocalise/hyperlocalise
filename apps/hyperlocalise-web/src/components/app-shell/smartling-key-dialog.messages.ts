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

export const smartlingKeyDialogMessages = defineMessages({
  title: {
    defaultMessage: "Connect {provider}",
    id: "CN3TudaBL0",
    description: "Dialog title when a person adds their own Smartling key",
  },
  description: {
    defaultMessage: "Your workspace uses Smartling. Each member adds a key of their own.",
    id: "Ql4KCCeuv6",
    description: "Dialog description when a person adds their own Smartling key",
  },
  userIdentifierLabel: {
    defaultMessage: "User identifier",
    id: "HsIJ4CtzNN",
    description: "Label of the Smartling user identifier field",
  },
  userSecretLabel: {
    defaultMessage: "User secret",
    id: "YcPoMVnHtw",
    description: "Label of the Smartling user secret field",
  },
  keyHelp: {
    defaultMessage:
      "Create an API token in Smartling. It comes with a user identifier and a user secret.",
    id: "4bNf+gTs+4",
    description: "Help under the Smartling user secret field",
  },
  accountUidLabel: {
    defaultMessage: "Account UID",
    id: "VqY8KE0/F4",
    description: "Label of the optional Smartling account UID field",
  },
  accountUidHelp: {
    defaultMessage:
      "Smartling needs it to list your projects before the workspace has any. You can find it in your Smartling account settings.",
    id: "dBeJ8fjnsN",
    description: "Help under the optional Smartling account UID field",
  },
  required: {
    defaultMessage: "Fill this in.",
    id: "W1pL8KnNd3",
    description: "Error under an empty required field of the Smartling key dialog",
  },
  showSecret: {
    defaultMessage: "Show secret",
    id: "Bn89VrgI6P",
    description: "Accessible label of the button that shows the Smartling user secret",
  },
  hideSecret: {
    defaultMessage: "Hide secret",
    id: "BqU3ip5mzB",
    description: "Accessible label of the button that hides the Smartling user secret",
  },
  connect: {
    defaultMessage: "Connect",
    id: "Rqe0uoZTnf",
    description: "Button that saves the Smartling key",
  },
  connectFailed: {
    defaultMessage: "Couldn't connect Smartling",
    id: "tU+muB/Bqs",
    description: "Title of the notice when the Smartling key was not saved",
  },
  refused: {
    defaultMessage:
      "Smartling did not accept this user identifier and secret. Check them and try again.",
    id: "4kI+7z+xJO",
    description: "Reason when Smartling refused the key",
  },
  tryLater: {
    defaultMessage: "Couldn't check this key with Smartling. Try again later.",
    id: "EU1HhM3yJ+",
    description: "Reason when Smartling did not answer",
  },
});
