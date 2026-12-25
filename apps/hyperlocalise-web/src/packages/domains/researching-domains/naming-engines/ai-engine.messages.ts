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

export const aiEngineMessages = defineMessages({
  engineChatgpt: {
    defaultMessage: "ChatGPT",
    id: "2DTehBHI2r",
    description: "ChatGPT engine label",
  },
  engineClaude: {
    defaultMessage: "Claude",
    id: "BWMSk9WXT+",
    description: "Claude engine label",
  },
  engineGemini: {
    defaultMessage: "Gemini",
    id: "qMZ6NrKEO8",
    description: "Gemini engine label",
  },
  enginePerplexity: {
    defaultMessage: "Perplexity",
    id: "iRxIH6lG2y",
    description: "Perplexity engine label",
  },
  mentioned: {
    defaultMessage: "Mentioned",
    id: "xaW1VYfh1p",
    description: "Brand mentioned in an AI answer",
  },
  notMentioned: {
    defaultMessage: "Not mentioned",
    id: "23RDpfUwz6",
    description: "Brand missing from an AI answer",
  },
});
