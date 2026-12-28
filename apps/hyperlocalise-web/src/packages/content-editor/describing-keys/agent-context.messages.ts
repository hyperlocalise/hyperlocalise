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

export const contentEditorAgentContextMessages = defineMessages({
  notSearched: {
    defaultMessage: "Not searched yet",
    id: "5KOaYtLrLT",
    description:
      "Status in the context panel before an agent has looked in the connected repository for where a string is used",
  },
  searching: {
    defaultMessage: "Searching the repository",
    id: "94zkWGc9BM",
    description:
      "Status in the context panel while an agent looks in the connected repository for where a string is used",
  },
  searchingHint: {
    defaultMessage: "You can keep working. The answer shows here when it's ready.",
    id: "JCZT9rm5n0",
    description: "Shown under the searching status after ten seconds",
  },
  searched: {
    defaultMessage: "Searched",
    id: "3x1fLxfZFB",
    description:
      "Status in the context panel once the agent has searched; what it found is written below",
  },
  nothingFound: {
    defaultMessage: "No context found",
    id: "XvUXYwRdfh",
    description:
      "Status in the context panel when the agent searched the repository and found nothing about the string",
  },
  failed: {
    defaultMessage: "Search failed",
    id: "81MmQYEzZC",
    description:
      "Status in the context panel when the repository search ended with an error; the reason is written below",
  },
  guidanceTitle: {
    defaultMessage: "Translation guidance",
    id: "ezJW802vPU",
    description:
      "Label in the context panel above the advice an agent wrote on translating the string",
  },
  whatItIs: {
    defaultMessage: "What it is",
    id: "Q2Br0pIuO4",
    description: "Label in the context panel above the text that says what the string is",
  },
  whereItShows: {
    defaultMessage: "Where it shows",
    id: "E3EoP/Q/HZ",
    description:
      "Label in the context panel above the text that says where in the product the string shows",
  },
});

export const agentContextLabelMessages = defineMessages({
  agentContextTitle: {
    defaultMessage: "Context found by AI",
    id: "ubUnIApAec",
    description: "Section heading for repository context discovered by an agent",
  },
  agentContextAria: {
    defaultMessage: "Agent context",
    id: "4lhHg5n2pX",
    description: "Accessible label for agent-discovered context markdown content",
  },
  translationIntentAria: {
    defaultMessage: "Translation intent",
    id: "cQwXYuUd6c",
    description: "Accessible label for translation intent markdown content",
  },
});
