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
import type { ContentEditorFormatCheck } from "@/packages/strings/describing-strings/string-types";

const CONCORDANCE_FAILED_PREFIX = "concordance-failed-";
const CONTEXT_LOOKUP_FAILED_PREFIX = "context-lookup-failed-";

/** The check that says a string's memory and glossary lookup failed. */
export function concordanceFailedCheckId(segmentId: string) {
  return `${CONCORDANCE_FAILED_PREFIX}${segmentId}`;
}

/** The check that says a string's context lookup failed. */
export function contextLookupFailedCheckId(segmentId: string) {
  return `${CONTEXT_LOOKUP_FAILED_PREFIX}${segmentId}`;
}

/**
 * Whether a check reports a failed lookup rather than a finding about the text. A QA run says
 * nothing about lookups, so it keeps these; the lookup clears its own check when it next succeeds.
 */
export function isLookupFailureCheck(check: ContentEditorFormatCheck) {
  return (
    check.id.startsWith(CONCORDANCE_FAILED_PREFIX) ||
    check.id.startsWith(CONTEXT_LOOKUP_FAILED_PREFIX)
  );
}
