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

export const contentEditorRowSizeMessages = defineMessages({
  menuTrigger: {
    defaultMessage: "Row size",
    id: "sht0O9Eota",
    description: "Button in the content editor grid header that opens the row size settings",
  },
  rowSizeGroup: {
    defaultMessage: "Row size",
    id: "tCrpfyEb1t",
    description: "Heading of the row size choices in the content editor row size menu",
  },
  comfortable: {
    defaultMessage: "Comfortable",
    id: "ZTV8vGQEBh",
    description: "Row size option in the content editor: roomy rows with boxed cells",
  },
  compact: {
    defaultMessage: "Compact",
    id: "bbmHlBe60J",
    description: "Row size option in the content editor: short rows that fit more strings",
  },
  oneLine: {
    defaultMessage: "One line per segment",
    id: "UEbhj3He8x",
    description:
      "Toggle in the content editor row size menu: clip every row except the open one to one line",
  },
  showSpaces: {
    defaultMessage: "Spaces and line breaks",
    id: "TPsGkSuYL5",
    description:
      "Toggle in the content editor view menu: mark every space and line break in the source texts and translations with a small sign",
  },
  tmMatchColumn: {
    defaultMessage: "Match % column",
    id: "MN+AEs5Wab",
    description:
      "Toggle in the content editor view menu: show each string's best translation memory match percentage in the grid",
  },
  screenshotColumn: {
    defaultMessage: "Screenshot column",
    id: "cv5AwFZPHu",
    description:
      "Toggle in the content editor view menu: show a small screenshot of where each string appears in the grid",
  },
  promptTitle: {
    defaultMessage: "See about twice as many strings: try Compact rows",
    id: "v3QSpHUP/T",
    description: "Title of the one-time card in the content editor that suggests Compact rows",
  },
  promptBody: {
    defaultMessage: "You can change this any time from Row size or in Settings.",
    id: "sW4cmoyGZy",
    description: "Body of the one-time card in the content editor that suggests Compact rows",
  },
  promptTry: {
    defaultMessage: "Try it",
    id: "QKO+f/WSg2",
    description: "Button on the Compact rows card that switches the editor to Compact rows",
  },
  promptKeep: {
    defaultMessage: "Keep current",
    id: "LwPl+e+yXh",
    description:
      "Button on the Compact rows card that keeps the current row size and closes the card",
  },
  promptBefore: {
    defaultMessage: "Comfortable",
    id: "m1ux+OsgWB",
    description: "Caption under the 'before' picture on the Compact rows card",
  },
  promptAfter: {
    defaultMessage: "Compact",
    id: "ikmhSoOprn",
    description: "Caption under the 'after' picture on the Compact rows card",
  },
});
