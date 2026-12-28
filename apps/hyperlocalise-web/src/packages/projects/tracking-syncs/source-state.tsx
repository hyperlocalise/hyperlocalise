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

import { NoValue } from "@/components/ui/no-value";
import { RelativeTime } from "@/components/ui/relative-time";
import { StatusBadge, type StatusKind } from "@/components/ui/status-badge";
import { SyncState } from "@/components/ui/sync-state";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text } from "@/components/ui/typography";

import type { ContentSource, SourceTrigger, SyncCause } from "./content-source";
import { sourceStateMessages as messages } from "./source-state.messages";

type SourceOutcome = Pick<
  ContentSource,
  "service" | "setUpIn" | "status" | "cause" | "filesSkipped"
>;

type Word = { kind: StatusKind; message: MessageDescriptor; values?: { count: number } };

const CAUSES: Record<SyncCause, MessageDescriptor> = {
  sign_in_expired: messages.signInExpired,
  could_not_connect: messages.couldNotConnect,
  folder_not_found: messages.folderNotFound,
  branch_not_found: messages.branchNotFound,
  repository_not_found: messages.repositoryNotFound,
  file_not_found: messages.fileNotFound,
};

/** The cause as a word or two, for a sentence of its own next to the name of the sync. */
export function sourceCauseMessage(cause: SyncCause): MessageDescriptor {
  return CAUSES[cause];
}

const FIRST_START: Partial<Record<SourceTrigger, MessageDescriptor>> = {
  hourly: messages.startsAtNextRun,
  daily: messages.startsAtNextRun,
  weekly: messages.startsAtNextRun,
  push: messages.startsAtNextPush,
  publish: messages.startsAtNextPublish,
};

/** Something came in, but not everything went well. */
function partlyWord({ service, setUpIn, cause, filesSkipped }: SourceOutcome): Word {
  if (cause) {
    return { kind: "problem", message: CAUSES[cause] };
  }
  if (filesSkipped) {
    return {
      kind: "problem",
      message: service === "contentful" ? messages.entriesSkipped : messages.filesSkipped,
      values: { count: filesSkipped },
    };
  }
  // A workflow has other steps, so what asks for a person may not be the sync.
  return {
    kind: "problem",
    message: setUpIn === "workflow" ? messages.needsALook : messages.partlySynced,
  };
}

function sourceWord(outcome: SourceOutcome): Word {
  switch (outcome.status) {
    case "never":
      return { kind: "queued", message: messages.notSyncedYet };
    case "running":
      return { kind: "running", message: messages.syncing };
    case "synced":
      return { kind: "done", message: messages.synced };
    case "needs_look":
      return partlyWord(outcome);
    case "failed":
      return {
        kind: "failed",
        message: outcome.cause ? CAUSES[outcome.cause] : messages.couldNotSync,
      };
    case "skipped":
      return { kind: "stopped", message: messages.skipped };
    case "paused":
      return { kind: "stopped", message: messages.paused };
  }
}

/** For sorting a list by how its syncs are doing. */
export const sourceStatusKind = (outcome: SourceOutcome) => sourceWord(outcome).kind;

/** When a sync that never ran starts, where that is known. */
export function SourceStart({ source }: { source: Pick<ContentSource, "status" | "trigger"> }) {
  const start = source.status === "never" ? FIRST_START[source.trigger] : undefined;
  if (!start) return <NoValue />;
  return (
    <Tooltip whenTruncated>
      <TooltipTrigger
        render={<Text tagName="span" display="block" size="small" tone="subtle" lineClamp={1} />}
      >
        <FormattedMessage {...start} />
      </TooltipTrigger>
      <TooltipContent>
        <FormattedMessage {...start} />
      </TooltipContent>
    </Tooltip>
  );
}

/** The circle and word of one run, or of a sync where its time already shows. */
export function SourceOutcomeBadge({ outcome }: { outcome: SourceOutcome }) {
  const { kind, message, values } = sourceWord(outcome);
  return (
    <StatusBadge status={kind}>
      <FormattedMessage {...message} values={values} />
    </StatusBadge>
  );
}

function StateDetail({
  source,
}: {
  source: Pick<ContentSource, "status" | "trigger" | "lastSyncedAt">;
}) {
  const { status, trigger, lastSyncedAt } = source;
  if (status === "running") {
    return null;
  }
  if (status === "never") {
    const start = FIRST_START[trigger];
    return start ? <FormattedMessage {...start} /> : null;
  }
  if (!lastSyncedAt) {
    return <FormattedMessage {...messages.nothingSyncedYet} />;
  }
  const time = <RelativeTime inSentence value={lastSyncedAt} />;
  if (status === "synced") {
    return time;
  }
  return (
    <FormattedMessage
      {...(status === "needs_look" ? messages.syncedAt : messages.lastSyncedAt)}
      values={{ time }}
    />
  );
}

/** Whether `StateDetail` has something to say, so that no separator shows without it. */
function hasDetail({ status, trigger }: Pick<ContentSource, "status" | "trigger">) {
  return status !== "running" && (status !== "never" || trigger in FIRST_START);
}

/** How a sync is doing: what happened, and when content last came in. */
export function SourceState({
  source,
  layout,
}: {
  source: SourceOutcome & Pick<ContentSource, "trigger" | "lastSyncedAt">;
  /** `inline` is for the header of the sync's own page. */
  layout?: "stacked" | "inline";
}) {
  const { kind, message, values } = sourceWord(source);
  return (
    <SyncState
      status={kind}
      layout={layout}
      detail={hasDetail(source) ? <StateDetail source={source} /> : undefined}
    >
      <FormattedMessage {...message} values={values} />
    </SyncState>
  );
}
