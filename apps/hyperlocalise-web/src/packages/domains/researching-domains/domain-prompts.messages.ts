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

export const domainPromptsMessages = defineMessages({
  promptTitle: {
    defaultMessage: "“{prompt}”",
    id: "Oeeafqjsny",
    description:
      "Heading of the answers of AI assistants: the prompt they were asked, in quotation marks",
  },
  mentionCount: {
    defaultMessage:
      "{mentioned, number} of {total, plural, one {# assistant names you.} other {# assistants name you.}}",
    id: "YAPBnKM+mA",
    description: "Under the prompt: how many of the AI assistants that answered name the brand",
  },
  answersLabel: {
    defaultMessage: "Answers",
    id: "fE5JjvInVb",
    description:
      "Name of the list with the answer of every AI assistant, read out by screen readers",
  },
  emptyTitle: {
    defaultMessage: "Prompts can’t be run yet",
    id: "WMxv9KaXDp",
    description: "Title of a domain's prompts page while there are no answers from AI assistants",
  },
  emptyDescription: {
    defaultMessage: "Hyperlocalise doesn’t ask AI assistants about this domain yet.",
    id: "2PDvb6wg1j",
    description: "Under the title of a domain's prompts page while there are no answers",
  },
});
