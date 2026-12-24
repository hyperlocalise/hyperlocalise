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

export const createTranslationJobDialogMessages = defineMessages({
  title: {
    defaultMessage: "Translate with agent",
    id: "u8IfkaHCSY",
    description: "Title of the create translation job dialog",
  },
  description: {
    defaultMessage: "Queue an AI translation agent for {path}.",
    id: "A1hnwLDiLO",
    description: "Description of the create translation job dialog, with the source file path",
  },
  thisFile: {
    defaultMessage: "this file",
    id: "dEC5aeY5Wt",
    description: "Fallback path label when the source file path is missing",
  },
  noTargetLocales: {
    defaultMessage: "Add target locales in project settings before creating translation jobs.",
    id: "/hT2cIKUSb",
    description: "Hint when the project has no target locales configured for agent translation",
  },
  sourceLocaleLabel: {
    defaultMessage: "Source locale",
    id: "3SLTb8lWnJ",
    description: "Label for the project source locale in the create translation job dialog",
  },
  targetLocalesLabel: {
    defaultMessage: "Target locales",
    id: "05cAoYwBUA",
    description: "Label for the target locale multi-select in the create translation job dialog",
  },
  searchLocales: {
    defaultMessage: "Search locales…",
    id: "qkPZNDSLGU",
    description: "Search placeholder for the target locale multi-select",
  },
  selectAll: {
    defaultMessage: "Select all",
    id: "QNHryjPIoo",
    description: "Select every project target locale in the create translation job dialog",
  },
  clear: {
    defaultMessage: "Clear",
    id: "ewsaDXY90W",
    description: "Clear every selected target locale in the create translation job dialog",
  },
  noMatchingLocales: {
    defaultMessage: "No matching locales.",
    id: "yRdJTRKT7s",
    description: "Empty state when locale search matches no project target locales",
  },
  removeLocale: {
    defaultMessage: "Remove {locale}",
    id: "Oipi2K2qqU",
    description: "Accessible label for removing a selected target locale chip",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "v1ru55p+vf",
    description: "Cancel button in the create translation job dialog footer",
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
    defaultMessage: "Select at least one target locale.",
    id: "8kFDR1/eiv",
    description: "Validation error when creating a translation job without target locales",
  },
  forceUntranslated: {
    defaultMessage: "Force translate untranslated strings",
    id: "Jf8jVutxI7",
    description: "Checkbox to ignore translation memory and send untranslated strings to the agent",
  },
  forceUntranslatedDescription: {
    defaultMessage:
      "Skip translation memory and the project's pre-translation settings. The agent translates empty and rejected strings. Existing translations stay.",
    id: "nMe3QpZZvE",
    description: "Explains the force-translate untranslated strings option",
  },
  pretranslationOverride: {
    defaultMessage: "Change pre-translation for this job",
    id: "OmdeTkR4uP",
    description: "Checkbox that lets one job use its own pre-translation settings",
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
    defaultMessage: "Translation agent is running",
    id: "Q5whbwkMF+",
    description: "Toast when a translation agent job is created successfully",
  },
});
