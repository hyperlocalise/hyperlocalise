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

export const languageModelsMessages = defineMessages({
  title: {
    defaultMessage: "Models by language",
    id: "Q+iaOIYgRy",
    description: "Title of the settings for languages that translate on a model of their own",
  },
  description: {
    defaultMessage:
      "Each of these languages uses its own model, even in a job with other languages. French also covers French (Canada), unless that has a model of its own. A model picked for a job is used for all its languages.",
    id: "F0NEjkHJfm",
    description: "Explains the settings for languages that translate on a model of their own",
  },
  model: {
    defaultMessage: "Model for {language}",
    id: "jyi6NMAkrR",
    description: "Accessible name of the picker for the translation model of one language",
  },
  remove: {
    defaultMessage: "Use the translation default for {language}",
    id: "zcvJjwclc5",
    description:
      "Button that removes the model of one language, so it goes back to the default for translation",
  },
  add: {
    defaultMessage: "Add language",
    id: "e/PY3Vij/+",
    description: "Button that opens a list of languages to give one a translation model of its own",
  },
  search: {
    defaultMessage: "Search languages or type a code…",
    id: "nG9oOFyYYd",
    description: "Placeholder of the search in a list of languages",
  },
  noLanguage: {
    defaultMessage: "No language found",
    id: "w80dyummt9",
    description: "Shown when a search in a list of languages finds nothing",
  },
});
