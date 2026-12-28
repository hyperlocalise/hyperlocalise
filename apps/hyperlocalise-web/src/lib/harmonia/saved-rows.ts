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
import { hasIndexedDb } from "./browser-database";
import { IndexedDbReplica, rowsDatabase } from "./indexed-db-replica";
import type { Owner } from "./replica";
import { clearSavedLists } from "./saved-lists-database";

const SIGN_OUT_CHANNEL = "harmonia-sign-out";
/** Signing out does not wait longer than this for the browser to drop the rows. */
export const SIGN_OUT_WAIT_MS = 1_000;

const listeners = new Set<() => void>();
let signedOut = false;

/** Whether the person has signed out while this page is still open. It must save nothing more. */
export const hasSignedOut = () => signedOut;

/**
 * Drops the translations, strings, comments and lists this browser keeps for a quick start, for
 * everyone or for everyone but this person in this workspace. Edits that were not sent stay.
 */
export async function clearSavedRows(except?: Owner) {
  const results = await Promise.allSettled([clearReplicaRows(except), clearSavedLists(except)]);
  for (const result of results) if (result.status === "rejected") throw result.reason;
}

async function clearReplicaRows(except?: Owner) {
  if (!(await hasIndexedDb(rowsDatabase()))) return;
  const replica = new IndexedDbReplica();
  await replica.clearRows(except);
  await replica.close();
}

/** Calls back when the person signs out, here or in another tab. */
export function onSignOut(listener: () => void) {
  listeners.add(listener);
  const channel =
    typeof BroadcastChannel === "undefined" ? undefined : new BroadcastChannel(SIGN_OUT_CHANNEL);
  if (channel) {
    channel.onmessage = () => {
      signedOut = true;
      listener();
      // This tab can have saved rows after the one that signs out cleared them.
      void clearSavedRows().catch(() => {});
    };
  }
  return () => {
    listeners.delete(listener);
    channel?.close();
  };
}

/** Ends live sync in every tab and drops the saved rows. Never fails, and never takes long. */
export async function clearSavedRowsForSignOut() {
  signedOut = true;
  for (const listener of listeners) listener();
  if (typeof BroadcastChannel !== "undefined") {
    const channel = new BroadcastChannel(SIGN_OUT_CHANNEL);
    channel.postMessage(null);
    channel.close();
  }
  await Promise.race([
    clearSavedRows().catch(() => {}),
    new Promise((resolve) => setTimeout(resolve, SIGN_OUT_WAIT_MS)),
  ]);
}
