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

export const taskAssignmentOptionsMessages = defineMessages({
  modeDirect: {
    defaultMessage: "One person",
    id: "sKl9yjSMhp",
    description: "Option for who does a job: one chosen person",
  },
  modeClaim: {
    defaultMessage: "First to claim it",
    id: "To4/rgEOdN",
    description: "Option: anyone in the chosen people and teams can claim the job",
  },
  modeClaimHint: {
    defaultMessage: "Everyone below sees the job, and the first to claim it does it.",
    id: "W5S42H+psO",
    description: "Explains the First to claim it option for who does a job",
  },
  modeAuto: {
    defaultMessage: "Assign automatically",
    id: "V1ZPcl5Ly6",
    description: "Option: Hyperlocalise gives the job to one of the chosen people when it opens",
  },
  modeAutoHint: {
    defaultMessage: "Hyperlocalise chooses one of the people below when the job opens.",
    id: "WLt7T0ozcH",
    description: "Explains the Assign automatically option for who does a job",
  },
  strategyLabel: {
    defaultMessage: "How to choose",
    id: "BQ9M5OjYTE",
    description: "Label of the select for how Hyperlocalise picks the person it assigns",
  },
  strategyLeastBusy: {
    defaultMessage: "Least busy",
    id: "ZOgh3tFN+j",
    description: "Auto-assign option: the person with the fewest open jobs",
  },
  strategyLeastBusyHint: {
    defaultMessage: "The person with the fewest open jobs.",
    id: "fq3qo8p5az",
    description: "Explains the Least busy option for picking a person",
  },
  strategyRoundRobin: {
    defaultMessage: "Take turns",
    id: "4f23FkgaXT",
    description: "Auto-assign option: each person in turn",
  },
  strategyRoundRobinHint: {
    defaultMessage: "Each person in turn.",
    id: "4NW7eZoiTU",
    description: "Explains the Take turns option for picking a person",
  },
  strategyFirst: {
    defaultMessage: "First in the list",
    id: "D3KnlHLD7X",
    description: "Auto-assign option: the first person in the list who can take it",
  },
  strategyFirstHint: {
    defaultMessage: "The first person below who can take it.",
    id: "yEgqOwi8P9",
    description: "Explains the First in the list option for picking a person",
  },
  assigneesLabel: {
    defaultMessage: "People and teams",
    id: "Gz/fuSBfur",
    description: "Label of the list of people and teams a job is for",
  },
  choicesFailed: {
    defaultMessage: "Couldn't load the people and teams",
    id: "vkwrLmctEq",
    description: "In the list of people and teams to add to a job, when it did not load",
  },
  claimWithinLabel: {
    defaultMessage: "Remind after hours",
    id: "QJQkY1f+cC",
    description:
      "Label of the number of hours after which people are reminded of a job that nobody has",
  },
  claimWithinNever: {
    defaultMessage: "Never",
    id: "pKVtrXEpEI",
    description: "In the empty field for the number of hours: nobody is reminded",
  },
  claimWithinHelp: {
    defaultMessage:
      "If nobody has the job by then, we tell the person who made it and the localization managers.",
    id: "3DoUMJ0VWm",
    description:
      "Help under the number of hours after which people are reminded of a job that nobody has",
  },
});
