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

export const copyOnceDialogMessages = defineMessages({
  copyNow: {
    defaultMessage: "Copy it now. You can't see it again.",
    id: "C8cwLfBEYo",
    description: "Warning in a dialog that shows a new key or secret for the only time",
  },
  done: {
    defaultMessage: "Done",
    id: "LRnDt3xXXj",
    description: "Button that closes the dialog with a new key or secret",
  },
  dismissTitle: {
    defaultMessage: "Close without copying it?",
    id: "WpPdxPfnKS",
    description:
      "Question when people close the dialog with a new key or secret that they have not copied",
  },
  dismissDescription: {
    defaultMessage: "You can't see it again. If you lose it, you need a new one.",
    id: "nH3o7FEomR",
    description:
      "Text of the question when people close the dialog with a new key or secret that they have not copied",
  },
  stay: {
    defaultMessage: "Go back",
    id: "IvHkCmQeFJ",
    description: "Button that returns to the dialog with a new key or secret",
  },
  dismiss: {
    defaultMessage: "Close anyway",
    id: "IYBZLR9LZa",
    description:
      "Button that closes the dialog with a new key or secret that people have not copied",
  },
});
