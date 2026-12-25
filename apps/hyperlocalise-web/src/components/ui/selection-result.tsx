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
import { CheckCircleIcon, WarningCircleIcon, WarningIcon, XIcon } from "@phosphor-icons/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useIntl, type IntlShape } from "react-intl";
import { announce } from "@ui-sdk/core";

import { Button } from "@/components/ui/button";
import { failureReason } from "@/components/ui/failure-notice";
import { operationProgressMessages } from "@/components/ui/operation-progress.messages";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { cn } from "@/lib/primitives/cn";
import type { BulkResult } from "@/lib/primitives/run-bulk/run-bulk";

import { selectionBarMessages as messages } from "./selection-bar.messages";

/** Longer than a `DoneMark`, because it holds a count to read. */
const SUCCESS_SHOWN_MS = 4000;

export type SelectionResult = {
  /** What worked, with the count: "12 jobs updated". Leave it out when nothing did. */
  title?: string;
  /** What to do next, or what the action left alone on purpose. */
  detail?: string;
  /** Why some rows stayed as they were, or that people stopped it. One line for each. */
  reasons?: readonly string[];
  /** Nothing worked. Red instead of amber. */
  failed?: boolean;
  /** Such as Undo. Call `clear` once it has worked. */
  action?: { label: string; onClick: () => void };
};

function resultLines({ title, detail, reasons = [] }: SelectionResult) {
  return [title, detail, ...reasons].filter((line) => line !== undefined);
}

/**
 * What a `runBulk` did, for `show`: everything worked, part of it did, none of it did, or it was
 * stopped. When rows failed it says why, and offers to run just those again. Null when there was
 * nothing to do.
 */
export function bulkSelectionResult<T>(
  intl: IntlShape,
  { succeeded, failed, skipped, firstError }: BulkResult<T>,
  {
    success,
    successDetail,
    partial,
    failure,
    stopped,
    onRetry,
  }: {
    success: (count: number) => string;
    /** A second line for when everything worked. */
    successDetail?: string;
    partial: (counts: { succeeded: number; failed: number; total: number }) => string;
    failure: (count: number) => string;
    stopped: (counts: { succeeded: number; total: number }) => string;
    onRetry?: (failed: T[]) => void;
  },
): SelectionResult | null {
  const total = succeeded.length + failed.length + skipped.length;
  if (total === 0) return null;
  if (failed.length === 0) {
    return skipped.length > 0
      ? { reasons: [stopped({ succeeded: succeeded.length, total })] }
      : { title: success(succeeded.length), detail: successDetail };
  }
  const nothingWorked = succeeded.length === 0;
  const line = nothingWorked
    ? failure(failed.length)
    : partial({ succeeded: succeeded.length, failed: failed.length, total });
  const reason = failureReason(goSvcErrorMessage(firstError, ""), line);
  return {
    failed: nothingWorked,
    reasons: reason ? [line, reason] : [line],
    action: onRetry
      ? {
          label: intl.formatMessage(operationProgressMessages.retryFailed),
          onClick: () => onRetry(failed),
        }
      : undefined,
  };
}

/**
 * Keeps the result of a bulk action for the `result` of `SelectionBar`, and tells screen readers.
 * It goes away by itself, unless it has `reasons` or an `action`. Then it stays until people close
 * it, clear the selection or start the next action, for which the list calls `clear`.
 */
export function useSelectionResult() {
  const [shown, setShown] = useState<SelectionResult | null>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const clear = useCallback(() => {
    window.clearTimeout(timer.current);
    setShown(null);
  }, []);
  const show = useCallback((result: SelectionResult) => {
    window.clearTimeout(timer.current);
    setShown(result);
    announce(resultLines(result).join(" "));
    if (!result.reasons?.length && !result.action) {
      timer.current = window.setTimeout(() => setShown(null), SUCCESS_SHOWN_MS);
    }
  }, []);

  // One object until the result changes, so callbacks can depend on it.
  return useMemo(() => ({ shown, show, clear }), [clear, show, shown]);
}

export type SelectionResultState = ReturnType<typeof useSelectionResult>;

/** The result as `SelectionBar` shows it. */
export function SelectionResultNotice({
  result,
  onDismiss,
}: {
  result: SelectionResult;
  onDismiss: () => void;
}) {
  const intl = useIntl();
  const hasReasons = Boolean(result.reasons?.length);
  const Icon = result.failed ? WarningCircleIcon : hasReasons ? WarningIcon : CheckCircleIcon;
  const tone = result.failed ? "text-destructive" : hasReasons ? "text-warning" : "text-success";
  return (
    <div data-slot="selection-result" className="flex min-w-0 items-start gap-2 text-sm">
      <Icon weight="fill" aria-hidden className={cn("mt-0.5 size-4 shrink-0", tone)} />
      <div className="min-w-0 flex-1 wrap-anywhere text-foreground tabular-nums">
        {resultLines(result).map((line) => (
          <div key={line} className="first:font-medium">
            {line}
          </div>
        ))}
      </div>
      {result.action ? (
        <Button
          type="button"
          variant="link"
          size="sm"
          height="content"
          onClick={result.action.onClick}
        >
          {result.action.label}
        </Button>
      ) : null}
      {hasReasons || result.action ? (
        <Button
          type="button"
          variant="ghost"
          size="icon-2xs"
          aria-label={intl.formatMessage(messages.dismissResult)}
          onClick={onDismiss}
        >
          <XIcon aria-hidden />
        </Button>
      ) : null}
    </div>
  );
}
