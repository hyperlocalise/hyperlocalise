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

export const jobToolbarMessages = defineMessages({
  allJobs: {
    defaultMessage: "All jobs",
    id: "Y15cx+Dnaw",
    description: "View above a list of jobs that shows jobs of every status",
  },
  searchLabel: {
    defaultMessage: "Search",
    id: "FgpL0Qp0e5",
    description: "Accessible label for the jobs list search field",
  },
  searchPlaceholder: {
    defaultMessage: "Jobs, providers, languages, assignees...",
    id: "4sDXxvrDH/",
    description: "Placeholder text in the jobs search field",
  },
  statusLabel: {
    defaultMessage: "Status",
    id: "P041ZEKjF5",
    description: "Label for the jobs list status filter",
  },
  availabilityLabel: {
    defaultMessage: "Availability",
    id: "MXgRVvKnB6",
    description: "Jobs list filter for jobs nobody has yet. Its only value is Available to me",
  },
  availableToMe: {
    defaultMessage: "Available to me",
    id: "jPx954VCgu",
    description:
      "Value of the Availability filter on the jobs list: only jobs nobody has yet that the reader can claim",
  },
});
