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

export const workspaceJobQualityCheckMessages = defineMessages({
  loadFailed: {
    defaultMessage: "Couldn't load the quality check",
    id: "+dDx9xKNQ3",
    description: "Title of the notice shown when a job's quality check could not be read",
  },
  checkTitle: {
    defaultMessage: "Quality check: {job}",
    id: "iBM8lD9btj",
    description:
      "Name of the task that a reviewer gets to check some strings of a finished job. {job} is the name of that job",
  },
  restTitle: {
    defaultMessage: "Proofread the rest: {job}",
    id: "GUOEegjG2m",
    description:
      "Name of the proofread task on the strings that a quality check did not look at. {job} is the name of the checked job",
  },
});
