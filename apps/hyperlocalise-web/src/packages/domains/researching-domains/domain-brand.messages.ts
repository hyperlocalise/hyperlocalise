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

export const domainBrandMessages = defineMessages({
  notMeasuredTitle: {
    defaultMessage: "Brand mentions aren’t measured yet",
    id: "g8gyZb095H",
    description: "Title of a domain's brand page while there are no figures from AI assistants",
  },
  notMeasuredDescription: {
    defaultMessage:
      "Hyperlocalise doesn’t check yet how often AI assistants name this brand or its competitors.",
    id: "MeiCjoBw4B",
    description: "Under the title of a domain's brand page while there are no figures",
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
});
