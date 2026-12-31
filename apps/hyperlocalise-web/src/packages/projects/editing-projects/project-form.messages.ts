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

export const projectFormMessages = defineMessages({
  nameRequired: {
    defaultMessage: "Enter a project name.",
    id: "CD6wBOEO9D",
    description: "Validation error when the project name is empty",
  },
  nameTooLong: {
    defaultMessage: "Shorten the project name to 200 characters or fewer.",
    id: "NEr20jJWjm",
    description: "Validation error when the project name exceeds 200 characters",
  },
  descriptionTooLong: {
    defaultMessage: "Shorten the description to 10,000 characters or fewer.",
    id: "uDh4KTI0I2",
    description: "Validation error when the project description exceeds 10,000 characters",
  },
  translationContextTooLong: {
    defaultMessage: "Shorten the style guide to 20,000 characters or fewer.",
    id: "mWI/4mVXaL",
    description: "Validation error when translation context exceeds 20,000 characters",
  },
  invalidSourceLocale: {
    defaultMessage: "Choose a source language.",
    id: "93NL2rksv7",
    description: "Validation error when the source locale is invalid",
  },
  sourceInTargets: {
    defaultMessage: "Remove the source language from target languages.",
    id: "Ckj4EV6/3p",
    description: "Validation error when the source locale is also selected as a target",
  },
  targetLocalesRequired: {
    defaultMessage: "Choose at least one target language.",
    id: "7v+sUHL6Xs",
    description: "Validation error when no valid target locales are selected",
  },
  invalidIdentifier: {
    defaultMessage: "Use 1 to 10 letters or numbers, starting with a letter, such as HL.",
    id: "R8ebeOgaCf",
    description: "Validation error when the project issue identifier is invalid",
  },
  noLocalesConfigured: {
    defaultMessage: "No languages configured",
    id: "ALUDH1+WKB",
    description: "Summary when a project has no source or target locales",
  },
  localeSummary: {
    defaultMessage: "{source} → {targets}",
    id: "y0gXcEiYv6",
    description: "Summary of a project’s source locale and target locales",
  },
});
