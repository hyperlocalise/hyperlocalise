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

export const evalLanguagesMessages = defineMessages({
  loadFailed: {
    defaultMessage: "Couldn't load the evals",
    id: "r60Tw2QwRR",
    description: "Shown when the evals of several languages didn't load",
  },
  languageCount: {
    defaultMessage: "{count, plural, one {# language} other {# languages}}",
    id: "dsN4dl3fLa",
    description: "How many languages an eval compares",
  },
  betterIn: {
    defaultMessage:
      "{count, plural, one {{name} is better in {better, number} of # language} other {{name} is better in {better, number} of # languages}}",
    id: "dFruoyxIVV",
    description:
      "Heading over the results of several languages. {name} is the new version, {count} is how many languages have a result, and {better} in how many of them the new version won",
  },
  notBetter: {
    defaultMessage: "{name} isn't clearly better in any language",
    id: "26B/UiJoCx",
    description: "Heading over the results of several languages. {name} is the new version",
  },
  noResults: {
    defaultMessage: "No results yet",
    id: "qMejsdYoUB",
    description: "Heading over the languages of an eval before the first one has a result",
  },
  working: {
    defaultMessage:
      "{count, plural, one {# language is still at work or waiting for its turn} other {# languages are still at work or waiting for their turn}}",
    id: "ehzbmiSQJ3",
    description: "Under the heading while the evals of some languages haven't ended",
  },
  skipped: {
    defaultMessage: "Not compared: {languages}",
    id: "+YCo0Iajts",
    description: "Title of a note that names the languages that were left out",
  },
  skippedWhy: {
    defaultMessage:
      "{count, plural, one {People must have approved at least 30 different strings in this language.} other {People must have approved at least 30 different strings in each of these languages.}}",
    id: "Y5AEgnd8OL",
    description: "Why languages were left out of an eval",
  },
  cancel: {
    defaultMessage: "Cancel all",
    id: "LYPYJaXsUi",
    description: "Button that cancels the evals of all languages that haven't ended",
  },
  cancelFailed: {
    defaultMessage: "Couldn't cancel the evals",
    id: "tdVkxx1ngR",
    description: "Shown when cancelling the evals of all languages failed. The reason follows",
  },
  languages: {
    defaultMessage: "Languages",
    id: "AhQT/nbJRK",
    description: "Names the table with a result for each language",
  },
  language: { defaultMessage: "Language", id: "knzMa3/iuE", description: "Column of the results" },
  result: {
    defaultMessage: "Result",
    id: "cIw1K6Sns+",
    description: "Column: how the new version did",
  },
  wins: {
    defaultMessage: "Better translations",
    id: "vCdi2WAO1s",
    description: "Column: how many strings the new and the current version won",
  },
  winsValue: {
    defaultMessage: "{candidate, number} new, {baseline, number} current",
    id: "MfoeILgk2T",
    description: "How many strings the new version won, and how many the current one",
  },
  editing: {
    defaultMessage: "Editing effort",
    id: "i9h4KyxDzJ",
    description:
      "Column: how much of the text a translator would have to change, with the new and the current version",
  },
  editingValue: {
    defaultMessage: "{candidate} new, {baseline} current",
    id: "ibpMimv3LO",
    description: "Editing effort of the new and of the current version, both percentages",
  },
  strings: {
    defaultMessage: "Strings",
    id: "AyGxE9+zbp",
    description: "Column: how many strings were compared",
  },
});
