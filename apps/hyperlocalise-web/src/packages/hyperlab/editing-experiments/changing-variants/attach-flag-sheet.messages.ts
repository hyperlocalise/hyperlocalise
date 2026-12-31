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

export const attachFlagSheetMessages = defineMessages({
  flagKeyHint: {
    defaultMessage: "Lowercase, like japan-checkout-cta. Your developer uses this name.",
    id: "5BOsFF/PTB",
    description: "Hint under the flag key field",
  },
  attachFlagTitle: {
    defaultMessage: "Add a flag to {variant}",
    id: "anf74PXJim",
    description: "Sheet title for attaching a flag to a variant",
  },
  attachFlagDescription: {
    defaultMessage: "Choose an existing flag or create a new one for this version.",
    id: "ReETPGMC/k",
    description: "Sheet description for attaching a flag to a variant",
  },
  existingFlagTab: {
    defaultMessage: "Existing flag",
    id: "6bCLEYenE4",
    description: "Tab to pick an existing flag",
  },
  newFlagTab: {
    defaultMessage: "New flag",
    id: "boAE79e4n0",
    description: "Tab to create a flag while attaching",
  },
  noFlagsToAttach: {
    defaultMessage: "Create a flag first, then add it here.",
    id: "tsDqk9P5Ui",
    description: "Empty state when attaching a flag but none exist",
  },
});
