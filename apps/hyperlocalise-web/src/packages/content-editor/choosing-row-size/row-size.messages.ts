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
    defaultMessage: "One line per string",
    id: "jXNEGbE5cw",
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
  contextNotes: {
    defaultMessage: "Context notes",
    id: "tzWG31xDdD",
    description:
      "Toggle in the content editor view menu: show each string's note for translators under its source text in the grid",
  },
  screenshotColumn: {
    defaultMessage: "Screenshot column",
    id: "cv5AwFZPHu",
    description:
      "Toggle in the content editor view menu: show a small screenshot of where each string appears in the grid",
  },
  nearbyStrings: {
    defaultMessage: "Nearby strings",
    id: "UXJjwZk/LD",
    description:
      "Toggle in the content editor view menu: while the list is filtered, show the strings that come just before and after each string in its file",
  },
  textSize: {
    defaultMessage: "Text size",
    id: "BKVKqK5kny",
    description:
      "Label in the content editor view menu for how large sources and translations are, as a percentage",
  },
  textSizeAnnouncement: {
    defaultMessage: "Text size {size, number, ::percent}",
    id: "UCdSJSapES",
    description:
      "Read by screen readers after a keyboard shortcut changed the size of the text in the content editor",
  },
  largerText: {
    defaultMessage: "Larger text",
    id: "9/hBmqLPs6",
    description: "Button that makes sources and translations in the content editor one step larger",
  },
  smallerText: {
    defaultMessage: "Smaller text",
    id: "McFzJLvu08",
    description:
      "Button that makes sources and translations in the content editor one step smaller",
  },
  resetTextSize: {
    defaultMessage: "Reset text size, now {size, number, ::percent}",
    id: "Rgb5Fp2nbX",
    description:
      "Button that shows the text size in the content editor and puts it back to 100% when pressed",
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
