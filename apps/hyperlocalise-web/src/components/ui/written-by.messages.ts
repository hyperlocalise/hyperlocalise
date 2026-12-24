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

export const writtenByMessages = defineMessages({
  ai: {
    defaultMessage: "AI",
    id: "OccY64jUZV",
    description: "Who wrote a translation: an AI model, through a translation job or the agent",
  },
  aiEdited: {
    defaultMessage: "AI, edited",
    id: "AQAtjd53X7",
    description: "Who wrote a translation: an AI model, and then a person changed it",
  },
  memory: {
    defaultMessage: "Translation memory",
    id: "CGmMJcIyEC",
    description: "Who wrote a translation: it was filled in from the translation memory",
  },
  person: {
    defaultMessage: "Person",
    id: "R5+trpghyE",
    description: "Who wrote a translation: a person, and not AI, translation memory or an import",
  },
  import: {
    defaultMessage: "Import",
    id: "IlfBwYNGy/",
    description:
      "Who wrote a translation: it came with an imported file or integration that doesn't say who wrote it",
  },
});
