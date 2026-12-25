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

export const noMatchingStringsMessages = defineMessages({
  emptySearchResults: {
    defaultMessage: "No segments match your search.",
    id: "ypyJIGOXrt",
    description: "Empty state when CAT queue search returns no segments",
  },
  emptyFilterResults: {
    defaultMessage: "No segments match this filter.",
    id: "oY/dfpDvR7",
    description: "Empty state when CAT queue status filter returns no segments",
  },
});

export const noStringsReasonMessages = defineMessages({
  emptyQueue: {
    defaultMessage: "No segments in queue.",
    id: "WrdM0sMy06",
    description: "Empty state when the CAT translation queue has no segments",
  },
  extractingSegments: {
    defaultMessage: "Extracting segments…",
    id: "LSOvRPa3l7",
    description: "Empty CAT queue while source-file ingest is still extracting keys",
  },
  ingestFailed: {
    defaultMessage: "Segment extraction failed.",
    id: "UmTWkWzuia",
    description: "Empty CAT queue when source-file ingest failed without a stored error",
  },
  ingestFailedWithReason: {
    defaultMessage: "Segment extraction failed: {error}",
    id: "mmKO3H+Z1c",
    description: "Empty CAT queue when source-file ingest failed with a stored error",
  },
});
