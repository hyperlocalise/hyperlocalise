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

export const jobPropertiesMessages = defineMessages({
  taskTypeLabel: {
    defaultMessage: "Task type",
    id: "AIsMxGkzgi",
    description: "Label for the job task type select",
  },
  taskTypeTranslation: {
    defaultMessage: "Translation",
    id: "EYRqZtZx0G",
    description: "Job task type option for translation",
  },
  taskTypeProofread: {
    defaultMessage: "Proofread",
    id: "kV6HE87ScC",
    description: "Job task type option for proofread",
  },
  scopeLabel: {
    defaultMessage: "Strings",
    id: "x6LjHwe2fK",
    description: "Create job dialog string scope picker label",
  },
  scopeAll: {
    defaultMessage: "All strings",
    id: "iGzuILkk3L",
    description: "String scope: every string of the picked files",
  },
  scopeUntranslated: {
    defaultMessage: "Untranslated only",
    id: "ndylEFLrbk",
    description: "String scope: strings missing a translation in a picked language",
  },
  scopeUnapproved: {
    defaultMessage: "Not approved yet",
    id: "X25q1Cuo1f",
    description: "String scope: strings not approved in a picked language",
  },
  scopeAllHint: {
    defaultMessage: "One job per file",
    id: "9BvLDSnpzf",
    description: "Hint under the All strings scope option",
  },
  scopeFilteredHint: {
    defaultMessage: "One job holding just these strings",
    id: "bXzbTgctxE",
    description: "Hint under the filtered string scope options",
  },
  reviewStepLabel: {
    defaultMessage: "Then proofread",
    id: "SXBUHRjqVN",
    description: "Create job dialog toggle that adds a proofread task after the AI translation",
  },
  reviewStepHint: {
    defaultMessage: "Opens once translation is done",
    id: "2aMkeJ/l4y",
    description: "Hint explaining when the follow-up proofread task opens",
  },
  reviewerLabel: {
    defaultMessage: "Proofreader",
    id: "zTcWRWpUvb",
    description: "Create job dialog picker for who proofreads after translation",
  },
  splitByWordsLabel: {
    defaultMessage: "Split by words",
    id: "LlNP/7x6yd",
    description:
      "Create job dialog toggle that gives each picked person a part of the files' strings with about as many words, instead of whole files",
  },
  searchTaskTypes: {
    defaultMessage: "Change task type…",
    id: "zGP7W5zJR+",
    description: "Search field above the task types in the New job dialog",
  },
  taskTypeTranslationHint: {
    defaultMessage: "Write the text in other languages",
    id: "wXdUVVJFLz",
    description: "Under the task type Translation in the New job dialog",
  },
  taskTypeProofreadHint: {
    defaultMessage: "Check and approve translations",
    id: "Eq9tYzHfIz",
    description: "Under the task type Proofread in the New job dialog",
  },
  searchScopes: {
    defaultMessage: "Change strings…",
    id: "9DEmkigg6Z",
    description: "Search field above the choice of strings in the New job dialog",
  },
  searchReviewers: {
    defaultMessage: "Search people and teams",
    id: "qsXju+lfqk",
    description: "Search field above who can proofread in the New job dialog",
  },
  noReviewStep: {
    defaultMessage: "No proofread step",
    id: "zQ8NofzfTA",
    description:
      "First choice of the proofreader in the New job dialog: nobody proofreads after the translation",
  },
  reviewBy: {
    defaultMessage: "Then proofread by {name}",
    id: "2ttFqLODi6",
    description:
      "Value of the proofreader field in the New job dialog. {name} is a person or a team, such as French reviewers (first to claim)",
  },
  splitLabel: {
    defaultMessage: "Split",
    id: "xCbi5ce5Mx",
    description:
      "Name of the field in the New job dialog that says how several people share the work",
  },
  splitByFiles: {
    defaultMessage: "Split by files",
    id: "M8DMAgzKuT",
    description: "Way to share a job between several people: each gets whole files",
  },
  splitByFilesHint: {
    defaultMessage: "Whole files, about as many strings each",
    id: "ojIA6EG1/Q",
    description: "Under Split by files in the New job dialog",
  },
  splitByWordsHint: {
    defaultMessage: "In file order, about as many words each",
    id: "Fi7puacvQW",
    description: "Under Split by words in the New job dialog. A file can be cut in parts",
  },
  searchSplits: {
    defaultMessage: "Change how it is split…",
    id: "9nS39Zfu8B",
    description: "Search field above the ways to share a job in the New job dialog",
  },
});
