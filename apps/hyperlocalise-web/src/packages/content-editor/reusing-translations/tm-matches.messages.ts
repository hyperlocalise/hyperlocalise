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

export const tmMatchesMessages = defineMessages({
  translationMemoryShowMore: {
    defaultMessage: "Show {count, plural, one {# more match} other {# more matches}}",
    id: "ycOxkP3sSp",
    description:
      "Button under the collapsed Translation Memory list that reveals the remaining matches",
  },
  translationMemoryShowLess: {
    defaultMessage: "Show fewer matches",
    id: "U9SOHsLtV2",
    description:
      "Button under the expanded Translation Memory list that collapses it back to the top matches",
  },
  matchPenalty: {
    defaultMessage: "{penalty}% penalty",
    id: "1KwlJj3f8R",
    description:
      "Beside a translation memory match's score, when the project's match penalty for the memory lowered it; {penalty} is the percentage points taken off",
  },
  matchLocale: {
    defaultMessage: "From {language}",
    id: "quD58Iw1Ow",
    description:
      "Beside a translation memory match borrowed from a related language, because the string's own language has none; {language} is a language name such as French (France)",
  },
  tmMatchAdapted: {
    defaultMessage: "Numbers and tags updated",
    id: "BfOJqrQyOV",
    description:
      "Beside a translation memory match's score, when the match differs from the string only in numbers, tags, placeholders or links and the string's own were put into the translation",
  },
  tmFragmentsTitle: {
    defaultMessage: "Parts of this string",
    id: "LRQeUfmsPg",
    description:
      "Heading above translation memory entries that translate only a part of the string, in the Translation memory section",
  },
  tmFragmentInsert: {
    defaultMessage: "Insert",
    id: "FvGvoU92B/",
    description:
      "Button that puts the translation of a part of the string at the cursor in the target field",
  },
  tmFragmentInsertAria: {
    defaultMessage: "Insert the translation of “{part}”",
    id: "/TjIrYyXBw",
    description:
      "Accessible name of the Insert button for the translation of a part of the string; {part} is that part of the source text",
  },
  tmMatchShowMore: {
    defaultMessage: "Show more",
    id: "MO6eEwVkO9",
    description: "Link under a long translation memory match that shows its full text",
  },
  tmMatchShowLess: {
    defaultMessage: "Show less",
    id: "ekybrC8wWu",
    description:
      "Link under an expanded translation memory match that clamps it to two lines again",
  },
  matchApprovedBy: {
    defaultMessage: "Approved by {name}",
    id: "ptz5y39IVh",
    description: "On a translation memory match: the person who approved it",
  },
  matchAddedBy: {
    defaultMessage: "Added by {name}",
    id: "HQ1FndAlDe",
    description: "On a translation memory match: the person who added it to the memory",
  },
  matchProject: {
    defaultMessage: "Project: {project}",
    id: "PhqUnUF0lg",
    description: "On a translation memory match: the name of the project it was saved from",
  },
  matchChanged: {
    defaultMessage: "Changed {date}",
    id: "GfAi8+nXo/",
    description: "On a translation memory match: the date it last changed, such as Dec 3, 2026",
  },
  matchKindContext: {
    defaultMessage: "Context match",
    id: "5H+UdOBSV9",
    description: "Badge label for a context translation memory match",
  },
  matchKindFuzzy: {
    defaultMessage: "Fuzzy match",
    id: "ReZgZHvqUS",
    description: "Badge label for a fuzzy translation memory match",
  },
  useTmMatch: {
    defaultMessage: "Use",
    id: "rHDcSl4Kt4",
    description: "Button to apply a translation memory match to the target field",
  },
  lowMatchConfirmTitle: {
    defaultMessage: "Apply low-quality TM match?",
    id: "nojhrDNSfO",
    description: "Title for confirmation dialog when applying a TM match below 70%",
  },
  lowMatchConfirmDescription: {
    defaultMessage:
      "This match is only {matchPercent}% similar. Applying it may introduce errors. Continue?",
    id: "R+eufhiwar",
    description: "Body for confirmation dialog when applying a low-quality TM match",
  },
  lowMatchConfirmAction: {
    defaultMessage: "Apply anyway",
    id: "y/0rjxqRwk",
    description: "Confirm button for applying a low-quality TM match",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "Eecec2KI1k",
    description: "Cancel button for low-quality TM match confirmation",
  },
});
