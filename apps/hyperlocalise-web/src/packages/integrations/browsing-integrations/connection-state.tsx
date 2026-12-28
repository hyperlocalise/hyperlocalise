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
"use client";

import { FormattedMessage, type MessageDescriptor } from "react-intl";

import { RelativeTime } from "@/components/ui/relative-time";
import type { StatusKind } from "@/components/ui/status-badge";
import { SyncState } from "@/components/ui/sync-state";

import { connectionStateMessages as messages } from "./connection-state.messages";

/** How a connected account is doing. A service that nobody connected has no state. */
export type ConnectionStateName =
  | "connected"
  | "checking"
  | "sign-in-expired"
  | "key-refused"
  | "could-not-connect"
  | "off";

const STATES: Record<ConnectionStateName, { status: StatusKind; name: MessageDescriptor }> = {
  connected: { status: "done", name: messages.connected },
  checking: { status: "running", name: messages.checking },
  "sign-in-expired": { status: "failed", name: messages.signInExpired },
  "key-refused": { status: "failed", name: messages.keyRefused },
  "could-not-connect": { status: "failed", name: messages.couldNotConnect },
  off: { status: "stopped", name: messages.off },
};

/** True when the account works again only after someone connects it once more. */
export function needsReconnecting(state: ConnectionStateName | null | undefined) {
  return state ? STATES[state].status === "failed" : false;
}

/** How the syncs that use an account are doing, over all projects. */
export type AccountSyncs = {
  /** When one of them last worked. */
  lastSyncedAt: string | null;
  /** How many failed on their last run. */
  stopped: number;
  /** How many worked, but left something for a person to look at. */
  needLook: number;
};

function SyncsDetail({ state, syncs }: { state: ConnectionStateName; syncs: AccountSyncs }) {
  if (needsReconnecting(state) && syncs.stopped > 0) {
    return <FormattedMessage {...messages.syncsStopped} values={{ count: syncs.stopped }} />;
  }
  return (
    <FormattedMessage
      {...(state === "connected" ? messages.syncedAt : messages.lastSyncedAt)}
      values={{ time: <RelativeTime inSentence value={syncs.lastSyncedAt} /> }}
    />
  );
}

/** The state of an account as its circle and word, and when its syncs last worked. */
export function ConnectionState({
  state,
  syncs,
}: {
  state: ConnectionStateName;
  /** Leave it out for an account that nothing syncs with. */
  syncs?: AccountSyncs | null;
}) {
  const { status, name } = STATES[state];
  const problems = state === "connected" && syncs ? syncs.stopped + syncs.needLook : 0;
  const hasDetail =
    state !== "checking" &&
    syncs &&
    (syncs.lastSyncedAt || (needsReconnecting(state) && syncs.stopped > 0));
  return (
    <SyncState
      status={problems > 0 ? "problem" : status}
      detail={hasDetail ? <SyncsDetail state={state} syncs={syncs} /> : undefined}
    >
      {problems > 0 ? (
        <FormattedMessage {...messages.syncsNeedALook} values={{ count: problems }} />
      ) : (
        <FormattedMessage {...name} />
      )}
    </SyncState>
  );
}
