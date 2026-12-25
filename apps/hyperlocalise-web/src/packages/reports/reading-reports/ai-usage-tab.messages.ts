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
"use client";

import { defineMessages } from "react-intl";

export const aiUsageTabMessages = defineMessages({
  callsColumn: {
    id: "uCDllPtZvA",
    defaultMessage: "Runs",
    description: "Column heading: billed uses of AI",
  },
  inputColumn: {
    id: "2PDVG4rXQ7",
    defaultMessage: "Input tokens",
    description: "Column heading: tokens sent to the model",
  },
  outputColumn: {
    id: "1OvUY7tBML",
    defaultMessage: "Output tokens",
    description: "Column heading: tokens the model returned",
  },
  noAiUsage: {
    id: "LgOdyUATt4",
    defaultMessage: "No AI was used in these dates with these filters.",
    description: "Shown when there is no AI usage",
  },
  groupBy: {
    id: "Zty8d4Y6Q8",
    defaultMessage: "Group by",
    description: "Label of the AI usage table's first grouping",
  },
  thenBy: {
    id: "u+flYkWbmL",
    defaultMessage: "Then by",
    description: "Label of the AI usage table's second grouping",
  },
  thenByNone: {
    id: "ZzV0hKLWlE",
    defaultMessage: "Nothing",
    description: "Second grouping option: no second grouping",
  },
  chartMeasure: {
    id: "Ph0FvVI41z",
    defaultMessage: "Chart shows",
    description: "Accessible name of the switch for what the AI usage chart measures",
  },
  measure_tokens: {
    id: "/wIWjD2LD2",
    defaultMessage: "Tokens",
    description:
      "AI usage chart option: every token billing counted, input, output, cached and reasoning",
  },
  measure_characters: {
    id: "zR8+RSpxK/",
    defaultMessage: "Characters",
    description:
      "AI usage chart option: source characters translated by Lara, a machine translation engine",
  },
  measure_calls: {
    id: "DH4SBHdjfp",
    defaultMessage: "Runs",
    description: "AI usage chart option: billed uses of AI",
  },
  measure_charge: {
    id: "aVfxD0nSAA",
    defaultMessage: "AI credit",
    description: "AI usage chart option: plan AI credit used",
  },
  chartPerDay: {
    id: "xDMUZiSwLO",
    defaultMessage: "AI usage per day",
    description: "Title of the AI usage chart, day by day",
  },
  chartPerWeek: {
    id: "AYzHzw5eZq",
    defaultMessage: "AI usage per week",
    description: "Title of the AI usage chart, week by week",
  },
  empty_tokens: {
    defaultMessage: "No tokens used in these dates",
    id: "1LyIKXxGC1",
    description: "In place of the AI usage chart when it has nothing to show for this measure",
  },
  empty_characters: {
    defaultMessage: "No characters translated in these dates",
    id: "C13aXfncWK",
    description: "In place of the AI usage chart when it has nothing to show for this measure",
  },
  empty_calls: {
    defaultMessage: "No AI calls in these dates",
    id: "kGJiVUqGSA",
    description: "In place of the AI usage chart when it has nothing to show for this measure",
  },
  empty_charge: {
    defaultMessage: "No AI credit used in these dates",
    id: "pUaTr+oTsr",
    description: "In place of the AI usage chart when it has nothing to show for this measure",
  },
  chartDetail: {
    id: "S/om+96e8o",
    defaultMessage: "Grouped by {dimension}, largest first, past the fifth as Other. Days are UTC.",
    description:
      "Subtitle of the AI usage chart; dimension is the name of a detail, such as Area or Model",
  },
  chartSummary: {
    id: "slXSkb5/Gg",
    defaultMessage: "{measure} from {from} to {to}: {total}",
    description: "Accessible summary of the AI usage chart",
  },
  otherGroup: {
    id: "IauUy2whYL",
    defaultMessage: "Other",
    description: "Chart series: every group outside the largest five",
  },
  tableTitle: {
    id: "pXVDdwBd+I",
    defaultMessage: "Breakdown",
    description: "Title of the AI usage table",
  },
  tableDetail: {
    id: "DK4GxTemCY",
    defaultMessage: "Choose a row to narrow the tab to it.",
    description: "Subtitle of the AI usage table",
  },
  narrowTo: {
    id: "lV1uls2wmK",
    defaultMessage: "Show only {name}",
    description: "Accessible name of a button that narrows AI usage to one row",
  },
  charactersColumn: {
    id: "262q0IRSRT",
    defaultMessage: "Characters",
    description:
      "Column heading: source characters translated by Lara, a machine translation engine",
  },
  imagesColumn: {
    id: "qTqRADscBS",
    defaultMessage: "Images",
    description: "Column heading: images made with AI",
  },
  videosColumn: {
    id: "GmgO3Kp7gv",
    defaultMessage: "Videos",
    description: "Column heading: videos made with AI",
  },
  chargeColumn: {
    id: "lIOUrpz16b",
    defaultMessage: "AI credit",
    description: "Column heading: plan AI credit billing recorded",
  },
  calls: {
    id: "yQ7tyKyCdt",
    defaultMessage: "AI runs",
    description:
      "AI usage card: billed uses of AI, each a task, automation run, chat turn or single request",
  },
  characters: {
    id: "NoEOvrnlQo",
    defaultMessage: "Characters translated",
    description:
      "AI usage card: source characters translated by Lara, a machine translation engine",
  },
  charactersDetail: {
    id: "2gMT4NwpBa",
    defaultMessage: "Source text sent to Lara, counted once for each target language",
    description: "Detail under the characters card; Lara is a machine translation engine",
  },
  images: {
    id: "0j4Nbqpy8B",
    defaultMessage: "Images made",
    description: "AI usage card: images made with AI",
  },
  videos: {
    id: "vhU0viUlLj",
    defaultMessage: "Videos made",
    description: "AI usage card: videos made with AI",
  },
  charge: {
    id: "JOb5Bubrx0",
    defaultMessage: "AI credit used",
    description: "AI usage card: plan AI credit billing recorded for the AI used",
  },
  chargeDetail: {
    id: "+zda51bOsT",
    defaultMessage: "As billing recorded it, for AI through Hyperlocalise",
    description: "Detail under the AI credit used card",
  },
  ownKeyCharge: {
    id: "SOILzo2Mm+",
    defaultMessage: "Own key",
    description:
      "Charge cell for calls that all used the workspace's own provider key, which costs no plan credit",
  },
  belowOneCent: {
    id: "VRF9pR5hpD",
    defaultMessage: "Under {amount}",
    description:
      "Charge shown for an amount above zero but below one cent; amount is one cent, as money",
  },
  notRecorded: {
    id: "dRAnpDEjDR",
    defaultMessage: "Not recorded",
    description: "Charge cell when billing has recorded no charge for the calls",
  },
  someNotRecorded: {
    id: "Jq8P8koF7y",
    defaultMessage: "{count, plural, one {# not recorded} other {# not recorded}}",
    description:
      "Under an AI credit amount: how many runs, images or videos have no credit recorded by billing",
  },
  unrecordedNote: {
    id: "5zGLoyn2ds",
    defaultMessage:
      "{count, plural, one {# run, image or video has no AI credit recorded by billing, so AI credit used leaves it out.} other {# runs, images or videos have no AI credit recorded by billing, so AI credit used leaves them out.}}",
    description: "Note under the AI usage cards",
  },
  ownKeyNote: {
    id: "SI78vK8CbA",
    defaultMessage:
      "{count, plural, one {# run, image or video used your own provider key, which uses no plan credit.} other {# runs, images or videos used your own provider key, which uses no plan credit.}}",
    description: "Note under the AI usage cards",
  },
  planCreditLink: {
    id: "NI3llQMoXS",
    defaultMessage: "Plan credit and allowance",
    description: "Link from AI usage to the billing page's plan usage",
  },
  removeFilter: {
    id: "QvlJLJrsTw",
    defaultMessage: "Remove filter: {dimension}",
    description:
      "Accessible name of the button that removes an AI usage filter; dimension is the name of a detail, such as Model",
  },
  callsDetail: {
    id: "yAZ3Vc7BoF",
    defaultMessage: "Each a task, automation run, chat turn or single request that used AI",
    description: "Detail under the AI runs card",
  },
  tokens: {
    id: "78hTefWIZ0",
    defaultMessage: "Tokens",
    description: "AI usage card: every token billing counted, input, output, cached and reasoning",
  },
  tokensDetail: {
    id: "+92OE+qwxB",
    defaultMessage: "{input} input · {output} output · {other} cache and reasoning",
    description: "Detail under the tokens card: the token counts, already formatted",
  },
  cacheAndReasoningColumn: {
    id: "C9xyZ9SY4i",
    defaultMessage: "Cache and reasoning",
    description: "Column heading: cached input tokens and reasoning tokens billing counted",
  },
  narrowToUnder: {
    id: "UFniVaKlF7",
    defaultMessage: "Show only {name} under {group}",
    description: "Accessible name of a button that narrows AI usage to a row within a group",
  },
  underGroup: {
    id: "FRI1iIuOU/",
    defaultMessage: "{group}:",
    description: "Read before a row within a group, for screen readers; group is the group's name",
  },
});
