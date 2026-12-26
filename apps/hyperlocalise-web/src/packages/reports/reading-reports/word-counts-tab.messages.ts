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

export const wordCountsTabMessages = defineMessages({
  chartTitle: {
    id: "h//olRg5WR",
    defaultMessage: "Volume over time",
    description: "Title of the chart of words over time on the Word counts tab",
  },
  chartArrived: {
    id: "m511Tx3pYg",
    defaultMessage: "{unit} that arrived.",
    description:
      "Start of the volume chart's subtitle; unit is Words, Strings, Characters or Characters with spaces",
  },
  chartFinished: {
    id: "zh0FmhKnEx",
    defaultMessage: "{unit} finished.",
    description:
      "Start of the volume chart's subtitle; unit is Words, Strings, Characters or Characters with spaces",
  },
  chartRankedProjects: {
    id: "d8cIu66K7q",
    defaultMessage: "The five largest projects on their own, the rest as Other.",
    description: "Part of the volume chart's subtitle when it is split by project",
  },
  chartRankedLanguages: {
    id: "0Plddkx1xl",
    defaultMessage: "The five largest languages on their own, the rest as Other.",
    description: "Part of the volume chart's subtitle when it is split by language",
  },
  chartPerTask: {
    id: "gik6BD/OR6",
    defaultMessage: "A string in more than one job counts in each.",
    description:
      "Part of the volume chart's subtitle when it shows work that arrived split by job step",
  },
  chartDays: {
    id: "dSYoXf1ZmK",
    defaultMessage: "Days are in UTC.",
    description: "End of the volume chart's subtitle when each bar is a day",
  },
  chartWeeks: {
    id: "nzarT0LezW",
    defaultMessage: "Weeks start on {weekday}, UTC.",
    description:
      "End of the volume chart's subtitle when each bar is a week; weekday is the name of a day, such as Monday",
  },
  chartMonths: {
    id: "RIo5f8K5b1",
    defaultMessage: "Months are in UTC.",
    description: "End of the volume chart's subtitle when each bar is a month",
  },
  chartPartial: {
    id: "5fi40yEK9q",
    defaultMessage: "A bar at either end counts only the days within these dates.",
    description:
      "End of the volume chart's subtitle when its first or last week or month is not wholly within the chosen dates",
  },
  chartSummary: {
    id: "PSOebgndAU",
    defaultMessage: "{unit} from {from} to {to}, {total} in all: {parts}",
    description:
      "Accessible summary of the volume chart; parts lists each series with its total, such as 'Translate: 1,200, Proofread: 300'",
  },
  chartSummaryPart: {
    id: "p5c3yRL3tU",
    defaultMessage: "{name}: {count}",
    description: "One series in the volume chart's accessible summary: its name and total",
  },
  otherSeries: {
    id: "olyAMClAtW",
    defaultMessage: "Other",
    description: "Chart series: every project or language outside the largest five",
  },
  splitBy: {
    id: "xrpEZKmKg+",
    defaultMessage: "Split by",
    description: "Accessible name of the switch for what the volume chart splits each bar by",
  },
  splitProject: {
    id: "xunumski1w",
    defaultMessage: "Project",
    description: "Switch option: split the volume chart by project",
  },
  splitLanguage: {
    id: "2UkCldKrBp",
    defaultMessage: "Language",
    description: "Switch option: split the volume chart by target language",
  },
  splitBand: {
    id: "dmuUuHeEhY",
    defaultMessage: "Match band",
    description: "Switch option: split the volume chart by how closely the memory matched",
  },
  splitTaskStep: {
    id: "kX8C/yIkkr",
    defaultMessage: "Job step",
    description:
      "Switch option: split the volume chart by what each job is for (translate, post-edit, proofread)",
  },
  barLength: {
    id: "g9CgwTP/g8",
    defaultMessage: "Each bar",
    description: "Accessible name of the switch for how long each bar of the volume chart covers",
  },
  perDay: {
    id: "vUpaRCOaDt",
    defaultMessage: "Day",
    description: "Switch option: one bar per day",
  },
  perWeek: {
    id: "Bqnz/kegRF",
    defaultMessage: "Week",
    description: "Switch option: one bar per week",
  },
  perMonth: {
    id: "IGV7fp+8Wg",
    defaultMessage: "Month",
    description: "Switch option: one bar per month",
  },
  tierExact: {
    id: "tcERRXsJX4",
    defaultMessage: "100% and repetitions",
    description: "Chart series: exact memory matches and text repeated within the work",
  },
  tierHigh: {
    id: "Il86AJwkAb",
    defaultMessage: "95–99%",
    description: "Chart series: memory matches from 95 to 99 percent",
  },
  tierFuzzy: {
    id: "dJlHvgegsd",
    defaultMessage: "75–94%",
    description: "Chart series: memory matches from 75 to 94 percent",
  },
  tierLow: {
    id: "KyCxU8oF0o",
    defaultMessage: "50–74%",
    description: "Chart series: memory matches from 50 to 74 percent",
  },
  tierNew: {
    id: "SHi/1IAYoy",
    defaultMessage: "New and not matched",
    description:
      "Chart series: text with no memory match of 50 percent or more, or whose memory could not be read",
  },
  bandsTitle: {
    id: "m/ztao2VI0",
    defaultMessage: "Match bands",
    description: "Title of the list of each match band's share of the word counts",
  },
  bandsDetail: {
    id: "0D0RSYOy2x",
    defaultMessage: "{unit} in each band, as the table's total counts them.",
    description:
      "Subtitle of the match band list; unit is Words, Strings, Characters or Characters with spaces",
  },
  whichWords: {
    id: "+A4wJ1M5iF",
    defaultMessage: "Which words",
    description: "Accessible name of the switch between words that arrived and words finished",
  },
  arrived: {
    id: "zm9BDqNIqk",
    defaultMessage: "Arrived",
    description: "Switch option: words that arrived in the dates",
  },
  finished: {
    id: "krjDqQcSBp",
    defaultMessage: "Finished",
    description: "Switch option: words finished in the dates",
  },
  groupBy: {
    id: "+zER5/YCnN",
    defaultMessage: "Group by",
    description: "Accessible name of the switch between grouping by project and by job",
  },
  byProject: {
    id: "YkwSAxcqlH",
    defaultMessage: "By project",
    description: "Switch option: one row per project and language",
  },
  byTask: {
    id: "NRP5DAfLGg",
    defaultMessage: "By job",
    description: "Switch option: one row per job and language",
  },
  byWeek: {
    id: "YbYXjpZ0kP",
    defaultMessage: "By week",
    description: "Switch option: one row per week, project and language",
  },
  byLanguage: {
    id: "tc7k+8PSRk",
    defaultMessage: "By language",
    description: "Switch option: one row per target language, across projects",
  },
  byTaskStep: {
    id: "pLrklV0Ufs",
    defaultMessage: "By job step",
    description:
      "Switch option: one row per job step (translate, post-edit, proofread) and language",
  },
  weekColumn: {
    id: "7CPlHFJKgc",
    defaultMessage: "Week",
    description: "Column heading: the week, by its first day",
  },
  weekOf: {
    id: "7QbUDcVrNj",
    defaultMessage: "Week of {date}",
    description: "A week in the word counts table, by its first day",
  },
  projectColumn: {
    id: "awb3jIA7pt",
    defaultMessage: "Project",
    description: "Column heading: the project",
  },
  taskColumn: {
    id: "Bpj2PrY4mV",
    defaultMessage: "Job",
    description: "Column heading: the job",
  },
  taskStepColumn: {
    id: "mmweX/EPil",
    defaultMessage: "Job step",
    description: "Column heading: what the work's job is for (translate, post-edit, proofread)",
  },
  languageColumn: {
    id: "wNTnMH8vtk",
    defaultMessage: "Language",
    description: "Column heading: the target language",
  },
  totalColumn: {
    id: "ALSsJ0tpm6",
    defaultMessage: "Total",
    description: "Column heading: the row's total",
  },
  noTask: {
    id: "RNSO0H3ZhN",
    defaultMessage: "No job (content editor)",
    description: "Row for work saved in the content editor outside any job",
  },
  deletedTask: {
    id: "ml0p07MBwt",
    defaultMessage: "Deleted job",
    description: "Row for a job that no longer exists",
  },
  arrivedNote: {
    id: "jdQpL3Ol9L",
    defaultMessage:
      "{unit} that arrived in these dates, by match band. Each string counts once per language, in its current version.",
    description: "Note above the word counts table when showing work that arrived",
  },
  finishedNote: {
    id: "D7GsIrrRnU",
    defaultMessage:
      "{unit} finished in these dates, by match band, each time a string was finished.",
    description: "Note above the word counts table when showing finished work",
  },
  perTaskNote: {
    id: "ufOkBRfnRd",
    defaultMessage:
      "A string held by more than one job counts in each job's row, so the rows can add up to more than the total.",
    description:
      "Note above the word counts table when showing work that arrived grouped by job or by job step",
  },
  tableLabel: {
    id: "TmuH5whY3N",
    defaultMessage: "Word counts",
    description: "Accessible name of the word counts table",
  },
});
