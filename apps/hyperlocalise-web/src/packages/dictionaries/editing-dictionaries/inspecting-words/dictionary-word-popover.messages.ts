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

export const dictionaryWordPopoverMessages = defineMessages({
  matchCaseBadge: {
    defaultMessage: "Aa",
    id: "2E6hU45GUg",
    description: "Badge on a dictionary word that is accepted only in its exact casing",
  },
  matchCaseBadgeLabel: {
    defaultMessage: "Match case is on",
    id: "a8pp2oa4DF",
    description: "Accessible label of the “Aa” badge on a dictionary word",
  },
  addedBy: {
    defaultMessage: "Added by {name} · {when}",
    id: "cFurjX1xPW",
    description:
      "Who added a dictionary word and when, such as “Added by Ada Lovelace · Yesterday”",
  },
  addedFromFile: {
    defaultMessage: "Added from an imported file · {when}",
    id: "zWnNujqILm",
    description: "When a dictionary word was imported from a file",
  },
  matchCase: {
    defaultMessage: "Match case",
    id: "im6hliT4Cp",
    description: "Switch that accepts a dictionary word only in its exact casing",
  },
  matchCaseHelp: {
    defaultMessage: "Accept only “{word}”. Other casings are still flagged.",
    id: "GXs0TemxDy",
    description: "Help under the Match case switch",
  },
  appliesTo: {
    defaultMessage: "Applies to",
    id: "pYInSi3mfR",
    description: "Label in front of the locales a dictionary word applies to",
  },
  appliesToVariants: {
    defaultMessage: "{locale} and its regional variants: {variants}",
    id: "i7P+6/ECFe",
    description: "The locales a dictionary word applies to: its locale and that locale's variants",
  },
  appliesToAnyVariant: {
    defaultMessage: "{locale} and its regional variants",
    id: "kfxOeDrZpZ",
    description:
      "The locales a dictionary word applies to, when no project uses a regional variant yet",
  },
  appliesToLocale: {
    defaultMessage: "{locale} only",
    id: "kwAIZ55Ysu",
    description: "The single locale a dictionary word applies to",
  },
});
