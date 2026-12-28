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

export const jsonEditorMessages = defineMessages({
  duplicateKey: {
    defaultMessage: "The key {key} appears twice in the same object. Keep one of them.",
    id: "z0CsxHaTT3",
    description: "Error for a JSON object with a repeated key",
  },
  invalidJson: {
    defaultMessage: "This is not valid JSON. Check quotes, commas and brackets.",
    id: "r+z2S00Khq",
    description: "Error for text that is not valid JSON",
  },
  formatJson: {
    defaultMessage: "Format JSON",
    id: "j9wTqt0glV",
    description: "Lays out the JSON value again",
  },
  copyJson: {
    defaultMessage: "Copy JSON",
    id: "AkJ9rmbD0Q",
    description: "Copies a JSON value",
  },
  validJson: {
    defaultMessage: "Valid JSON",
    id: "0jKxnKHdk7",
    description: "Shown when the text in the JSON editor is valid",
  },
});
