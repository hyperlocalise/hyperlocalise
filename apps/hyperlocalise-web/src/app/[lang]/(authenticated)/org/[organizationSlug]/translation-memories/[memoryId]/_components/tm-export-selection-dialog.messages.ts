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

export const tmExportSelectionDialogMessages = defineMessages({
  title: {
    defaultMessage: "Export selected entries",
    id: "/NZkA1eJsL",
    description: "Title of the dialog that exports the selected translation memory entries",
  },
  description: {
    defaultMessage:
      "{count, plural, one {Downloads a file with the # selected entry. Nothing in the memory changes.} other {Downloads a file with the # selected entries. Nothing in the memory changes.}}",
    id: "je61xXeeTb",
    description: "Explains an export of selected translation memory entries",
  },
  xliffNote: {
    defaultMessage: "XLIFF 2.0, for the one pair of locales that these entries share.",
    id: "stpt4tmbI4",
    description:
      "Explains the XLIFF format for an export of selected entries, which all have one source and one target locale",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "tCaAH/AduM",
    description: "Closes the dialog that exports selected translation memory entries",
  },
  submit: {
    defaultMessage: "{count, plural, one {Export # entry} other {Export # entries}}",
    id: "YHlaMofk03",
    description: "Button that exports the selected translation memory entries",
  },
  preparing: {
    defaultMessage: "Preparing the file",
    id: "gV9s8yBTxp",
    description: "Shown while an export of selected translation memory entries is made",
  },
  preparingHint: {
    defaultMessage:
      "Keep this open until the download starts. An entry that is deleted before then is not in the file.",
    id: "9hOCu3+ZF0",
    description: "Advice while an export of selected translation memory entries is made",
  },
  done: {
    defaultMessage: "{count, plural, one {Exported # entry} other {Exported # entries}}",
    id: "mBw2CfXGp9",
    description: "Toast after the file with selected translation memory entries was downloaded",
  },
  failed: {
    defaultMessage: "Unable to export the selected entries",
    id: "iX3mwLVdqn",
    description: "Fallback error when an export of selected translation memory entries fails",
  },
});
