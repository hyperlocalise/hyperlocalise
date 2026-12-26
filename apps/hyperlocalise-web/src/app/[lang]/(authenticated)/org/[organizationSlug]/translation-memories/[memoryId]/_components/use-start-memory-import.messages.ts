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

export const startMemoryImportMessages = defineMessages({
  uploadFailed: {
    defaultMessage: "Couldn't upload the import file",
    id: "J59h4ha0CO",
    description: "Fallback error when a translation memory import file upload fails",
  },
  importFileTooLarge: {
    defaultMessage:
      "This file is larger than the {maxMegabytes, number} MB import limit. Split it into smaller files.",
    id: "0g6Vyo6cdS",
    description: "Error when a translation memory import file exceeds the documented size limit",
  },
  unsupportedImportFormat: {
    defaultMessage: "Choose a TMX, XLIFF, XLSX, or CSV file.",
    id: "7bt2SI/x77",
    description: "Error when a translation memory import file is not a supported format",
  },
});
