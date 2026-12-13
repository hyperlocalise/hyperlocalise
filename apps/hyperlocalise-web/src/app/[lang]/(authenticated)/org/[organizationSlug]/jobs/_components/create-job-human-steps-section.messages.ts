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

export const createJobHumanStepsSectionMessages = defineMessages({
  heading: {
    defaultMessage: "Human steps",
    id: "oBf7KkUlNL",
    description: "Heading of the create-job section that applies a job template",
  },
  templateLabel: {
    defaultMessage: "Job template",
    id: "2KuhOJ+K5Z",
    description: "Label of the job template select in the create-job dialog",
  },
  noTemplate: {
    defaultMessage: "None (this job only)",
    id: "5NL9aQ/Ika",
    description: "Job template option in the create-job dialog: no human steps after the job",
  },
  loadFailed: {
    defaultMessage: "Couldn't load job templates.",
    id: "ukRsSm4hsW",
    description: "Error shown when the create-job dialog can't load job templates",
  },
  aiHeadHint: {
    defaultMessage:
      "This template starts with AI translation, so it makes the AI job itself. The title, task type and assignees above aren't used.",
    id: "WPizZij5sX",
    description: "Hint in the create-job dialog when the chosen job template starts with AI",
  },
  translateHeadHint: {
    defaultMessage:
      "This template starts with a person translating, so it makes no AI job. The title, task type and assignees above aren't used.",
    id: "Y/AZWpRWfT",
    description:
      "Hint in the create-job dialog when the chosen job template starts with a translate step for a person",
  },
  afterJobHint: {
    defaultMessage: "The steps come after this job, one chain per file and language.",
    id: "dUolGcdypW",
    description: "Hint in the create-job dialog when the job template's steps follow the new job",
  },
  stepAssignmentLabel: {
    defaultMessage: "Who does {step}",
    id: "IvUXfyij/l",
    description: "Label of the assignment for a job template step chosen when the job is created",
  },
  stepTranslate: {
    defaultMessage: "Translate",
    id: "JcRQeiE7XA",
    description: "Name of a translate step of a job template in the create-job dialog",
  },
  stepPostEdit: {
    defaultMessage: "Post-edit",
    id: "6vEnW8K8/o",
    description: "Name of a post-edit step of a job template in the create-job dialog",
  },
  stepProofread: {
    defaultMessage: "Proofread",
    id: "fc+Pz7znHF",
    description: "Name of a proofread step of a job template in the create-job dialog",
  },
  stepAiTranslate: {
    defaultMessage: "AI translation",
    id: "QmlcHIyFgv",
    description: "Name of the AI translation job a job template starts with, in the preview",
  },
  stepThisJob: {
    defaultMessage: "This job",
    id: "F7QpIrSp83",
    description: "Name of the job being created, first in a job template preview chain",
  },
  previewLabel: {
    defaultMessage: "Preview",
    id: "0ph7tazgmY",
    description: "Accessible label of the job template preview in the create-job dialog",
  },
  previewPending: {
    defaultMessage: "Choose files and languages to see the chains.",
    id: "CO9GJXDrlL",
    description: "Job template preview text before files and languages are chosen",
  },
  previewLoading: {
    defaultMessage: "Checking the template…",
    id: "eqMmiKPzSL",
    description: "Job template preview text while the dry run runs",
  },
  previewSummary: {
    defaultMessage: "{files} × {locales} → {chains}, {jobs}",
    id: "c7DojeJajw",
    description:
      "Job template preview: files times languages gives chains and jobs; each value is a counted phrase",
  },
  previewFiles: {
    defaultMessage: "{count, plural, one {# file} other {# files}}",
    id: "vJlOXa9rCH",
    description: "Job template preview: number of files",
  },
  previewLocales: {
    defaultMessage: "{count, plural, one {# language} other {# languages}}",
    id: "85LOmiL+9B",
    description: "Job template preview: number of languages",
  },
  previewChains: {
    defaultMessage: "{count, plural, one {# chain} other {# chains}}",
    id: "+csBsuW5Yf",
    description: "Job template preview: number of chains, one per file and language",
  },
  previewJobs: {
    defaultMessage: "{count, plural, one {# job} other {# jobs}}",
    id: "OLuRvASwJA",
    description: "Job template preview: number of jobs applying the template makes",
  },
  previewChainSteps: {
    defaultMessage: "Each chain: {steps}",
    id: "p+KKghdL+S",
    description: "Job template preview: the steps of every chain, in order",
  },
  previewFailed: {
    defaultMessage: "Couldn't check the template.",
    id: "t1AOzmjUJB",
    description: "Fallback error when the job template preview fails",
  },
  fillAssignments: {
    defaultMessage: "Say who does each step to see the preview.",
    id: "aB3QkH5B4d",
    description: "Job template preview text while a step's assignment is incomplete",
  },
});
