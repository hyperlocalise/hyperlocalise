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

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/primitives/cn";

import type { HyperlabExperiment } from "./hyperlab-api";
import { hyperlabMessages as sharedMessages } from "./hyperlab.messages";
import { hyperlabExperimentMessages as messages } from "./hyperlab-experiment.messages";
import { experimentState, type ExperimentState } from "./hyperlab-experiment-state";

export const EXPERIMENT_STATE_MESSAGES: Record<ExperimentState, MessageDescriptor> = {
  draft: sharedMessages.statusDraft,
  scheduled: messages.stateScheduled,
  running: messages.stateRunning,
  ended: messages.stateEnded,
  archived: sharedMessages.statusArchived,
};

/** What visitors get now, not the saved status: an "active" experiment may not have started. */
export function HyperlabStatusBadge({
  experiment,
}: {
  experiment: Pick<HyperlabExperiment, "status" | "startAt" | "endAt">;
}) {
  const state = experimentState(experiment);
  return (
    <Badge
      variant="outline"
      className={cn(
        state === "running" && "border-success-border bg-success-muted text-success",
        state === "scheduled" && "border-primary-border bg-primary-muted text-primary",
        (state === "draft" || state === "ended" || state === "archived") &&
          "bg-muted text-subtle-foreground",
      )}
    >
      <FormattedMessage {...EXPERIMENT_STATE_MESSAGES[state]} />
    </Badge>
  );
}
