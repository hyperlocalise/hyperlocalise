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
    defaultMessage: "No strings match your search.",
    id: "KUW3Df0Imj",
    description: "Empty state when CAT queue search returns no segments",
  },
  emptyFilterResults: {
    defaultMessage: "No strings match this filter.",
    id: "OjqGpj5pY7",
    description: "Empty state when CAT queue status filter returns no segments",
  },
});

export const noStringsReasonMessages = defineMessages({
  emptyQueue: {
    defaultMessage: "No strings in queue.",
    id: "8M314qXY9o",
    description: "Empty state when the CAT translation queue has no segments",
  },
  extractingSegments: {
    defaultMessage: "Extracting strings…",
    id: "AJopTCCaLX",
    description: "Empty CAT queue while source-file ingest is still extracting keys",
  },
  ingestFailed: {
    defaultMessage: "String extraction failed.",
    id: "P4PK0vE1SW",
    description: "Empty CAT queue when source-file ingest failed without a stored error",
  },
  ingestFailedWithReason: {
    defaultMessage: "String extraction failed: {error}",
    id: "bfJ+p4L8x9",
    description: "Empty CAT queue when source-file ingest failed with a stored error",
  },
});
