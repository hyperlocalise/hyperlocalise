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

export const contentEditorAddToDictionaryMessages = defineMessages({
  trigger: {
    defaultMessage: "Add to dictionary",
    id: "dFNcPkLuBg",
    description: "Opens the popover for adding a flagged word to a spellcheck dictionary",
  },
  title: {
    defaultMessage: "Add “{word}” to {locale}",
    id: "zHHnGareYg",
    description: "Title of the Add to dictionary popover",
  },
  dictionaryLabel: {
    defaultMessage: "Dictionary",
    id: "4zWKj9s8NY",
    description: "Label of the dictionary choice in the Add to dictionary popover",
  },
  priority: {
    defaultMessage: "Priority {rank}",
    id: "7QncTcKeru",
    description: "A dictionary's place in the project's dictionary order",
  },
  alsoUses: {
    defaultMessage: "This project also uses {others}. Spellcheck accepts a word from any of them.",
    id: "KuP962taR8",
    description: "Note listing the project's other dictionaries",
  },
  allLocales: {
    defaultMessage: "Add to every language in this dictionary",
    id: "IsO9sXikqG",
    description: "Checkbox that also adds the word to the dictionary's other locales",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "HY0e5ZitoC",
    description: "Closes the Add to dictionary popover",
  },
  add: {
    defaultMessage: "Add word",
    id: "/+ywJnZ/5x",
    description: "Adds the word to the chosen dictionary",
  },
  failed: {
    defaultMessage: "Couldn't add the word",
    id: "WVgLngv/9e",
    description:
      "In the Add to dictionary popover, when the word was not added. The reason follows",
  },
});
