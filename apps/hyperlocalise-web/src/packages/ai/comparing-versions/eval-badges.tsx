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

import type { EvalOutcome, EvalRun } from "./eval";
import { evalBadgesMessages as messages } from "./eval-badges.messages";

const STATUS_KINDS = {
  preparing: "running",
  running: "running",
  failed: "failed",
  cancelled: "stopped",
} as const satisfies Record<Exclude<EvalRun["status"], "done">, StatusKind>;

const OUTCOME_KINDS = {
  better: "done",
  worse: "problem",
  no_clear_difference: "stopped",
  too_few: "problem",
} as const satisfies Record<EvalOutcome, StatusKind>;

/** For sorting evals by how they went. */
export const evalStatusKind = (run: Pick<EvalRun, "status" | "summary">): StatusKind =>
  run.status === "done"
    ? OUTCOME_KINDS[run.summary?.outcome ?? "too_few"]
    : STATUS_KINDS[run.status];

/** The result of an eval, or how far it is while there is none. */
export function EvalBadge({ run }: { run: Pick<EvalRun, "status" | "summary"> }) {
  if (run.status !== "done") {
    return (
      <StatusBadge status={STATUS_KINDS[run.status]}>
        <FormattedMessage {...messages[run.status]} />
      </StatusBadge>
    );
  }
  const outcome = run.summary?.outcome ?? "too_few";
  return (
    <StatusBadge status={OUTCOME_KINDS[outcome]}>
      <FormattedMessage {...messages[outcome]} />
    </StatusBadge>
  );
}
