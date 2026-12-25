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

export const domainBrandViewMessages = defineMessages({
  addCount: {
    defaultMessage: "{count, plural, one {# prompt} other {# prompts}}",
    id: "SWPUzxev62",
    description:
      "Beside the button that adds what was typed in the dialog, one prompt on each line",
  },
  addCta: {
    defaultMessage: "Add competitors",
    id: "ehiNyfW7wC",
    description: "Open add competitors dialog",
  },
  addTitle: {
    defaultMessage: "Add competitors",
    id: "dOPqWy+7LT",
    description: "Add competitors dialog title",
  },
  addDescription: {
    defaultMessage: "One brand name per line. We’ll look them up next to this domain.",
    id: "YKrlBkbjMO",
    description: "Add competitors dialog description",
  },
  addLabel: {
    defaultMessage: "Competitors",
    id: "ZVZIaOT6mh",
    description: "Add competitors textarea label",
  },
  addPlaceholder: {
    defaultMessage: "Phrase",
    id: "CbWoJgQftn",
    description: "Add competitors textarea placeholder",
  },
  addSubmit: {
    defaultMessage: "Add competitors",
    id: "QnEWqTaPq3",
    description: "Submit add competitors dialog",
  },
  enginesHeading: {
    defaultMessage: "Mentions by engine",
    id: "/MSF8xAJVo",
    description: "Heading above AI engine mention scores",
  },
  competitorsTable: {
    defaultMessage: "Competitors",
    id: "T4iROdWYVY",
    description: "Name of the table of competing brands, read out by screen readers",
  },
  columnCompetitor: {
    defaultMessage: "Competitor",
    id: "y+opIciqLH",
    description: "Brand lookup competitor column",
  },
  columnMentions: {
    defaultMessage: "Mentions",
    id: "ctCnTU7Kh5",
    description: "Brand lookup mentions column",
  },
  columnSentiment: {
    defaultMessage: "Sentiment",
    id: "EcNwGUZY/j",
    description: "Brand lookup sentiment column",
  },
  sentimentPositive: {
    defaultMessage: "Positive",
    id: "wyFyFdRxOh",
    description: "Positive competitor sentiment",
  },
  sentimentMixed: {
    defaultMessage: "Mixed",
    id: "CeI2Q523KF",
    description: "Mixed competitor sentiment",
  },
  sentimentNegative: {
    defaultMessage: "Negative",
    id: "rRmPYSuRjD",
    description: "Negative competitor sentiment",
  },
  emptyTitle: {
    defaultMessage: "No competitor set yet",
    id: "xCK+zfPmQl",
    description: "Empty brand lookup title",
  },
  emptyDescription: {
    defaultMessage: "Add the brands you compete with in this market.",
    id: "GKE7xJDkbr",
    description: "Empty brand lookup description",
  },
});
