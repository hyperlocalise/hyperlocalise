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
import { onlineManager } from "@tanstack/react-query";

import { RejectReason, type Rejected } from "./gen/harmonia/v1/mutation_pb";
import type { HarmoniaReads } from "./harmonia-provider";
import type { EditContext, EditIntent, Outcome } from "./replica";

/** The fields of a query that an edit can change, as REST names them. */
const QUERY_FIELDS: ReadonlySet<string> = new Set([
  "title",
  "description",
  "issueType",
  "status",
  "targetLocale",
  "sourcePath",
  "segmentId",
  "translationKeyId",
  "assigneeUserId",
  "linkKind",
  "linkLabel",
  "linkUrl",
  // What the writer of a title or description started from.
  "baseTitle",
  "baseDescription",
]);

/**
 * The edit that does what a REST change to a query's fields does, or undefined for a change that
 * only REST can make. REST clears a field with null, and an edit with an empty one.
 */
export function queryChange(
  queryId: string,
  change: Readonly<Record<string, unknown>>,
): EditIntent | undefined {
  const fields = Object.entries(change).filter(([, value]) => value !== undefined);
  if (fields.length === 0) return undefined;
  const isKnown = ([field, value]: [string, unknown]) =>
    QUERY_FIELDS.has(field) && (value === null || typeof value === "string");
  if (!fields.every(isKnown)) return undefined;
  const value = Object.fromEntries(fields.map(([field, value]) => [field, value ?? ""]));
  return { case: "updateQuery", value: { ...value, queryId } };
}

/** How long to wait for the server's answer before the edit counts as sent later. */
const ANSWER_TIMEOUT_MS = 10_000;

/** The server refused the edit. The message is the one that REST would give. */
export class QueryEditRefused extends Error {
  /** Someone else saved another text first. */
  readonly isConflict: boolean;

  constructor(rejection: Rejected) {
    super(rejection.message);
    this.isConflict = rejection.reason === RejectReason.CONFLICT;
    this.name = "QueryEditRefused";
  }
}

/** Holds a request back while the device is offline, as a mutation with the default mode does. */
export function whenOnline() {
  if (onlineManager.isOnline()) return Promise.resolve();
  return new Promise<void>((resolve) => {
    const stop = onlineManager.subscribe((isOnline) => {
      if (!isOnline) return;
      stop();
      resolve();
    });
  });
}

/**
 * Sends an edit to a project's queries through the offline queue. It resolves once the server has
 * saved it, or once it is clear that it has to wait for a connection: the browser keeps it, and
 * the screen shows it already. It rejects with {@link QueryEditRefused} when the server refuses.
 *
 * `onRefusedLater` is called when the server refuses an edit that had to wait. Text that the person
 * wrote is then kept with their other refused edits.
 */
export async function sendQueryEdit(
  reads: HarmoniaReads,
  projectId: string,
  intent: EditIntent,
  onRefusedLater: (error: QueryEditRefused) => void,
  context?: EditContext,
) {
  const outcomes = new Map<string, Outcome>();
  let onOutcome = () => {};
  const stopSettled = reads.onSettled(({ mutation }, outcome) => {
    outcomes.set(mutation.mutationId, outcome);
    onOutcome();
  });
  let mutationId: string;
  try {
    mutationId = await reads.editQueries(projectId, intent, context);
  } catch (error) {
    stopSettled();
    throw error;
  }

  let stopWatching = () => {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  await new Promise<void>((resolve) => {
    onOutcome = () => {
      if (outcomes.has(mutationId)) resolve();
    };
    onOutcome();
    if (!navigator.onLine) return resolve();
    timer = setTimeout(resolve, ANSWER_TIMEOUT_MS);
    stopWatching = reads.watchEdits(({ connection }) => {
      if (connection === "offline") resolve();
    });
  });
  clearTimeout(timer);
  stopWatching();

  const outcome = outcomes.get(mutationId);
  if (!outcome) {
    onOutcome = () => {
      const late = outcomes.get(mutationId);
      if (!late) return;
      stopSettled();
      if ("rejection" in late) onRefusedLater(new QueryEditRefused(late.rejection));
    };
    return;
  }
  stopSettled();
  if ("rejection" in outcome) {
    // The person still has the text, where they wrote it.
    void reads.dismiss([mutationId]).catch(() => undefined);
    throw new QueryEditRefused(outcome.rejection);
  }
}
