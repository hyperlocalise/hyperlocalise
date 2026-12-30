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

export const suggestionsMessages = defineMessages({
  aiRecommendation: {
    defaultMessage: "AI suggestion",
    id: "dNpKtx97p3",
    description: "Heading for the AI translation recommendation panel",
  },
  use: {
    defaultMessage: "Use",
    id: "fp+BAxQben",
    description: "Button to apply the AI recommendation to the target translation",
  },
  regenerate: {
    defaultMessage: "Regenerate",
    id: "oghE756t99",
    description: "Button to regenerate an existing AI translation recommendation",
  },
  getRecommendation: {
    defaultMessage: "Get suggestion",
    id: "19SkR+PxXD",
    description: "Button to request an AI translation recommendation",
  },
  generateAiSuggestion: {
    defaultMessage: "Generate AI suggestion",
    id: "uvpc5HKX9c",
    description: "Compact action to request an AI translation suggestion in side-by-side review",
  },
  generatingAiSuggestion: {
    defaultMessage: "Generating…",
    id: "8DoP8wQIRZ",
    description: "Loading label while an AI translation suggestion is generated",
  },
  aiReasoning: {
    defaultMessage: "<b>AI's explanation:</b> {reasoning}",
    id: "g3BkPPf81e",
    description: "Why AI suggests this translation, in its own words; b wraps the label",
  },
  showAiSuggestion: {
    defaultMessage: "Show AI suggestion",
    id: "ZcmS+c/nps",
    description: "Button that opens the AI suggestion a string already has",
  },
  waitingForAiSuggestion: {
    defaultMessage: "Writing an AI suggestion",
    id: "IYNSHQXiYg",
    description: "Name of the button on a string while AI writes a suggestion for it",
  },
  aiSuggestionFailed: {
    defaultMessage: "Couldn't get an AI suggestion",
    id: "uGW0ONhKtb",
    description: "Title of the notice when AI gave no translation for a string",
  },
  translationUnchanged: {
    defaultMessage: "Your translation is unchanged.",
    id: "rKYIhOw20g",
    description: "Comes before the reason why there is no AI suggestion",
  },
  tryAgain: {
    defaultMessage: "Try again",
    id: "yLP83jgiAX",
    description: "Button that asks AI for a suggestion again after it failed",
  },
  comparedWithYours: {
    defaultMessage: "compared with yours",
    id: "xb4DDQPeWJ",
    description: "Beside the heading AI suggestion, when changed words are marked",
  },
  sameAsYours: {
    defaultMessage: "same as your translation",
    id: "B7a66W64zu",
    description: "Beside the heading AI suggestion, when the string already has this text",
  },
  replaceMine: {
    defaultMessage: "Replace mine",
    id: "ioGHbSDi0Y",
    description: "Button that puts the AI suggestion in place of the person's translation",
  },
  suggestionUsed: {
    defaultMessage: "AI suggestion used",
    id: "bbrmTuXmAI",
    description: "Shown under a string after its AI suggestion was put in",
  },
  undoSuggestion: {
    defaultMessage: "Undo",
    id: "XjMKxfG4sd",
    description: "Button that brings back the translation from before the AI suggestion was used",
  },
  closeSuggestion: {
    defaultMessage: "Close AI suggestion",
    id: "Er69c6/uu3",
    description: "Button that hides the AI suggestion under a string",
  },
  lookingUp: {
    defaultMessage: "Checking TM and glossary",
    id: "R4TcuOcQOV",
    description: "First step of getting an AI suggestion, while it runs",
  },
  lookedUp: {
    defaultMessage: "Checked TM and glossary: {found}",
    id: "vb61/tFXKp",
    description:
      "First step of getting an AI suggestion, when it is done. {found} is a list such as 3 matches, 2 terms",
  },
  matchesFound: {
    defaultMessage: "{count, plural, one {# match} other {# matches}}",
    id: "ZlEXG6djQ9",
    description:
      "How many translation memory matches were found, in a list with the glossary terms",
  },
  termsFound: {
    defaultMessage: "{count, plural, one {# term} other {# terms}}",
    id: "Y7OJDZgcpc",
    description:
      "How many glossary terms were found, in a list with the translation memory matches",
  },
  writing: {
    defaultMessage: "Writing the {language} translation",
    id: "ayKBxivNjV",
    description: "Second step of getting an AI suggestion. {language} is a name such as Vietnamese",
  },
  secondsWaited: {
    defaultMessage: "{seconds} s",
    id: "zG+0cncuWV",
    description: "How many seconds AI has been writing. s is short for seconds",
  },
  takingLonger: {
    defaultMessage: "Taking longer than usual. You can keep working, it will wait here.",
    id: "++z2QUHJ5z",
    description: "Shown after ten seconds of waiting for an AI suggestion",
  },
  aiSuggestionEmpty: {
    defaultMessage: "Generate a translation suggestion for this string.",
    id: "8yJ9TkhoZy",
    description: "Empty state when no AI recommendation has been generated yet",
  },
});
