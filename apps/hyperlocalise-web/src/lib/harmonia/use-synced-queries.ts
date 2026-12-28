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
import { useEffect, useRef, useState } from "react";

import type { Query, QueryReply } from "./gen/harmonia/v1/entities_pb";
import type { ScopeView } from "./harmonia-client";
import { useHarmoniaReads } from "./harmonia-provider";
import { changedQueryId, type Pending } from "./replica";

/** Changes closer together than this are answered with one read of a list. */
const MIN_REFRESH_INTERVAL_MS = 1000;

/** The query that an unsent edit changes or replies to. */
function editedQueryId(edit: Pending) {
  const { intent } = edit.mutation;
  return intent.case === "addQueryReply" ? intent.value.queryId : changedQueryId(edit);
}

/**
 * Whether synced rows are newer than what REST last answered. An unsent edit always is, since REST
 * does not know about it.
 */
const isNewer = (hasUnsent: boolean, changedAt: number, restReadAt: number) =>
  hasUnsent || (changedAt > 0 && changedAt >= restReadAt);

/**
 * Whether what differs between two views is news. Rows that the browser kept from an earlier visit
 * can be older than REST, and rows go away when the person loses access. So it is only news while the
 * feed is live, or when it settles the person's own edit.
 */
const isNews = (previous: ScopeView | undefined, view: ScopeView, hadUnsent: boolean) =>
  hadUnsent || (previous?.status === "live" && view.status === "live");

export type SyncedQuery = {
  /** The query follows the server, so nothing needs to poll it. */
  isLive: boolean;
  /** The query, when it is newer than a REST answer from this time. */
  queryAfter: (restReadAt: number) => Query | undefined;
  /** The synced replies to the query, when they are newer than a REST answer from this time. */
  repliesAfter: (restReadAt: number) => readonly QueryReply[] | undefined;
  /**
   * Whether the synced replies are all there are. A query that was closed long ago does not sync until
   * it changes, and until then there are only the replies that the person just wrote.
   */
  hasAllReplies: boolean;
};

const NOT_SYNCED: SyncedQuery = {
  isLive: false,
  queryAfter: () => undefined,
  repliesAfter: () => undefined,
  hasAllReplies: false,
};

/**
 * Follows one query and its replies.
 *
 * A change shows at once from the synced rows. It is also a sign to read REST again, through
 * `onChange`, for what is not synced: the activity, what the person may do, whether they watch it.
 * `onChange` is also called when the query starts to be followed, since something may have changed
 * after the page last read it.
 */
export function useSyncedQuery({
  projectId,
  queryId,
  enabled = true,
  onChange,
}: {
  projectId: string | undefined;
  /** Its ID, or its identifier such as "WEB-12". */
  queryId: string | undefined;
  enabled?: boolean;
  onChange: (changed: "query" | "replies") => void;
}): SyncedQuery {
  const reads = useHarmoniaReads();
  const [synced, setSynced] = useState(NOT_SYNCED);
  const latest = useRef(onChange);
  latest.current = onChange;

  useEffect(() => {
    if (!reads || !enabled || !projectId || !queryId) return;
    let previous:
      | { view: ScopeView; query?: Query; replies: readonly QueryReply[]; hadUnsent: boolean }
      | undefined;
    let queryChangedAt = 0;
    let repliesChangedAt = 0;
    const unsubscribe = reads.subscribeToQueries(projectId, (view) => {
      const query =
        view.queries.get(queryId) ??
        [...view.queries.values()].find(({ identifier }) => identifier === queryId);
      const id = query?.id ?? queryId;
      const replies = [...view.queryReplies.values()].filter((reply) => reply.queryId === id);
      const unsent = view.pending.filter((edit) => editedQueryId(edit) === id);
      const isLive = view.status === "live";
      const isFirstLive = isLive && previous?.view.status !== "live";
      const isOldDeleted =
        !query &&
        isLive &&
        previous !== undefined &&
        previous.view.oldQueryDeletes !== view.oldQueryDeletes;
      const canChange = isNews(previous?.view, view, previous?.hadUnsent ?? false);
      const isQueryChanged = canChange && previous?.query !== query;
      const areRepliesChanged =
        canChange &&
        previous !== undefined &&
        (previous.replies.length !== replies.length ||
          replies.some((reply, index) => reply !== previous?.replies[index]));
      if (isQueryChanged) queryChangedAt = Date.now();
      if (areRepliesChanged) repliesChangedAt = Date.now();
      previous = { view, query, replies, hadUnsent: unsent.length > 0 };
      const hasUnsentChange = unsent.some((edit) => changedQueryId(edit) !== undefined);
      const hasUnsentReply = unsent.some((edit) => changedQueryId(edit) === undefined);
      const [queryAt, repliesAt] = [queryChangedAt, repliesChangedAt];
      if (isFirstLive || isQueryChanged || areRepliesChanged || unsent.length > 0 || !isLive)
        setSynced({
          isLive,
          queryAfter: (readAt) => (isNewer(hasUnsentChange, queryAt, readAt) ? query : undefined),
          repliesAfter: (readAt) =>
            isNewer(hasUnsentReply, repliesAt, readAt) ? replies : undefined,
          hasAllReplies: query !== undefined,
        });
      // REST has nothing new to say about an edit that the server does not have.
      if ((isFirstLive || isQueryChanged || isOldDeleted) && !hasUnsentChange)
        latest.current("query");
      if ((isFirstLive || areRepliesChanged || isOldDeleted) && !hasUnsentReply)
        latest.current("replies");
    });
    return () => {
      unsubscribe();
      setSynced(NOT_SYNCED);
    };
  }, [enabled, projectId, queryId, reads]);

  return synced;
}

/** The query with this ID, when it is newer than a REST answer from that time. */
export type NewerQuery = (id: string, restReadAt: number) => Query | undefined;
const NONE_NEWER: NewerQuery = () => undefined;

/**
 * Follows all queries of a project, for a list of them. The list patches its rows with the ones
 * returned, and reads REST again in `onChange` for which rows it has and in what order.
 */
export function useSyncedQueryList({
  projectId,
  enabled = true,
  onChange,
}: {
  projectId: string;
  enabled?: boolean;
  onChange: () => void;
}): NewerQuery {
  const reads = useHarmoniaReads();
  const [newer, setNewer] = useState<NewerQuery>(() => NONE_NEWER);
  const latest = useRef(onChange);
  latest.current = onChange;

  useEffect(() => {
    if (!reads || !enabled) return;
    let previous: ScopeView | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let refreshedAt = 0;
    const changedAt = new Map<string, number>();
    const refresh = () => {
      timer = undefined;
      refreshedAt = Date.now();
      latest.current();
    };
    const unsubscribe = reads.subscribeToQueries(projectId, (view) => {
      const isFirstLive = view.status === "live" && previous?.status !== "live";
      const settling = new Set(previous?.pending.map(editedQueryId));
      let isChanged = false;
      if (previous) {
        const now = Date.now();
        for (const [id, query] of view.queries) {
          if (previous.queries.get(id) === query || !isNews(previous, view, settling.has(id)))
            continue;
          changedAt.set(id, now);
          isChanged = true;
        }
        if (isNews(previous, view, false))
          for (const id of previous.queries.keys()) if (!view.queries.has(id)) isChanged = true;
        if (previous.oldQueryDeletes !== view.oldQueryDeletes) isChanged = true;
      }
      const hadUnsent = (previous?.pending.length ?? 0) > 0;
      previous = view;
      if (isChanged || hadUnsent || view.pending.length > 0) {
        const unsent = new Set(view.pending.map(editedQueryId));
        setNewer(
          () => (id: string, readAt: number) =>
            isNewer(unsent.has(id), changedAt.get(id) ?? 0, readAt)
              ? view.queries.get(id)
              : undefined,
        );
      }
      if (isChanged || isFirstLive)
        timer ??= setTimeout(
          refresh,
          Math.max(0, refreshedAt + MIN_REFRESH_INTERVAL_MS - Date.now()),
        );
    });
    return () => {
      clearTimeout(timer);
      unsubscribe();
      setNewer(() => NONE_NEWER);
    };
  }, [enabled, projectId, reads]);

  return newer;
}
