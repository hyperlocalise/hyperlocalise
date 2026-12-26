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

export const contentEditorFormatChecksMessages = defineMessages({
  emptyChecks: {
    defaultMessage: "No format or QA checks for this segment yet.",
    id: "UAby6HY7Nw",
    description: "Empty state when a CAT segment has no format or QA checks",
  },
  statusPass: {
    defaultMessage: "Passed",
    id: "pV6OSYt6fC",
    description: "Label for a CAT format check that passed",
  },
  statusWarn: {
    defaultMessage: "Check",
    id: "92YYrAXEnO",
    description: "Label for a CAT format check that needs attention",
  },
  statusFail: {
    defaultMessage: "Issue",
    id: "deD7TAf/DJ",
    description: "Label for a CAT format check that failed",
  },
  wordAdded: {
    defaultMessage: "“{word}” is in {dictionary} now.",
    id: "3TkJxeyULa",
    description:
      "In the list of checks, under “Added”, for two seconds after a word that spelling flagged was added to the named dictionary",
  },
});
