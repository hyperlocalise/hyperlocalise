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
    defaultMessage: "AI recommendation",
    id: "nkxYJYYDTw",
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
    defaultMessage: "Get recommendation",
    id: "MN2GW5Szxo",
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
  aiSuggestionEmpty: {
    defaultMessage: "Generate a translation suggestion for this string.",
    id: "8yJ9TkhoZy",
    description: "Empty state when no AI recommendation has been generated yet",
  },
});
