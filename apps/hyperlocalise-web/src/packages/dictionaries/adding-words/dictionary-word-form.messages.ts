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

export const dictionaryWordFormMessages = defineMessages({
  wordLabel: {
    defaultMessage: "Word or phrase",
    id: "wWKN3a1R6q",
    description: "Label for the dictionary word field",
  },
  wordPlaceholder: {
    defaultMessage: "Add a word or phrase, like Node.js or AT&T",
    id: "ybKLC/M4Qc",
    description: "Placeholder for the dictionary word field",
  },
  addWord: {
    defaultMessage: "Add word",
    id: "hT8TORYOoH",
    description: "Button to add a word to a dictionary",
  },
  wordTooLong: {
    defaultMessage: "Keep words and phrases to {max} characters or fewer.",
    id: "rIe7953Y6r",
    description: "Error when a typed word or phrase is too long",
  },
  wordInvalidCharacters: {
    defaultMessage: "Use only letters, digits, spaces, apostrophes, hyphens, dots and ampersands.",
    id: "TA5dsqcZL6",
    description: "Error when a typed word has other characters",
  },
  wordLength: {
    defaultMessage: "{length}/{max}",
    id: "c3+cbEFhrt",
    description: "Character counter under the word field",
  },
});
