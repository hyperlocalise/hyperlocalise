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
import { useEffect, useId, useState, type ReactNode } from "react";
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";
import { operationProgressMessages as messages } from "@/components/ui/operation-progress.messages";
import { Progress } from "@/components/ui/progress";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/typography";
import { cn } from "@/lib/primitives/cn";

/** A run this short needs no count: showing one would only flash. */
export const OPERATION_PROGRESS_DELAY_MS = 400;
/** After this long without an end, people start to wonder if it is stuck. */
export const OPERATION_PROGRESS_SLOW_MS = 10_000;

export type OperationProgressProps = {
  /** What is happening, as a verb and its object: "Deleting screenshots". */
  label: ReactNode;
  /** Items finished so far. Leave it out when nothing reports a count. */
  completed?: number;
  /** All items. A bar shows only with a total, so never pass an estimate. */
  total?: number;
  failed?: number;
  /**
   * The line shown after ten seconds. Say what the person can do meanwhile. Work without a count
   * gets a default line; a moving count needs none.
   */
  slowHint?: ReactNode;
  /** Only for work that can stop part way. */
  onStop?: () => void;
  isStopping?: boolean;
  /** `inline` fits a toolbar row; `block` fills a dialog or panel. */
  layout?: "inline" | "block";
};

function useElapsed(milliseconds: number) {
  const [elapsed, setElapsed] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setElapsed(true), milliseconds);
    return () => clearTimeout(timer);
  }, [milliseconds]);
  return elapsed;
}

/**
 * Shows a bulk action or a slow operation while it runs. Mount it when the work starts and unmount
 * it when it ends: it holds the count back for a moment so quick work does not flash, and adds a
 * line after ten seconds so slow work does not look stuck.
 */
export function OperationProgress({
  label,
  completed,
  total,
  failed = 0,
  slowHint,
  onStop,
  isStopping = false,
  layout = "block",
}: OperationProgressProps) {
  const labelId = useId();
  const showsDetail = useElapsed(OPERATION_PROGRESS_DELAY_MS);
  const isSlow = useElapsed(OPERATION_PROGRESS_SLOW_MS);
  const inline = layout === "inline";
  const hasTotal = completed !== undefined && total !== undefined && total > 0;

  return (
    <div
      data-slot="operation-progress"
      className={cn(
        "min-w-0 text-start",
        inline ? "flex flex-wrap items-center gap-x-3 gap-y-1" : "grid gap-2",
      )}
    >
      <div className="flex min-w-0 items-center gap-2">
        <Spinner role="presentation" aria-label={undefined} aria-hidden className="shrink-0" />
        <Text id={labelId} role="status" tagName="span" size="small" breakBehavior="anywhere">
          {label}
        </Text>
        {showsDetail && completed !== undefined ? (
          <Text
            tagName="span"
            size="small"
            tone="subtle"
            numeric="tabular"
            className={cn("shrink-0", !inline && "ms-auto")}
          >
            {hasTotal ? (
              <FormattedMessage {...messages.count} values={{ completed, total }} />
            ) : (
              <FormattedMessage {...messages.countSoFar} values={{ completed }} />
            )}
          </Text>
        ) : null}
      </div>
      {showsDetail && hasTotal ? (
        <Progress
          value={Math.min(100, (completed / total) * 100)}
          aria-labelledby={labelId}
          className={cn("**:data-[slot=progress-track]:h-1.5", inline ? "w-24" : "w-full")}
        />
      ) : null}
      {failed > 0 ? (
        <Text tagName="span" size="small" tone="critical" numeric="tabular">
          <FormattedMessage {...messages.failed} values={{ failed }} />
        </Text>
      ) : null}
      {isSlow && (slowHint !== undefined || completed === undefined) ? (
        <Text role="status" tagName="span" size="xsmall" tone="subtle">
          {slowHint ?? <FormattedMessage {...messages.slow} />}
        </Text>
      ) : null}
      {onStop && showsDetail ? (
        <div>
          <Button
            type="button"
            variant="outline"
            size={inline ? "xs" : "sm"}
            disabled={isStopping}
            onClick={onStop}
          >
            <FormattedMessage {...(isStopping ? messages.stopping : messages.stop)} />
          </Button>
        </div>
      ) : null}
    </div>
  );
}
