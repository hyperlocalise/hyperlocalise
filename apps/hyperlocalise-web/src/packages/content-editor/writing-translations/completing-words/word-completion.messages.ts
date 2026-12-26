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

export const wordCompletionMessages = defineMessages({
  listLabel: {
    defaultMessage: "Word suggestions",
    id: "ug4HEWv99X",
    description: "Name of the list of words that finish the word being typed in a translation",
  },
  originGlossary: {
    defaultMessage: "Glossary · {term}",
    id: "zsKZWm1x8U",
    description: "Where a suggested word comes from: the glossary, and the term's source text",
  },
  originMemory: {
    defaultMessage: "Memory",
    id: "e4zZdPBrUt",
    description:
      "Where a suggested word comes from: translation memory. How close the match is stands beside it, such as 84%",
  },
  originAi: {
    defaultMessage: "AI",
    id: "ySn2VhTVlY",
    description: "Where a suggested word comes from: the AI suggestion for this string",
  },
  originPlaceholder: {
    defaultMessage: "Placeholder",
    id: "n6IdKudga5",
    description: "Where a suggested word comes from: a placeholder of the source text",
  },
  originProject: {
    defaultMessage: "Project",
    id: "DmqIT4PbOT",
    description: "Where a suggested word comes from: other translations in the same project",
  },
  takeKey: {
    defaultMessage: "Tab",
    id: "0oOC00ufom",
    description: "Key on the keyboard that takes the highlighted word",
  },
  announcement: {
    defaultMessage: "Suggested: {word}. Press Tab to use it.",
    id: "Cf3fc96cnQ",
    description:
      "Read out by screen readers when a word can finish what is being typed in a translation",
  },
});
