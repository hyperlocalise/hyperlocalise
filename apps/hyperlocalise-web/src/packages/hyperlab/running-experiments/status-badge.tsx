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
import { FormattedMessage, type MessageDescriptor } from "react-intl";

import { StatusBadge, type StatusKind } from "@/components/ui/status-badge";

import type { HyperlabExperiment } from "./experiment";
import { experimentStatusMessages as messages } from "./status-badge.messages";
import { experimentState, type ExperimentState } from "./experiment-state";

export const EXPERIMENT_STATE_MESSAGES: Record<ExperimentState, MessageDescriptor> = {
  draft: messages.statusDraft,
  scheduled: messages.stateScheduled,
  running: messages.stateRunning,
  ended: messages.stateEnded,
  archived: messages.statusArchived,
};

const STATE_KINDS = {
  draft: "queued",
  scheduled: "queued",
  running: "running",
  ended: "stopped",
  archived: "stopped",
} as const satisfies Record<ExperimentState, StatusKind>;

/** What visitors get now, not the saved status: an "active" experiment may not have started. */
export function HyperlabStatusBadge({
  experiment,
}: {
  experiment: Pick<HyperlabExperiment, "status" | "startAt" | "endAt">;
}) {
  const state = experimentState(experiment);
  return (
    <StatusBadge status={STATE_KINDS[state]}>
      <FormattedMessage {...EXPERIMENT_STATE_MESSAGES[state]} />
    </StatusBadge>
  );
}
