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

export const estimatingCostsMessages = defineMessages({
  title: {
    defaultMessage: "AI credit",
    id: "o5Gyj2Gvwi",
    description: "Names the line that says what an automation costs",
  },
  run: {
    defaultMessage: "{cost} a run",
    id: "nMAUKWuBzs",
    description: "What one run of an automation costs. {cost} is estimated money, such as ~$0.38",
  },
  runAndMonth: {
    defaultMessage: "{cost} a run, {month} a month",
    id: "5UDSe8kIxK",
    description:
      "What an automation costs. Both values are estimated money, such as ~$0.38 and ~$8.36",
  },
  under: {
    defaultMessage: "under {cost}",
    id: "NfY1xM14O+",
    description: "Estimated cost of a run of an automation, or of a month: under $0.01",
  },
  left: {
    defaultMessage: "{amount} AI credit left",
    id: "EAblnFeJ+7",
    description:
      "Beside what an automation costs: how much of the workspace's AI credit is left. {amount} is money",
  },
  unknown: {
    defaultMessage: "Cost isn’t known until it has run",
    id: "EpjJEHOOsR",
    description: "In place of the cost of an automation that has no past runs to estimate from",
  },
  fromRuns: {
    defaultMessage:
      "{count, plural, one {Estimated from its last run} other {Estimated from its last # runs}}",
    id: "wl0ZXm4yVl",
    description: "Where the estimated cost of an automation comes from",
  },
  withoutTranslations: {
    defaultMessage: "Translations it makes are charged on top.",
    id: "EvTabeGmpH",
    description:
      "Follows where the estimated cost of an automation comes from, when it also translates",
  },
});
