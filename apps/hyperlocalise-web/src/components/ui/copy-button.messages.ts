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

export const copyButtonMessages = defineMessages({
  copied: {
    defaultMessage: "Copied",
    id: "y4bdE0lpBF",
    description: "Shown and announced after text was copied to the clipboard",
  },
  copyFailed: {
    defaultMessage: "Couldn't copy. Select the text and copy it yourself.",
    id: "a/klAJLSye",
    description: "Error when the browser blocks copying to the clipboard",
  },
  copy: {
    defaultMessage: "Copy",
    id: "+H/un9Hk05",
    description:
      "Accessible label and tooltip for a button that copies text when no better name is given",
  },
  copyValue: {
    defaultMessage: "Copy {label}",
    id: "a3CoPRRuou",
    description:
      "Accessible label for the button that copies a labelled value, for example Copy manifest URL",
  },
});
