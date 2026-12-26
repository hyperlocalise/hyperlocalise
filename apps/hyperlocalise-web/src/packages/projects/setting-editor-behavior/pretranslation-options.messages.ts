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

export const pretranslationOptionsMessages = defineMessages({
  aiFill: {
    defaultMessage:
      "Strings without a memory match go to AI instead of staying empty for your team.",
    id: "aFec94NTJh",
    description: "Checkbox: AI translates the strings that translation memory did not fill",
  },
  memoryExamples: {
    defaultMessage:
      "AI follows up to three approved translations of similar strings from translation memory.",
    id: "r7kNOSpayI",
    description: "Checkbox: AI sees approved translations of similar strings while it translates",
  },
  strictTerminology: {
    defaultMessage:
      "Leave a string empty for your team when its AI translation still breaks a glossary term after a retry.",
    id: "90zexnXlUC",
    description: "Checkbox: a translation must follow the glossary to be saved",
  },
  lock: {
    defaultMessage: "Lock the strings that are confirmed, so they skip post-editing.",
    id: "M4b6zWVBEC",
    description: "Checkbox: lock the exact translation memory matches that a job confirms",
  },
});
