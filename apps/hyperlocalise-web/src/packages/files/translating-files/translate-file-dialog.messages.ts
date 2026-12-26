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

export const translateFileDialogMessages = defineMessages({
  title: {
    defaultMessage: "Translate with agent",
    id: "u8IfkaHCSY",
    description: "Title of the create translation job dialog",
  },
  description: {
    defaultMessage: "The agent translates the file in the background.",
    id: "BVjZQ82b0l",
    description:
      "Description of the dialog that has the agent translate a file, for screen readers",
  },
  thisFile: {
    defaultMessage: "this file",
    id: "dEC5aeY5Wt",
    description: "Fallback path label when the source file path is missing",
  },
  noTargetLocales: {
    defaultMessage: "Add target languages in project settings before creating translation jobs.",
    id: "iEe2t/IMOT",
    description: "Hint when the project has no target locales configured for agent translation",
  },
  targetLocalesLabel: {
    defaultMessage: "Target languages",
    id: "oUMr8GGUB0",
    description: "Label for the target locale multi-select in the create translation job dialog",
  },
  submit: {
    defaultMessage: "Translate with agent",
    id: "ODozvMZNye",
    description: "Submit button in the create translation job dialog footer",
  },
  uploadSourceRequired: {
    defaultMessage: "Upload a source file before creating a translation job.",
    id: "GAAFtsnydJ",
    description: "Validation error when creating a job without a stored source file",
  },
  unsupportedFormat: {
    defaultMessage: "This file format is not supported for translation jobs.",
    id: "vX1tuXTEO/",
    description: "Validation error when the source file format cannot be translated",
  },
  localesRequired: {
    defaultMessage: "Choose at least one target language.",
    id: "QsAH9jPrz4",
    description: "Beside the buttons while no target locale is chosen",
  },
  forceUntranslated: {
    defaultMessage: "Skip it",
    id: "UXmgQMLXn6",
    description:
      "Pre-translation option: ignore translation memory and send untranslated strings to the agent",
  },
  forceUntranslatedDescription: {
    defaultMessage:
      "Skip translation memory and the project's pre-translation settings. The agent translates empty and rejected strings. Existing translations stay.",
    id: "nMe3QpZZvE",
    description: "Explains the force-translate untranslated strings option",
  },
  pretranslationOverride: {
    defaultMessage: "Change for this job",
    id: "95NcJxuXig",
    description: "Pre-translation option: this job uses its own settings",
  },
  pretranslationOverrideDescription: {
    defaultMessage: "Starts from the project's settings. Changes apply to this job only.",
    id: "+C3B/Oy2VP",
    description: "Explains the per-job pre-translation override",
  },
  createFailed: {
    defaultMessage: "Couldn't create the translation job",
    id: "rnBZqVK72H",
    description: "Fallback error when creating a translation job fails",
  },
  createSuccess: {
    defaultMessage: "Translation started",
    id: "j0QDzRHhgB",
    description:
      "Shown for two seconds on the row of a file after a job to translate it was created",
  },
  fileLabel: {
    defaultMessage: "File",
    id: "vWC9c6TzC9",
    description: "Label for the file that the agent translates",
  },
  localesPlaceholder: {
    defaultMessage: "Add target languages",
    id: "4qZEPq1NvP",
    description: "Shown while no target locale is chosen",
  },
  modelLabel: {
    defaultMessage: "Model",
    id: "iiSEGPR6U0",
    description: "Label for the model that translates the file",
  },
  pretranslationLabel: {
    defaultMessage: "Pre-translation",
    id: "z+lWLOuz8J",
    description:
      "Label for whether translation memory fills strings before the agent translates the rest",
  },
  pretranslationProject: {
    defaultMessage: "Project settings",
    id: "zFiAbee3ki",
    description: "Pre-translation option: use the settings of the project",
  },
  pretranslationProjectHelp: {
    defaultMessage:
      "Translation memory fills what it can, as set in the project. The agent translates the rest.",
    id: "qkqKM6QkMc",
    description: "Explains the pre-translation option that uses the settings of the project",
  },
  close: {
    defaultMessage: "Close",
    id: "xMzkJJkJFn",
    description: "Closes the dialog when the file can't be translated",
  },
});
