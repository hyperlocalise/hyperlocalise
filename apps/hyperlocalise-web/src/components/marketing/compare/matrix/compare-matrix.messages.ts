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

export const compareMatrixMessages = defineMessages({
  askLabel: {
    defaultMessage: "Ask whether we do it",
    id: "vHpnC2ynZ+",
    description:
      "Compare matrix: hidden label of the box where a visitor asks for a feature in their own words",
  },
  askPlaceholder: {
    defaultMessage: "I wish it could…",
    id: "DbOFlcK8Nc",
    description:
      "Compare matrix: example text in the box where a visitor asks for a feature in their own words",
  },
  ask: {
    defaultMessage: "Ask",
    id: "jhlq/EywAS",
    description: "Compare matrix: button that answers the question typed beside it",
  },
  answerYes: {
    defaultMessage: "Yes, it does",
    id: "d9XKYlQ4Q9",
    description:
      "Compare matrix: answer to a visitor’s question when Hyperlocalise has the feature",
  },
  answerPartial: {
    defaultMessage: "Partly",
    id: "Rs3ErB7ihc",
    description:
      "Compare matrix: answer to a visitor’s question when Hyperlocalise has part of the feature",
  },
  answerNo: {
    defaultMessage: "No, not today",
    id: "8qDwQvHUT8",
    description:
      "Compare matrix: answer to a visitor’s question when Hyperlocalise doesn’t have the feature",
  },
  answerUnknown: {
    defaultMessage: "We don’t know that one yet",
    id: "QzSNYvR6zj",
    description: "Compare matrix: answer when a visitor’s question matches nothing",
  },
  answerUnknownHelp: {
    defaultMessage: "Try other words, or ask the people who build it.",
    id: "jzjG3X0/Se",
    description: "Compare matrix: shown when a visitor’s question matches nothing",
  },
  contact: {
    defaultMessage: "Ask the team",
    id: "r04ubbndr3",
    description: "Compare matrix: link to the contact page, after a question without an answer",
  },
  seeIt: {
    defaultMessage: "See it in the matrix",
    id: "RjHxl19Pjs",
    description: "Compare matrix: button that scrolls to the row that answers a visitor’s question",
  },
  howItWorks: {
    defaultMessage: "See how it works",
    id: "+by4HzdQ5+",
    description: "Compare matrix: link to the documentation of a feature",
  },
  filters: {
    defaultMessage: "Which features to show",
    id: "mU3rrd3nir",
    description: "Compare matrix: name of the group of filter buttons, for screen readers",
  },
  filterAll: {
    defaultMessage: "Everything",
    id: "ZsvBJtxL2O",
    description: "Compare matrix: filter button, followed by a count: show every feature",
  },
  filterOnly: {
    defaultMessage: "Only found here",
    id: "qSS70AFX0v",
    description:
      "Compare matrix: filter button, followed by a count: show features found only in Hyperlocalise",
  },
  filterAsked: {
    defaultMessage: "People asked others for it",
    id: "ULsYUi0EDl",
    description:
      "Compare matrix: filter button, followed by a count: show features that users of other platforms asked for",
  },
  filterShared: {
    defaultMessage: "Everyone has it",
    id: "XFHgMMyf/D",
    description:
      "Compare matrix: filter button, followed by a count: show features that Hyperlocalise and every other platform have",
  },
  filterAhead: {
    defaultMessage: "Where they are ahead",
    id: "U/F5Mp2MXT",
    description:
      "Compare matrix: filter button, followed by a count: show features that other platforms have and Hyperlocalise doesn’t",
  },
  rowHint: {
    defaultMessage: "Select a row for the evidence",
    id: "q6V2d3OXbk",
    description:
      "Compare matrix: hint in the corner of the table when each row opens to its sources",
  },
  rowHintNotes: {
    defaultMessage: "Select a row for the details",
    id: "eUds24j5Mq",
    description:
      "Compare matrix: hint in the corner of the table when each row opens to short notes",
  },
  compareWith: {
    defaultMessage: "Compare with",
    id: "qTohD215d/",
    description:
      "Compare matrix: hidden label of the menu that chooses the other product on a phone",
  },
  yes: {
    defaultMessage: "Yes",
    id: "HgrPNSx1F2",
    description: "Compare matrix: the product has the feature",
  },
  partial: {
    defaultMessage: "Partly",
    id: "X8vIZGog51",
    description: "Compare matrix: the product has part of the feature",
  },
  no: {
    defaultMessage: "No",
    id: "H6akmDeV50",
    description: "Compare matrix: the product doesn’t have the feature",
  },
  unknown: {
    defaultMessage: "Not found",
    id: "6Vq5jcwJD6",
    description:
      "Compare matrix: we looked for the feature in the product’s documentation and did not find it",
  },
  youAsked: {
    defaultMessage: "You asked",
    id: "9fCHl+H0s2",
    description: "Compare matrix: mark on a row that answered the visitor’s question",
  },
  askedFor: {
    defaultMessage: "Asked for",
    id: "8t9idv+xiH",
    description:
      "Compare matrix: button in a cell where users of that platform asked for the feature. It opens their words",
  },
  source: {
    defaultMessage: "Source",
    id: "VwTa0tWlOS",
    description: "Compare matrix: link to the page a claim came from.",
  },
  voice: {
    defaultMessage: "{role}, about {platform}",
    id: "xlXDVsYcPa",
    description:
      "Compare matrix: who wrote a quote, without a date. {role} is for example Translator",
  },
  voiceDated: {
    defaultMessage: "{role}, about {platform}, {date}",
    id: "Ej4OOo06fB",
    description:
      "Compare matrix: who wrote a quote and when. {role} is for example Translator, {date} a month and year",
  },
  readIt: {
    defaultMessage: "Read it",
    id: "cw1wa4xhzj",
    description: "Compare matrix: link to the review or request that a quote comes from",
  },
});
