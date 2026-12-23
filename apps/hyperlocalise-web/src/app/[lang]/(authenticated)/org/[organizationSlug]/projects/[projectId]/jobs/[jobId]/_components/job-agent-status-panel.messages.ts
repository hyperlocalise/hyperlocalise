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

export const jobAgentStatusPanelMessages = defineMessages({
  panel: {
    defaultMessage: "Job status",
    id: "RqbuDgRYW6",
    description: "Accessible name of the panel beside an agent translation job",
  },
  status: {
    defaultMessage: "Status",
    id: "lKWAgSiUVu",
    description: "Heading of the job status panel group with the state of the job",
  },
  people: {
    defaultMessage: "People and agents",
    id: "DkDHbqrGYz",
    description: "Heading of the job status panel group with who works on the job",
  },
  translation: {
    defaultMessage: "Translation",
    id: "BgbL3nrJKA",
    description: "Heading of the job status panel group with how far the translation is",
  },
  agents: {
    defaultMessage: "Agents",
    id: "j1yFO9HDK5",
    description: "Job status panel row for the agents that work on the job",
  },
  waitingToStart: {
    defaultMessage: "Waiting to start",
    id: "9VpaoERBeO",
    description: "Job status panel: the agent has not started its run yet",
  },
  nextStep: {
    defaultMessage: "Next step",
    id: "gfgSL4R6wN",
    description: "Job status panel row for the tasks that start after this job",
  },
  nextStepCount: {
    defaultMessage: "{count, plural, one {# task} other {# tasks}}",
    id: "tpVfI/ac7f",
    description: "Job status panel: how many open tasks come after this job",
  },
  locales: {
    defaultMessage: "Locales",
    id: "0DrKSDgV5q",
    description: "Job status panel row for how many target locales are translated",
  },
  localesDone: {
    defaultMessage: "{done} of {total}",
    id: "ezF7H31HGn",
    description: "Job status panel: how many target locales are translated, for example 2 of 3",
  },
  localesBar: {
    defaultMessage: "{done} done, {failed} failed, {working} in progress, {waiting} waiting",
    id: "owuBK6jkpW",
    description: "Accessible label of the bar that shows the state of every target locale",
  },
  localeRemaining: {
    defaultMessage: "{count, plural, one {# string left} other {# strings left}}",
    id: "yW/Uctqwu+",
    description: "Job status panel: how many strings of a failed locale were not translated",
  },
  moreLocales: {
    defaultMessage: "{count, plural, one {# more locale} other {# more locales}}",
    id: "LSi8OcxHw7",
    description: "Job status panel: button that lists the target locales not shown yet",
  },
  glossary: {
    defaultMessage: "Glossary",
    id: "6f2445qT6l",
    description: "Job status panel row for the glossary terms the agent uses",
  },
  glossaryTerms: {
    defaultMessage: "{count, plural, =0 {No terms} one {# term} other {# terms}}",
    id: "BvSs6PSeqE",
    description: "Job status panel: how many glossary terms the agent loaded",
  },
  strings: {
    defaultMessage: "Strings",
    id: "gJojPwZ99Q",
    description: "Job status panel row for the strings the agent found to translate",
  },
  loading: {
    defaultMessage: "Loading",
    id: "T+zkjc5CPv",
    description: "Job status panel: the agent is loading this now",
  },
  statusWaiting: {
    defaultMessage: "Waiting",
    id: "6pR0jkV3v6",
    description: "Accessible label of a job status panel row that has not started",
  },
  statusWorking: {
    defaultMessage: "In progress",
    id: "ph+WhCpysS",
    description: "Accessible label of a job status panel row that an agent is working on",
  },
  statusFinished: {
    defaultMessage: "Finished",
    id: "hJBVN5VEi9",
    description: "Accessible label of a job status panel row that is finished",
  },
  statusFailed: {
    defaultMessage: "Failed",
    id: "juQLnQBwK7",
    description: "Accessible label of a job status panel row that failed",
  },
  statusStopped: {
    defaultMessage: "Stopped",
    id: "kX7sE8ELzM",
    description: "Accessible label of a job status panel row that ended without a result",
  },
});
