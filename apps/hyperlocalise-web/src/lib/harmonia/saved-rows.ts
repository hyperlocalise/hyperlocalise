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
import { HARMONIA_DATABASE, IndexedDbReplica, rowsDatabase } from "./indexed-db-replica";
import type { Owner } from "./replica";
import { clearSavedLists } from "./saved-lists-database";

const SIGN_OUT_CHANNEL = "harmonia-sign-out";
/** Signing out does not wait longer than this for the browser to drop what it saved. */
export const SIGN_OUT_WAIT_MS = 1_000;
/**
 * A tab that was asleep hears of a sign-out late. After this long the person can be back, with new
 * edits that the tab must not delete.
 */
export const SIGN_OUT_NEWS_MS = 5_000;

const listeners = new Set<() => void>();
let signedOut = false;

/** Whether the person has signed out while this page is still open. It must save nothing more. */
export const hasSignedOut = () => signedOut;

/**
 * Drops the translations, strings, comments and lists this browser keeps for a quick start, for
 * everyone or for everyone but this person in this workspace. For edits, see {@link clearSavedEdits}.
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

/**
 * Drops the edits that were not sent or were refused, of everyone or of everyone but this person.
 * This person's own stay in every workspace, until they sign out.
 */
export async function clearSavedEdits(except?: Pick<Owner, "userId">) {
  if (!(await hasIndexedDb(HARMONIA_DATABASE))) return;
  const replica = new IndexedDbReplica();
  await replica.clearQueues(except?.userId);
  await replica.close();
}

/** Whether signing out would lose edits. Says no when the browser cannot tell, or takes long. */
export async function hasSavedEdits() {
  const read = async () => {
    if (!(await hasIndexedDb(HARMONIA_DATABASE))) return false;
    const replica = new IndexedDbReplica();
    const hasEdits = await replica.hasEdits();
    await replica.close();
    return hasEdits;
  };
  return Promise.race([read().catch(() => false), wait(SIGN_OUT_WAIT_MS).then(() => false)]);
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Calls back when the person signs out, here or in another tab. */
export function onSignOut(listener: () => void) {
  listeners.add(listener);
  const channel =
    typeof BroadcastChannel === "undefined" ? undefined : new BroadcastChannel(SIGN_OUT_CHANNEL);
  if (channel) {
    channel.onmessage = ({ data }: MessageEvent<unknown>) => {
      signedOut = true;
      listener();
      // This tab can have saved something after the one that signs out cleared it.
      void clearSavedRows().catch(() => {});
      // A tab with an older version of the app sends no time, and keeps the edits.
      if (typeof data === "number" && Date.now() - data < SIGN_OUT_NEWS_MS)
        void clearSavedEdits().catch(() => {});
    };
  }
  return () => {
    listeners.delete(listener);
    channel?.close();
  };
}

/**
 * Ends live sync in every tab, and drops the saved rows and all edits that were not sent or were
 * refused. Ask first when there are any: see {@link hasSavedEdits}. Never fails, and never takes long.
 */
export async function clearSavedDataForSignOut() {
  signedOut = true;
  for (const listener of listeners) listener();
  if (typeof BroadcastChannel !== "undefined") {
    const channel = new BroadcastChannel(SIGN_OUT_CHANNEL);
    channel.postMessage(Date.now());
    channel.close();
  }
  await Promise.race([
    Promise.allSettled([clearSavedRows(), clearSavedEdits()]),
    wait(SIGN_OUT_WAIT_MS),
  ]);
}
