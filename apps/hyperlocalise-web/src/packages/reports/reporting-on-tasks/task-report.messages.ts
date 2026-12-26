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

export const taskReportMessages = defineMessages({
  intro: {
    id: "Tp0pXKmYsc",
    defaultMessage:
      "This whole job, whatever its dates. Days use UTC. Counts update about every 15 minutes.",
    description: "Line at the top of a job's Report tab",
  },
  openInReports: {
    id: "XRp2gNORh4",
    defaultMessage: "Open in Reports",
    description: "Link from a job's Report tab to the project's Reports page",
  },
  unitsToTranslate: {
    id: "yM4p5a3T+j",
    defaultMessage: "{unit} to translate",
    description: "Job report card: the job's units in the chosen step, such as Words to translate",
  },
  unitsDetail: {
    id: "XfEzga7XIQ",
    defaultMessage: "{source} unique · {languages}",
    description:
      "Detail under the units card: how many of the units are unique source text, then how many languages, already worded",
  },
  languagesCount: {
    id: "TDpdU9cX39",
    defaultMessage: "{count, plural, one {# language} other {# languages}}",
    description: "How many languages a job goes into",
  },
  unitsToReview: {
    id: "8bTmASCSp0",
    defaultMessage: "{unit} to review",
    description:
      "Job report card on the review step: the job's units to review, such as Words to review",
  },
  finished: {
    id: "i1khZvNWZ/",
    defaultMessage: "Finished",
    description: "Job report card: the job's units finished in the chosen step",
  },
  finishedDetail: {
    id: "Lt16Kw/AJE",
    defaultMessage: "{step} step",
    description: "Detail under the finished card: the step, such as Translation step",
  },
  progress: {
    id: "acH/xRGgaB",
    defaultMessage: "Progress",
    description: "Job report card: the share of the job's units finished in the chosen step",
  },
  progressDetail: {
    id: "JgN2yIWRO1",
    defaultMessage: "Of this job's work in the step",
    description: "Detail under the progress card",
  },
  approved: {
    id: "7JdAyMrDe3",
    defaultMessage: "Approved",
    description: "Job report card: the share of the job's translated units that were reviewed",
  },
  approvedDetail: {
    id: "03rrLWXxWp",
    defaultMessage: "Of this job's strings sent for review",
    description: "Detail under the approved card",
  },
  estimatedCost: {
    id: "lc5nZSBnif",
    defaultMessage: "Estimated cost",
    description: "Job report card: what the job costs, finished or not",
  },
  stillToCome: {
    id: "xxQx2WVSK6",
    defaultMessage: "{amount} still to come",
    description: "Detail under the estimated cost card: what the unfinished work will still cost",
  },
  incomplete: {
    id: "+ZMg3bOljT",
    defaultMessage:
      "Some work has no rate, no time estimate or no match band, so the cost is not exact.",
    description: "Detail under the estimated cost card when some prices are missing",
  },
  stepCost: {
    id: "+Rnh2zxLNj",
    defaultMessage: "{amount} {step}",
    description:
      "Part of the estimated cost card's detail: one step's cost, e.g. '$12.86 translation'",
  },
  notPriced: {
    id: "lUdEYSWIv7",
    defaultMessage: "Not priced",
    description: "Shown instead of a cost when no rate applies to any of the job's work",
  },
  noRate: {
    id: "TYsPY0QXhj",
    defaultMessage: "No rate",
    description: "Rate cell of a language the job's card and its budget's card have no line for",
  },
  rateColumn: {
    id: "e058Ku4ma7",
    defaultMessage: "Rate",
    description: "Column heading: the rate that prices a language's work on the job",
  },
  noEstimateNote: {
    id: "oRGYu0s9C5",
    defaultMessage:
      "A language is priced by the hour and the job has no time estimate, so its cost is missing.",
    description: "Note under a job's match analysis when an hourly line has no time estimate",
  },
  matchAnalysis: {
    id: "jWs736e05/",
    defaultMessage: "Match analysis",
    description: "Title of the job's table of units by match band",
  },
  matchAnalysisDetail: {
    id: "p6L5ZMWx/L",
    defaultMessage: "Bands show how much the translation memory covered when the work arrived.",
    description: "Subtitle of the job's match analysis table",
  },
  tableLabel: {
    id: "OwQX0EUzke",
    defaultMessage: "Job match analysis",
    description: "Accessible name of the job's match analysis table",
  },
  stepSwitch: {
    id: "z5AXV2MPvj",
    defaultMessage: "Step",
    description: "Accessible name of the switch between the translation and review steps",
  },
  languageColumn: {
    id: "wNTnMH8vtk",
    defaultMessage: "Language",
    description: "Column heading: the target language",
  },
  totalColumn: {
    id: "M3xdpXieqW",
    defaultMessage: "Total",
    description: "Column heading: all of a language's units",
  },
  finishedColumn: {
    id: "5AnbFvcAwF",
    defaultMessage: "Finished",
    description: "Column heading: a language's finished units",
  },
  weightedColumn: {
    id: "rgJhnMN/fW",
    defaultMessage: "Weighted",
    description: "Column heading: units after the rate card's match discounts",
  },
  costColumn: {
    id: "S8iM/+Di8W",
    defaultMessage: "Cost",
    description: "Column heading: what a language costs",
  },
  noWords: {
    id: "DGzDjW5Gn8",
    defaultMessage: "Reports has nothing for this step of the job yet.",
    description: "Shown when the job has no units in the chosen step",
  },
  counting: {
    id: "c/n7wHfkIK",
    defaultMessage:
      "Reports is still counting this job's strings. They usually show within a minute.",
    description: "Shown on a new job's Report tab until its strings have been counted",
  },
  countingFailed: {
    id: "iLD8f0HNzI",
    defaultMessage:
      "Couldn't count this job's strings. Its words and estimate are missing until a later count succeeds.",
    description: "Shown on a job's Report tab when counting its strings failed",
  },
  bandsMissing: {
    id: "Zr0jTWZ8bO",
    defaultMessage:
      "Some strings have no match band: the translation memory couldn't be read when they were counted. They are priced as new work.",
    description:
      "Note under a job's match analysis when some strings were counted without a match band",
  },
  timeLogged: {
    id: "ah676/iTxZ",
    defaultMessage: "Time logged",
    description: "Title of the job's logged time",
  },
  timeSummary: {
    id: "eUWJ/5uWKk",
    defaultMessage: "{duration} by {people}",
    description:
      "Subtitle of the job's logged time: the total, then how many people, already worded",
  },
  peopleCount: {
    id: "PatbUgdWQn",
    defaultMessage: "{count, plural, one {# person} other {# people}}",
    description: "How many people logged time",
  },
  ownTimeOnly: {
    id: "+YIs+b4kQq",
    defaultMessage: "Only your own entries are listed.",
    description: "Note under the time table for roles that see only their own time",
  },
  logTime: {
    id: "ue7ZmkP6+W",
    defaultMessage: "Log time",
    description: "Button that opens the dialog for logging time on the job",
  },
  timeLabel: {
    id: "/wLuKOqHtH",
    defaultMessage: "Time logged on this job",
    description: "Accessible name of the job's time table",
  },
  dayColumn: {
    id: "wbsC74Hb0J",
    defaultMessage: "Day",
    description: "Column heading: the day the time was spent",
  },
  personColumn: {
    id: "kRTpEdy6V8",
    defaultMessage: "Person",
    description: "Column heading: who logged the time",
  },
  stepColumn: {
    id: "G483RkGMWe",
    defaultMessage: "Step",
    description: "Column heading: the step",
  },
  timeColumn: {
    id: "2oznX2lci4",
    defaultMessage: "Time",
    description: "Column heading: the time spent",
  },
  noteColumn: {
    id: "BB3vZ37Hlg",
    defaultMessage: "Note",
    description: "Column heading: the note on a time entry",
  },
  actionsColumn: {
    id: "vb1o8usNaW",
    defaultMessage: "Actions",
    description: "Column heading, read by screen readers only: the buttons for a row",
  },
  edit: {
    id: "uPw9H782Mo",
    defaultMessage: "Edit",
    description: "Button that opens a dialog to change a row",
  },
  editTimeLabel: {
    id: "L7mkKGAfM9",
    defaultMessage: "Edit time logged on {day}",
    description: "Accessible name of the edit button for a time entry",
  },
  noTime: {
    id: "ltUgp5U+dJ",
    defaultMessage: "No time logged on this job yet.",
    description: "Shown when the job has no time entries",
  },
  pricing: {
    id: "ubBlUvd0ZM",
    defaultMessage: "Job pricing",
    description: "Title of the job's own rate card, time estimate and fixed fee for each step",
  },
  pricingDetail: {
    id: "Apg0fSNb0e",
    defaultMessage:
      "This job's own rate card, time estimate or fixed fee. A step without a card of its own is priced by its project budget's card. Each step's pricing can change until work on it starts.",
    description: "Subtitle of the job pricing section",
  },
  pricingLabel: {
    id: "cgVHcC+sSB",
    defaultMessage: "Job pricing by step",
    description: "Accessible name of the job pricing table",
  },
  rateCardColumn: {
    id: "pVaTp7jcY+",
    defaultMessage: "Rate card",
    description: "Column heading: the job's own rate card for the step",
  },
  estimateColumn: {
    id: "i4A8tgsl1c",
    defaultMessage: "Time estimate",
    description: "Column heading: how long the step is expected to take",
  },
  feeColumn: {
    id: "YFD3L1P1B+",
    defaultMessage: "Fixed fee",
    description: "Column heading: a fixed price for the step, instead of rates",
  },
  pricedCard: {
    id: "9LhH/qmimS",
    defaultMessage: "{card} · prices of {date}",
    description: "Rate card cell: the card's name, then the day its prices were taken",
  },
  ended: {
    id: "degIrrbTJJ",
    defaultMessage: "Job ended",
    description:
      "Shown instead of the edit button when the job has ended, so its pricing can no longer change",
  },
  fixedFeeCell: {
    id: "o9I/4jb96w",
    defaultMessage: "Fixed fee",
    description: "Cost cell of a language whose step is priced at a fixed fee for the whole job",
  },
  fixedFeeNote: {
    id: "8XVncESK3f",
    defaultMessage:
      "This step has a fixed fee of {amount} for the whole job, counted in the total.",
    description: "Note under the match analysis when the step is priced at a fixed fee",
  },
  locked: {
    id: "RASl2I0Pxg",
    defaultMessage: "Work started",
    description: "Shown instead of the edit button when a step's pricing can no longer change",
  },
  setPricing: {
    id: "XvBjQyJqqk",
    defaultMessage: "Set pricing",
    description: "Button that opens the dialog for a step's pricing",
  },
  setPricingLabel: {
    id: "vTHCl13pkg",
    defaultMessage: "Set pricing for the {step} step",
    description: "Accessible name of the set pricing button for one step",
  },
});
