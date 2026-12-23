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
import { toast } from "sonner";

import { operationProgressMessages } from "@/components/ui/operation-progress.messages";
import type { BulkResult } from "@/lib/primitives/run-bulk/run-bulk";

/** Long enough to read the count and reach the button. */
const PROBLEM_TOAST_DURATION_MS = 10_000;

/**
 * Ends a bulk action with one toast: everything worked, part of it did, none of it did, or it was
 * stopped. When items failed, the toast offers to run just those again.
 */
export function toastBulkResult<T>(
  intl: IntlShape,
  result: Pick<BulkResult<T>, "succeeded" | "failed" | "skipped">,
  {
    success,
    successDescription,
    partial,
    failure,
    stopped,
    onRetry,
  }: {
    success: (count: number) => string;
    /** A second line for the toast when everything worked. */
    successDescription?: string;
    partial: (counts: { succeeded: number; failed: number; total: number }) => string;
    failure: (count: number) => string;
    stopped: (counts: { succeeded: number; total: number }) => string;
    onRetry?: (failed: T[]) => void;
  },
) {
  const succeeded = result.succeeded.length;
  const failed = result.failed.length;
  const total = succeeded + failed + result.skipped.length;
  if (total === 0) return;
  if (failed === 0) {
    if (result.skipped.length > 0) toast.info(stopped({ succeeded, total }));
    else if (successDescription) {
      toast.success(success(succeeded), { description: successDescription });
    } else toast.success(success(succeeded));
    return;
  }
  const options = {
    duration: PROBLEM_TOAST_DURATION_MS,
    action: onRetry
      ? {
          label: intl.formatMessage(operationProgressMessages.retryFailed),
          onClick: () => onRetry(result.failed),
        }
      : undefined,
  };
  if (succeeded === 0) toast.error(failure(failed), options);
  else toast.warning(partial({ succeeded, failed, total }), options);
}
