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
  promptLabel: {
    defaultMessage: "Prompt",
    id: "cLYjlhwQ80",
    description: "Heading above the prompt that AI assistants answered",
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
