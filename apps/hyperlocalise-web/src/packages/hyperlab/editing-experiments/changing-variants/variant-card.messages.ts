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

export const variantCardMessages = defineMessages({
  allocation: {
    defaultMessage: "{percent}% of the test",
    id: "OBw52VUo2G",
    description: "Allocation label for a variant",
  },
  variantOtaHint: {
    defaultMessage: "Visitors who get this version see the translations from this distribution.",
    id: "3LSg6aFxNr",
    description: "Hint for binding a CDN distribution to a Hyperlab variant",
  },
  attachFlag: {
    defaultMessage: "Add flag",
    id: "V1dLMymLq0",
    description: "Button to attach a flag to a variant",
  },
  deleteVariantConfirmTitle: {
    defaultMessage: "Remove {name}?",
    id: "ym/zeOmqRy",
    description: "Confirm dialog title for deleting a variant",
  },
  deleteVariantConfirmBody: {
    defaultMessage:
      "Its flags are removed with it, and visitors who got this version get the control instead.",
    id: "adhVF+mFvN",
    description: "Confirm dialog body for deleting a variant",
  },
  openDistribution: {
    defaultMessage: "Open distribution",
    id: "E8S9Suz//X",
    description: "Link to the linked distribution",
  },
  packRelease: {
    defaultMessage: "Release {sequence, number} · {locales}",
    id: "qZ9sGXC6kv",
    description: "Release number of the linked distribution and its languages",
  },
  packNotPublished: {
    defaultMessage: "Not published yet",
    id: "Ve0oPEsdOG",
    description: "Shown when the linked distribution has no release",
  },
  packRevoked: {
    defaultMessage: "Revoked",
    id: "+RfocrFd0w",
    description: "Shown when the linked distribution is revoked",
  },
  removeControlHint: {
    defaultMessage: "Make another version the control to remove this one.",
    id: "BXzMyW56qf",
    description: "Shown on the control version instead of the remove button",
  },
  removeVersionFailed: {
    defaultMessage: "Couldn't remove the version",
    id: "9zkAIaoFVZ",
    description: "Shown in the question that removes a version of an experiment when it failed",
  },
  attachFlagFailed: {
    defaultMessage: "Couldn't add the flag",
    id: "+9BBoesKYg",
    description:
      "Title of the notice in the side panel that adds a flag to a version of an experiment",
  },
});
