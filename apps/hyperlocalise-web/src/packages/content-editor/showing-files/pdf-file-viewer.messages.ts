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

export const pdfFileViewerMessages = defineMessages({
  pdfBlock: {
    defaultMessage: "Block {number}",
    id: "B/d0rdoVJ/",
    description: "Label for one editable text block in a PDF file view",
  },
  pdfTargetNotReady: {
    defaultMessage: "No translated PDF yet. Showing the source file.",
    id: "Bmh0Lmd2wi",
    description: "Hint when the PDF preview falls back to the source file",
  },
  pdfOverflowWarning: {
    defaultMessage:
      "{count, plural, one {# block was shrunk or clipped to fit the layout.} other {# blocks were shrunk or clipped to fit the layout.}}",
    id: "JlI/Chw0Gc",
    description: "Warning when MarshalPDF could not fit some translated blocks",
  },
  pdfScriptUnsupported: {
    defaultMessage: "This PDF preview cannot render the target script yet.",
    id: "dwmJPhGlWT",
    description: "Error when the translated PDF uses an unsupported script",
  },
});
