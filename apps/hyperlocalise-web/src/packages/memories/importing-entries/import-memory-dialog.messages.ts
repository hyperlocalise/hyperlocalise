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

export const importMemoryDialogMessages = defineMessages({
  importDialogTitle: {
    defaultMessage: "Import translation memory",
    id: "mkH7b+PHw3",
    description: "Title for the translation memory file picker dialog",
  },
  importDialogDescription: {
    defaultMessage:
      "Upload a TMX, XLIFF, XLSX, or CSV file. You choose its languages and review the changes before anything is saved.",
    id: "ZEusGLyUAP",
    description: "Description for the translation memory file picker dialog",
  },
  importNote: {
    defaultMessage: "You review the changes before anything is saved.",
    id: "xgpd25JYed",
    description: "Beside the button of the translation memory import dialog",
  },
  importCancel: {
    defaultMessage: "Cancel",
    id: "jnP0t1agcq",
    description: "Closes the translation memory import dialog without a file",
  },
  importFormats: {
    defaultMessage: "TMX, XLIFF, XLSX, or CSV · up to {maxMegabytes, number} MB",
    id: "aH1cvHrqut",
    description: "Accepted translation memory import formats",
  },
  preparingImport: {
    defaultMessage: "Uploading the file and starting the import...",
    id: "3/ebdpqqmW",
    description: "Status while a translation memory import file uploads and queues processing",
  },
  importFailed: {
    defaultMessage: "Couldn't import entries",
    id: "d92RWjt0M1",
    description: "Fallback error when translation memory import fails",
  },
});
