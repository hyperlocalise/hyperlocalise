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
import type { IntlShape } from "react-intl";

import type { BulkResult } from "@/lib/primitives/run-bulk/run-bulk";

import { jobReferenceFilesMessages as messages } from "./job-reference-files.messages";

/** What to say when some files were not added: why, for a single one, and otherwise how many. */
export function referenceFilesProblem(intl: IntlShape, result: BulkResult<File>) {
  const { succeeded, failed, skipped, firstError } = result;
  if (succeeded.length > 0) {
    const total = succeeded.length + failed.length + skipped.length;
    return intl.formatMessage(messages.addedSome, { succeeded: succeeded.length, total });
  }
  return failed.length === 1 && firstError instanceof Error
    ? firstError.message
    : intl.formatMessage(messages.addedNone, { count: failed.length });
}
