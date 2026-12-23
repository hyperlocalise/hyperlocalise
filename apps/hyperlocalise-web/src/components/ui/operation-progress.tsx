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
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { operationProgressMessages as messages } from "@/components/ui/operation-progress.messages";
import { Progress } from "@/components/ui/progress";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/typography";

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
 * The line that appears after ten seconds. `OperationProgress` has it built in; use this alone only
 * where another component, such as a busy `FileDropArea`, already names the work.
 */
export function OperationSlowHint({ children }: { children?: ReactNode }) {
  const isSlow = useElapsed(OPERATION_PROGRESS_SLOW_MS);
  return isSlow ? (children ?? <FormattedMessage {...messages.slow} />) : null;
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

  const content = (
    <>
      <Row
        spacing="1u"
        alignX="spaceBetween"
        alignY="center"
        width={inline ? "auto" : "full"}
        minWidth="0"
      >
        <Row spacing="1u" alignY="center" width="auto" minWidth="0">
          <Spinner role="presentation" aria-label={undefined} aria-hidden className="shrink-0" />
          <Text id={labelId} role="status" tagName="span" size="small" breakBehavior="anywhere">
            {label}
          </Text>
        </Row>
        {showsDetail && completed !== undefined ? (
          <Box flexSize="fixed">
            <Text tagName="span" size="small" tone="subtle" numeric="tabular">
              {hasTotal ? (
                <FormattedMessage {...messages.count} values={{ completed, total }} />
              ) : (
                <FormattedMessage {...messages.countSoFar} values={{ completed }} />
              )}
            </Text>
          </Box>
        ) : null}
      </Row>
      {showsDetail && hasTotal ? (
        <Progress
          value={Math.min(100, (completed / total) * 100)}
          aria-labelledby={labelId}
          size="medium"
          className={inline ? "w-24" : "w-full"}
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
        <Row spacing="0" width="auto">
          <Button
            type="button"
            variant="outline"
            size={inline ? "xs" : "sm"}
            disabled={isStopping}
            onClick={onStop}
          >
            <FormattedMessage {...(isStopping ? messages.stopping : messages.stop)} />
          </Button>
        </Row>
      ) : null}
    </>
  );

  return inline ? (
    <Row
      spacing="1u"
      wrap="wrap"
      constrainChildren={false}
      alignY="center"
      width="auto"
      minWidth="0"
    >
      {content}
    </Row>
  ) : (
    <Rows spacing="1u" minWidth="0">
      {content}
    </Rows>
  );
}
