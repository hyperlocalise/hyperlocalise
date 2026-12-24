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

export const reportsPageMessages = defineMessages({
  loadFailed: {
    id: "M40zw/nsoU",
    defaultMessage: "This report could not be loaded.",
    description: "Error shown when a section of the Reports page fails to load",
  },
  refreshFailed: {
    id: "m6d0KfiqLJ",
    defaultMessage: "These figures could not be refreshed, so they may be out of date.",
    description: "Warning above figures on the Reports page when reloading them fails",
  },
  reportsBusy: {
    id: "xk6Ug/3teq",
    defaultMessage: "Reports is busy. Try again in a moment.",
    description: "Error shown when a section of the Reports page waited too long for its turn",
  },
  reportTooSlow: {
    id: "WoSyZZEH6N",
    defaultMessage: "This took too long to load. Try again, or narrow the report's filters.",
    description: "Error shown when a section of the Reports page took too long to read",
  },
  saveFailed: {
    id: "onN6IuR7qo",
    defaultMessage: "This could not be saved.",
    description: "Error shown when saving something on the Reports page fails",
  },
  downloadFailed: {
    id: "VGEYYw48AE",
    defaultMessage: "This could not be downloaded.",
    description: "Error shown when a CSV download from the Reports page fails",
  },
  retry: {
    id: "yeQSCFltFQ",
    defaultMessage: "Try again",
    description: "Button that loads a failed Reports section again",
  },
  title: {
    id: "0OJc7+rkfv",
    defaultMessage: "Reports",
    description: "Heading of the Reports page",
  },
  recordingSince: {
    id: "XvgtToCdk/",
    defaultMessage: "Recording since {date}",
    description: "Status line of the Reports page: when Reports began recording for the workspace",
  },
  notRecording: {
    id: "C+pVy0SsnP",
    defaultMessage: "Nothing recorded yet",
    description: "Status line of the Reports page before anything has been recorded",
  },
  aboutFigures: {
    id: "w8cUj9GlZc",
    defaultMessage: "About these figures",
    description: "Accessible name of the button that explains how the Reports figures are counted",
  },
  utcDays: {
    id: "qsnlm9OO0o",
    defaultMessage: "Days and weeks use UTC.",
    description: "Note on the Reports page: days and weeks are UTC days",
  },
  groupOverview: {
    id: "kzB29vPyzq",
    defaultMessage: "Overview",
    description: "Reports tab: what was done in the chosen dates",
  },
  groupOutput: {
    id: "iZP5T1j4Xm",
    defaultMessage: "Output",
    description: "Reports tab grouping word counts and AI usage",
  },
  groupPeople: {
    id: "IhDH7jqoiK",
    defaultMessage: "People",
    description: "Reports tab grouping contributors and logged time",
  },
  groupMoney: {
    id: "zMAqAdu/oX",
    defaultMessage: "Money",
    description: "Reports tab grouping costs, cost estimates and budgets",
  },
  viewsLabel: {
    id: "vh6ruZTydJ",
    defaultMessage: "View",
    description: "Accessible name of the list of reports within one Reports tab",
  },
  filters: {
    id: "K1MRv38zLH",
    defaultMessage: "Filters",
    description: "Button that opens the Reports page's less used filters",
  },
  activeFilter: {
    id: "XmHitYF7Or",
    defaultMessage: "{filter}: {value}",
    description: "A chosen Reports filter shown as a chip: the filter's name, then its value",
  },
  person: {
    id: "1XpdRlw1WD",
    defaultMessage: "Person",
    description: "Name of the Reports filter that limits Contributors to one workspace member",
  },
  onePerson: {
    id: "7deskdD33V",
    defaultMessage: "One member",
    description: "Value of the Person filter chip on Reports, set from the Members page",
  },
  removeFilter: {
    id: "Sm7h8rtC1v",
    defaultMessage: "Remove {filter} filter",
    description: "Accessible name of the button that clears one Reports filter",
  },
  clearFilters: {
    id: "sorU6QUdjy",
    defaultMessage: "Clear all",
    description: "Button that clears every Reports filter shown as a chip",
  },
  ownTimeOnly: {
    id: "+FItbgGdn4",
    defaultMessage:
      "You see the time you logged and the work you finished. The other reports are for admins and localization managers.",
    description:
      "Note on the Reports page for roles that cannot see what work costs: they only see their own time and work",
  },
  freshness: {
    id: "MtHbnOz2HY",
    defaultMessage: "Counts update about every 15 minutes.",
    description: "Note on the Reports page: how recent its figures are",
  },
  languagesLink: {
    id: "h/ydXnWprX",
    defaultMessage: "For the project's state now, see Languages on the project page",
    description: "Link from a project's Reports page to the Languages panel on its overview",
  },
  summaryPending: {
    id: "c3j6tppku4",
    defaultMessage:
      "Recent work is still being counted, so the latest numbers may be a little behind.",
    description: "Note on the Reports page while recent work has not been added to the report yet",
  },
  tabActivity: {
    id: "JdvRsJUXl6",
    defaultMessage: "Activity",
    description: "Reports tab: what was done in the chosen dates",
  },
  tabWords: {
    id: "S9c343DyDX",
    defaultMessage: "Word counts",
    description: "Reports tab: words by match band",
  },
  tabContributors: {
    id: "63DyMGYSwU",
    defaultMessage: "Contributors",
    description: "Reports tab: each person's finished work, time and pay",
  },
  tabTime: {
    id: "IHSbq/4pez",
    defaultMessage: "Time",
    description: "Reports tab: time logged and automated run time",
  },
  tabAi: {
    id: "Lfo/HfkA0U",
    defaultMessage: "AI usage",
    description: "Reports tab: AI calls, tokens and billing's charge",
  },
  tabCosts: {
    id: "7Lk6kDvXtT",
    defaultMessage: "Costs",
    description: "Reports tab: money spent",
  },
  tabEstimate: {
    id: "HU7m4FhTH/",
    defaultMessage: "Cost estimate",
    description: "Reports tab: what chosen tasks will cost",
  },
  tabBudgets: {
    id: "vrk+FdEagx",
    defaultMessage: "Budgets",
    description: "Reports tab: budgets per project",
  },
  tabsLabel: {
    id: "Rb4oe0xPau",
    defaultMessage: "Report",
    description: "Accessible name of the list of Reports tabs",
  },
  dates: {
    id: "pSyKKizgwi",
    defaultMessage: "Dates",
    description: "Label of the dates filter on the Reports page",
  },
  presetLastDays: {
    id: "VtTFKFJiDk",
    defaultMessage: "{days, plural, one {Last # day} other {Last # days}}",
    description: "Ready-made date range: the last N days, today included",
  },
  presetMonth: {
    id: "ZecH2g51/i",
    defaultMessage: "This month",
    description: "Ready-made date range: from the first of this month to today",
  },
  presetLastMonth: {
    id: "cTkw9PCgsF",
    defaultMessage: "Last month",
    description: "Ready-made date range: the whole of the month before this one",
  },
  presetQuarter: {
    id: "nANfsqdHl+",
    defaultMessage: "This quarter",
    description: "Ready-made date range: from the first day of this quarter to today",
  },
  presetAll: {
    id: "h5cYwVNzp2",
    defaultMessage: "Since Reports started",
    description: "Ready-made date range: from the day Reports started for the workspace to today",
  },
  presetRange: {
    id: "GANzcDgz1K",
    defaultMessage: "{preset} · {range}",
    description: "The dates filter's button: a ready-made range's name, then its dates",
  },
  readyRanges: {
    id: "HZagzO1nt1",
    defaultMessage: "Ready-made ranges",
    description: "Accessible name of the list of ready-made date ranges",
  },
  pickFirstDay: {
    id: "nWZHvhQ4eF",
    defaultMessage: "Choose the first day, then the last.",
    description: "Hint under the date range calendar before a day is chosen",
  },
  pickLastDay: {
    id: "YfhvSK4Uaq",
    defaultMessage: "Now choose the last day.",
    description: "Hint under the date range calendar once the first day is chosen",
  },
  from: {
    id: "Lmv9PfPFW0",
    defaultMessage: "From",
    description: "Label of the start date field",
  },
  to: {
    id: "sMZ1bcqcwH",
    defaultMessage: "To",
    description: "Label of the end date field",
  },
  project: {
    id: "WCaurzJ1Y5",
    defaultMessage: "Project",
    description: "Label of the project filter",
  },
  allProjects: {
    id: "ewsP3JcRhN",
    defaultMessage: "All projects",
    description: "Project filter option for every project",
  },
  task: {
    id: "k5QjkRGl89",
    defaultMessage: "Task",
    description: "Label of the single task filter",
  },
  tasks: {
    id: "zvs+2APiJD",
    defaultMessage: "Tasks",
    description: "Label of the filter that picks several tasks for an estimate",
  },
  allTasks: {
    id: "pdTOfp/hWL",
    defaultMessage: "All tasks",
    description: "Task filter option for every task",
  },
  searchTasks: {
    id: "IZNNOIJHQD",
    defaultMessage: "Search tasks",
    description: "Placeholder of the task search box",
  },
  tasksLoading: {
    id: "Ovk4GDZ87p",
    defaultMessage: "Loading tasks…",
    description: "Shown in the task search's list until the search has answered",
  },
  tasksLoadFailed: {
    id: "ZWJreBXSj3",
    defaultMessage: "Tasks could not be loaded.",
    description: "Error under the task search box when searching or looking up chosen tasks fails",
  },
  chosenTaskLoadFailed: {
    id: "XoKxgFHRSN",
    defaultMessage: "The chosen task could not be loaded.",
    description: "Error under the Reports filters when the task filter's task cannot be looked up",
  },
  taskNameLoading: {
    id: "XWuxDmw7pi",
    defaultMessage: "Loading…",
    description: "Stands for a chosen task's name while it is looked up",
  },
  taskNameUnknown: {
    id: "0xdXJCm2KN",
    defaultMessage: "Unknown task",
    description: "Stands for a chosen task's name when it was not found or could not be loaded",
  },
  noTasks: {
    id: "UWEiDJaeSZ",
    defaultMessage: "No tasks with Reports data match.",
    description: "Shown when the task search finds nothing",
  },
  removeTask: {
    id: "ES1w+nf4mo",
    defaultMessage: "Remove {task}",
    description: "Accessible name of the button that removes a chosen task",
  },
  taskStatusQueued: {
    id: "vbFd3KgPqU",
    defaultMessage: "Queued",
    description: "A task's state in the task picker",
  },
  taskStatusRunning: {
    id: "iO1SSVXmtH",
    defaultMessage: "Running",
    description: "A task's state in the task picker",
  },
  taskStatusWaitingForReview: {
    id: "IFClcgFpBl",
    defaultMessage: "Waiting for review",
    description: "A task's state in the task picker",
  },
  taskStatusSucceeded: {
    id: "4m7wCtv70C",
    defaultMessage: "Done",
    description: "A task's state in the task picker",
  },
  taskStatusCancelled: {
    id: "3hPd/lObFe",
    defaultMessage: "Cancelled",
    description: "A task's state in the task picker",
  },
  taskStatusFailed: {
    id: "IpkrdzOV2Q",
    defaultMessage: "Failed",
    description: "A task's state in the task picker",
  },
  clearTask: {
    id: "d9GlPy5r0y",
    defaultMessage: "Show all tasks",
    description: "Accessible name of the button that clears the chosen task",
  },
  language: {
    id: "yoyVExO9DC",
    defaultMessage: "Language",
    description: "Label of the language filter",
  },
  allLanguages: {
    id: "ruUpIx8wkL",
    defaultMessage: "All languages",
    description: "Language filter option for every language",
  },
  step: {
    id: "1NKpna4SEO",
    defaultMessage: "Step",
    description: "Label of the step filter",
  },
  stepTranslation: {
    id: "fZ3nfBt9mP",
    defaultMessage: "Translation",
    description: "The translation step of a task",
  },
  stepReview: {
    id: "RyeyBYrwhA",
    defaultMessage: "Review",
    description: "The review step of a task",
  },
  taskStepTranslate: {
    id: "1sNrHSCdFv",
    defaultMessage: "Translate",
    description: "What a task is for: translating from scratch",
  },
  taskStepPostEdit: {
    id: "xEggMJ8I+h",
    defaultMessage: "Post-edit",
    description: "What a task is for: editing machine translation",
  },
  taskStepProofread: {
    id: "cCr/fhUFwD",
    defaultMessage: "Proofread",
    description: "What a task is for: proofreading translations",
  },
  taskStepOther: {
    id: "4Y+Gg4iSBv",
    defaultMessage: "Other",
    description:
      "What a task is for when it is not translating, post-editing or proofreading, such as research or syncing",
  },
  rateCard: {
    id: "sYe95jJkmx",
    defaultMessage: "Rate card",
    description: "Label of the rate card filter",
  },
  noRateCards: {
    id: "CKJR347rd7",
    defaultMessage: "No rate cards yet",
    description: "Rate card filter text when the workspace has none",
  },
  manageRates: {
    id: "R5AurDxCCm",
    defaultMessage: "Manage rates",
    description: "Button that opens the rate cards panel for admins",
  },
  viewRates: {
    id: "WMV4olqj+c",
    defaultMessage: "View rates",
    description: "Button that opens the rate cards panel read-only",
  },
  unitWords: {
    id: "1lT931wc3f",
    defaultMessage: "Words",
    description: "Unit switch option: count words",
  },
  unitStrings: {
    id: "6dh6dF3EHq",
    defaultMessage: "Strings",
    description: "Unit switch option: count strings",
  },
  unitCharacters: {
    id: "6r8cuX3FOc",
    defaultMessage: "Characters",
    description: "Unit switch option: count characters without spaces",
  },
  unitCharactersWithSpaces: {
    id: "ctUsBvUQhx",
    defaultMessage: "Characters with spaces",
    description: "Unit switch option: count characters including spaces",
  },
  unitLabel: {
    id: "ccTvsJEnIB",
    defaultMessage: "Unit",
    description: "Accessible name of the unit switch",
  },
  band_repetition: {
    id: "LStr0RUzNf",
    defaultMessage: "Repetition",
    description: "Match band: strings repeated within the work",
  },
  band_101: {
    id: "QSHn1Glmxj",
    defaultMessage: "101% (in context)",
    description:
      "Match band: exact translation memory matches translated under the same string key and context",
  },
  band_100: {
    id: "CRO3i+O935",
    defaultMessage: "100%",
    description: "Match band: exact translation memory matches",
  },
  "band_95-99": {
    id: "Qn3K4+z1cy",
    defaultMessage: "95–99%",
    description: "Match band: near-exact translation memory matches",
  },
  "band_85-94": {
    id: "21BTHuKjSm",
    defaultMessage: "85–94%",
    description: "Match band: high fuzzy translation memory matches",
  },
  "band_75-84": {
    id: "fr8STrS4dG",
    defaultMessage: "75–84%",
    description: "Match band: fuzzy translation memory matches",
  },
  "band_50-74": {
    id: "ZmAOYHuvP1",
    defaultMessage: "50–74%",
    description: "Match band: low fuzzy translation memory matches",
  },
  band_new: {
    id: "0qhb2tQ4rM",
    defaultMessage: "New",
    description: "Match band: no useful translation memory match",
  },
  band_unavailable: {
    id: "Xu+vOrX3nX",
    defaultMessage: "Not matched",
    description: "Match band: strings that could not be compared with the translation memory",
  },
  previousPeriod: {
    id: "pQRCBKEJtT",
    defaultMessage: "previous {days, plural, one {day} other {# days}}",
    description: "The period a change is compared with: the same number of days just before",
  },
  belowOnePercent: {
    id: "h+xR1ab29F",
    defaultMessage: "under 1%",
    description: "A share above zero but under one percent",
  },
  aboveNinetyNinePercent: {
    id: "VgqRrRxHZ3",
    defaultMessage: "over 99%",
    description: "A share above 99 percent but not complete",
  },
  changeAgainstPrevious: {
    id: "vLHxLYllnD",
    defaultMessage: "{change} vs {previous}",
    description:
      "Change of a number against the previous period: the signed change, then the period it is compared with, such as +12% vs previous 28 days",
  },
  changePoints: {
    id: "CLpCQ8Q6NT",
    defaultMessage: "{change} {count, plural, one {point} other {points}} vs {previous}",
    description:
      "Change of a share in percentage points; change is the signed number, count its size, previous the period compared with",
  },
  changeUnavailable: {
    id: "zyXPWyhbra",
    defaultMessage: "No change to show",
    description: "Shown when there is nothing to compare a share with",
  },
  duration: {
    id: "z2YAHDPnDu",
    defaultMessage: "{hours} h {minutes} m",
    description: "A length of time in hours and minutes",
  },
  downloadCsv: {
    id: "nWSKQmdY9E",
    defaultMessage: "Download CSV",
    description: "Button that downloads a table as a CSV file",
  },
  previousPage: {
    id: "T538d2j6a5",
    defaultMessage: "Previous",
    description: "Button that shows the previous page of a table",
  },
  nextPage: {
    id: "Z05+60ddaD",
    defaultMessage: "Next",
    description: "Button that shows the next page of a table",
  },
  showingRows: {
    id: "WGbCyzb3ld",
    defaultMessage: "Showing {from}–{to} of {total}",
    description: "Which rows of a paged table are shown",
  },
  total: {
    id: "QZCevy1gP1",
    defaultMessage: "Total",
    description: "Label of a table's total row",
  },
  noData: {
    id: "eUDoVLjbvv",
    defaultMessage: "Nothing was recorded for these filters.",
    description: "Shown when a report has no rows",
  },
  noDataTitle: {
    id: "BeHj7U26Ab",
    defaultMessage: "No data",
    description: "Title shown when a report has no rows",
  },
  notCounted: {
    id: "bFTfiu1OIR",
    defaultMessage:
      "{count, plural, one {# string} other {# strings}} could not be counted, so they are left out.",
    description: "Note under a table when some strings' words or characters could not be counted",
  },
});
