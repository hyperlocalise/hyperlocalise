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
"use client";

import { defineMessages } from "react-intl";

export const copyWholeTranslationMessages = defineMessages({
  copied: {
    defaultMessage:
      "{count, plural, one {Copied # translation in {language}} other {Copied # translations in {language}}}",
    id: "lCNtKzVezS",
    description:
      "Content editor, under the toolbar: every translation of the open file is on the clipboard",
  },
  untranslated: {
    defaultMessage:
      "{count, plural, one {# string without a translation was left out.} other {# strings without a translation were left out.}}",
    id: "auAGEXg0mH",
    description: "Content editor: second line after copying the translation of a file",
  },
  unsaved: {
    defaultMessage:
      "{count, plural, one {# edit that isn't saved yet was left out.} other {# edits that aren't saved yet were left out.}}",
    id: "NGJPkjDFhY",
    description:
      "Content editor: warning after copying the translation of a file while some edits aren't saved",
  },
  incomplete: {
    defaultMessage:
      "{count, plural, one {A link or code is missing from # translation. Download the file to get it.} other {Links or code are missing from # translations. Download the file to get them.}}",
    id: "845m2RKMen",
    description:
      "Content editor: warning after copying the translation of a file, when some markup could not be read",
  },
  truncated: {
    defaultMessage:
      "Only the first {count, plural, one {# string was} other {# strings were}} read. Download the file to get the rest.",
    id: "NTzc9iIwNf",
    description:
      "Content editor: warning after copying the translation of a file that has more strings than can be copied",
  },
  nothing: {
    defaultMessage: "There is no saved translation in {language} to copy yet.",
    id: "YNQ3ebW2JQ",
    description: "Content editor, under the toolbar: the open file has no translations to copy",
  },
  ready: {
    defaultMessage: "The translation is ready. Your browser needs one more click to copy it.",
    id: "0F7uYQ4E87",
    description:
      "Content editor, under the toolbar: the browser refused the copy because loading took too long. A Copy button follows",
  },
  copy: {
    defaultMessage: "Copy",
    id: "qh8sqiPL3f",
    description: "Content editor: button that copies the translation of a file that is ready",
  },
  failed: {
    defaultMessage: "Couldn't copy the translation",
    id: "LEL9y1N1XR",
    description: "Content editor, above the string list: copying the translation of a file failed",
  },
});
