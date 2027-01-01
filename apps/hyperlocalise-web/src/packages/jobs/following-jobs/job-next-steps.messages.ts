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

export const jobNextStepsMessages = defineMessages({
  related: {
    defaultMessage: "Related",
    id: "pmKY1r2vUC",
    description: "Heading of the job side panel group with the work that depends on this job",
  },
  nextStep: {
    defaultMessage: "Next step",
    id: "u4OZDzjLHy",
    description: "Job status panel row for the jobs that start after this job",
  },
  nextStepCount: {
    defaultMessage: "{count, plural, one {# job} other {# jobs}}",
    id: "g4hfrQcg6P",
    description: "Job status panel: how many open jobs come after this job",
  },
  waits: {
    defaultMessage: "Waits for this job",
    id: "TBrPSMF/Tc",
    description: "Job status panel: the next job opens once this one is done",
  },
  statusWaiting: {
    defaultMessage: "Waiting",
    id: "6pR0jkV3v6",
    description: "Accessible label of a job status panel row that has not started",
  },
  statusNeeded: {
    defaultMessage: "Needs a person",
    id: "8MxlRenhYF",
    description:
      "Accessible label of a job status panel row that waits for someone to do something",
  },
  statusWorking: {
    defaultMessage: "In progress",
    id: "ph+WhCpysS",
    description: "Accessible label of a job status panel row that an agent is working on",
  },
  translate: {
    defaultMessage: "Translate",
    id: "TBPSgdtReQ",
    description: "Name of the next job in a job's side panel, when it has no title of its own",
  },
  edit: {
    defaultMessage: "Post-edit",
    id: "0Itxv391Jw",
    description: "Name of the next job in a job's side panel, when it has no title of its own",
  },
  proofread: {
    defaultMessage: "Proofread",
    id: "+3yhRbrxwS",
    description: "Name of the next job in a job's side panel, when it has no title of its own",
  },
  job: {
    defaultMessage: "Job",
    id: "718GMC3PZI",
    description: "Name of the next job in a job's side panel, when it has no title and is no task",
  },
  agent: {
    defaultMessage: "Agent",
    id: "8nhgK85o5e",
    description: "Job side panel: the agent has the next job",
  },
  nobody: {
    defaultMessage: "Nobody yet",
    id: "oHUFfG9FIP",
    description: "Job side panel: no person has the next job",
  },
  you: {
    defaultMessage: "You",
    id: "/m9ksGfpfq",
    description: "Job side panel: the person who reads it has the next job",
  },
});
