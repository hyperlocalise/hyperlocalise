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
import { FormattedMessage } from "react-intl";

import { StatusBadge, type StatusKind } from "@/components/ui/status-badge";

import type { EvalJudgeCheck, EvalOutcome, EvalRun } from "./eval";
import { evalBadgesMessages as messages } from "./eval-badges.messages";

const STATUS_KINDS = {
  preparing: "running",
  running: "running",
  failed: "failed",
  cancelled: "stopped",
} as const satisfies Record<Exclude<EvalRun["status"], "done">, StatusKind>;

const RESULT_KINDS = {
  better: "done",
  worse: "problem",
  no_clear_difference: "stopped",
  too_few: "problem",
  unreliable: "problem",
} as const satisfies Record<EvalOutcome | "unreliable", StatusKind>;

type BadgeProps = {
  run: Pick<EvalRun, "status" | "summary">;
  /** People may have found that the AI judge chooses differently, which undoes a clear result. */
  judgeCheck?: Pick<EvalJudgeCheck, "status">;
};

function resultOf({ run, judgeCheck }: BadgeProps): EvalOutcome | "unreliable" {
  const outcome = run.summary?.outcome ?? "too_few";
  return judgeCheck?.status === "not_trusted" && outcome !== "too_few" ? "unreliable" : outcome;
}

/** For sorting evals by how they went. */
export const evalStatusKind = (props: BadgeProps): StatusKind =>
  props.run.status === "done" ? RESULT_KINDS[resultOf(props)] : STATUS_KINDS[props.run.status];

/** The result of an eval, or how far it is while there is none. */
export function EvalBadge({ run, judgeCheck }: BadgeProps) {
  if (run.status !== "done") {
    return (
      <StatusBadge status={STATUS_KINDS[run.status]}>
        <FormattedMessage {...messages[run.status]} />
      </StatusBadge>
    );
  }
  const result = resultOf({ run, judgeCheck });
  return (
    <StatusBadge status={RESULT_KINDS[result]}>
      <FormattedMessage {...messages[result]} />
    </StatusBadge>
  );
}
