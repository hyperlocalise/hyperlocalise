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

export const assignmentDialogMessages = defineMessages({
  addAssignmentTitle: {
    defaultMessage: "Add {flag} to a variant",
    id: "pFmSJolCC6",
    description: "Title of the dialog for adding a flag to a variant",
  },
  editAssignmentTitle: {
    defaultMessage: "Edit {variant}",
    id: "igXHbX5gOk",
    description: "Title of the dialog for editing a flag assignment",
  },
  pickExperiment: {
    defaultMessage: "Experiment",
    id: "OelBHPTmB9",
    description: "Label of the experiment field in the assignment dialog",
  },
  pickExperimentPlaceholder: {
    defaultMessage: "Choose an experiment",
    id: "Z/2eLMCgBV",
    description: "Placeholder of the experiment field in the assignment dialog",
  },
  pickVariantPlaceholder: {
    defaultMessage: "Choose a variant",
    id: "IwdCK/Z3j5",
    description: "Placeholder of the variant field in the assignment dialog",
  },
  noFreeVariant: {
    defaultMessage: "Every variant of this experiment already has this flag.",
    id: "6+8nq3lfzV",
    description: "Shown when a flag is on every variant of the chosen experiment",
  },
  assignmentEnabled: {
    defaultMessage: "Turn the flag on for this variant",
    id: "uXJ1U1Mt/D",
    description: "Label of the switch in the assignment dialog",
  },
  assignmentValue: {
    defaultMessage: "JSON value",
    id: "EPjqpIFHuZ",
    description: "Label of the JSON field in the assignment dialog",
  },
  assignmentValueHint: {
    defaultMessage: "Optional. Apps get it with the flag.",
    id: "aWTc7VJymd",
    description: "Hint of the JSON field in the assignment dialog",
  },
  add: {
    defaultMessage: "Add",
    id: "gZFesxJdmA",
    description: "Saves a new flag assignment",
  },
});
