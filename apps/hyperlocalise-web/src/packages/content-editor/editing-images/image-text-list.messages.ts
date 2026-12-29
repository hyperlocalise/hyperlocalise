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

export const imageTextListMessages = defineMessages({
  outdated: {
    defaultMessage: "Needs update",
    id: "yy+NR/fw6T",
    description: "Text in an image: its wording changed after the image was made",
  },
  mismatch: {
    defaultMessage: "Doesn't match",
    id: "1ebs3wzQbS",
    description: "Text in an image: the image shows other words than the ones asked for",
  },
  matches: {
    defaultMessage: "Matches",
    id: "sdP4jSalwj",
    description: "Text in an image: the image shows the wording asked for",
  },
  unchecked: {
    defaultMessage: "Not checked",
    id: "KMHz9taC6c",
    description: "Text in an image: nobody has checked that the image shows the wording",
  },
  adapted: {
    defaultMessage: "Adapted by AI",
    id: "DnVsXBc8Wv",
    description: "Text in an image: no wording was chosen, so the AI adapts the original",
  },
  outdatedCount: {
    defaultMessage: "{count, plural, one {# needs update} other {# need update}}",
    id: "dGfR2431zX",
    description: "Above the texts of an image: how many changed after the image was made",
  },
  mismatchCount: {
    defaultMessage: "{count, plural, one {# doesn't match} other {# don't match}}",
    id: "QNxKLd8pFq",
    description: "Above the texts of an image: how many the image shows in other words",
  },
  inImage: {
    defaultMessage: "The image says <text>{text}</text>",
    id: "loPp0rfEq6",
    description: "Below a translation that the image shows in other words",
  },
  mayNotFitBy: {
    defaultMessage: "<strong>May not fit</strong>, {percent} longer than the original",
    id: "u9MvlWsBno",
    description:
      "Below a translation that is much longer than the text it replaces in an image or a video",
  },
  mayNotFit: {
    defaultMessage: "May not fit",
    id: "6arqMsAUBS",
    description: "State of a text on a picture: its translation is much longer than the original",
  },
  sourceText: {
    defaultMessage: "Source text {index}",
    id: "/aRIag4+60",
    description: "Accessible name of the field with the original text; index is its number",
  },
  sourceTextMissing: {
    defaultMessage: "Couldn't read this text. Type what the image says.",
    id: "f/ehGOBuvW",
    description: "Placeholder of the original text, when a text in an image was found but not read",
  },
  replacement: {
    defaultMessage: "Exact replacement {index} ({locale})",
    id: "At0KFFj8eG",
    description: "Accessible name of the field with the translation; index is the text's number",
  },
  instructions: {
    defaultMessage: "Layer instructions {index} ({locale})",
    id: "L3gu8rBDQq",
    description: "Accessible name of the field with instructions; index is the text's number",
  },
  instructionsHint: {
    defaultMessage: "Instructions for the AI",
    id: "qMR9ZNhA28",
    description: "Placeholder of the instructions the AI follows for one text of an image",
  },
  keys: {
    defaultMessage:
      "<enter></enter> next text, <newLine></newLine> new line, <escape></escape> back to the image",
    id: "DBjkqNL5/B",
    description: "Keys that work in a translation field. The tags show the keys",
  },
});
