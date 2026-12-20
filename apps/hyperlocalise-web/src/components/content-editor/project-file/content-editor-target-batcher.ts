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
import type {
  ProjectFileCatTargetsInput,
  ProjectFileCatTargetRow,
  ProjectFileContentEditorTranslation,
} from "@/api/routes/project/project.schema";
import { createContentEditorRequestScheduler } from "../shared/content-editor-request-scheduler";

type Cell = { sourcePath: string; externalStringId: string; targetLocale: string };
type Pending = {
  cell: Cell;
  signal?: AbortSignal;
  priority: boolean;
  resolve: (target: ProjectFileContentEditorTranslation | null) => void;
  reject: (error: unknown) => void;
  cleanup: () => void;
  cancelled: boolean;
};
const MAX_SEGMENTS = 50;
const MAX_LOCALES = 8;
const MAX_CELLS = 200;
/**
 * How long a translation that came with a queue page answers a row's first read. Saves and
 * bulk actions refetch rows already on screen; this bounds how stale an unread one can be.
 */
const PRIMED_TTL_MS = 60_000;
const MAX_PRIMED = 2_000;
const cellKey = (cell: Cell) =>
  JSON.stringify([cell.sourcePath, cell.externalStringId, cell.targetLocale]);
const abortError = () => new DOMException("Request aborted", "AbortError");

/** Coalesce cell subscriptions into bounded rectangles. Cancel a shared read only when all its subscribers leave. */
export function createTargetBatcher(
  fetch: (
    body: ProjectFileCatTargetsInput,
    signal: AbortSignal,
  ) => Promise<ProjectFileCatTargetRow[]>,
) {
  let pending: Pending[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  const primed = new Map<
    string,
    { target: ProjectFileContentEditorTranslation | null; expiresAt: number }
  >();
  const schedule = createContentEditorRequestScheduler(2);
  const flush = () => {
    timer = undefined;
    const waiting = pending
      .filter((entry) => !entry.cancelled)
      .sort((a, b) => Number(b.priority) - Number(a.priority));
    pending = [];
    while (waiting.length) {
      const group: Pending[] = [];
      const segments = new Map<string, Cell>();
      const locales = new Set<string>();
      while (waiting.length) {
        const entry = waiting[0];
        const key = JSON.stringify([entry.cell.sourcePath, entry.cell.externalStringId]);
        const segmentCount = segments.size + Number(!segments.has(key));
        const localeCount = locales.size + Number(!locales.has(entry.cell.targetLocale));
        if (
          segmentCount > MAX_SEGMENTS ||
          localeCount > MAX_LOCALES ||
          segmentCount * localeCount > MAX_CELLS
        )
          break;
        group.push(waiting.shift()!);
        segments.set(key, entry.cell);
        locales.add(entry.cell.targetLocale);
      }
      const controller = new AbortController();
      const abort = () => {
        if (group.every((entry) => entry.cancelled || entry.signal?.aborted)) controller.abort();
      };
      for (const entry of group) entry.signal?.addEventListener("abort", abort);
      abort();
      void schedule(
        () =>
          fetch(
            {
              segments: [...segments.values()].map(({ sourcePath, externalStringId }) => ({
                sourcePath,
                externalStringId,
              })),
              targetLocales: [...locales],
            },
            controller.signal,
          ),
        controller.signal,
        group.some((entry) => entry.priority),
      )
        .then(
          (rows) => {
            const targets = new Map(
              rows.map((row) => [
                JSON.stringify([row.sourcePath, row.externalStringId]),
                row.targets,
              ]),
            );
            for (const entry of group) {
              if (entry.cancelled) continue;
              const values = targets.get(
                JSON.stringify([entry.cell.sourcePath, entry.cell.externalStringId]),
              );
              if (!values || !(entry.cell.targetLocale in values))
                entry.reject(new Error("Incomplete translation rectangle"));
              else entry.resolve(values[entry.cell.targetLocale]);
            }
          },
          (error: unknown) => {
            for (const entry of group) if (!entry.cancelled) entry.reject(error);
          },
        )
        .finally(() => {
          for (const entry of group) {
            entry.cleanup();
            entry.signal?.removeEventListener("abort", abort);
          }
        });
    }
  };
  /**
   * `firstRead` says the row has no cached translation yet. Only then may a primed value answer:
   * a refetch follows a save or an invalidation, and the primed value may be older than either.
   */
  const load = (
    cell: Cell,
    signal?: AbortSignal,
    priority = false,
    firstRead = false,
  ): Promise<ProjectFileContentEditorTranslation | null> =>
    new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(abortError());
        return;
      }
      const key = cellKey(cell);
      const ready = primed.get(key);
      if (ready) {
        // One read only: a later refetch of this row goes to the server.
        primed.delete(key);
        if (firstRead && ready.expiresAt > Date.now()) {
          resolve(ready.target);
          return;
        }
      }
      const entry: Pending = {
        cell,
        signal,
        priority,
        resolve,
        reject,
        cancelled: false,
        cleanup: () => signal?.removeEventListener("abort", abort),
      };
      const abort = () => {
        entry.cancelled = true;
        reject(abortError());
      };
      signal?.addEventListener("abort", abort, { once: true });
      pending.push(entry);
      timer ??= setTimeout(flush, 0);
    });

  /** Keeps translations that came with a queue page, so each row's first read is answered here. */
  const prime = (rows: readonly ProjectFileCatTargetRow[]) => {
    const expiresAt = Date.now() + PRIMED_TTL_MS;
    for (const row of rows) {
      for (const [targetLocale, target] of Object.entries(row.targets)) {
        const key = cellKey({
          sourcePath: row.sourcePath,
          externalStringId: row.externalStringId,
          targetLocale,
        });
        primed.delete(key);
        primed.set(key, { target: target ?? null, expiresAt });
      }
    }
    for (const key of primed.keys()) {
      if (primed.size <= MAX_PRIMED) break;
      primed.delete(key);
    }
  };

  /** Drops every primed value. Called when saved translations change what the server holds. */
  const forgetPrimed = () => primed.clear();

  return Object.assign(load, { prime, forgetPrimed });
}

export type ContentEditorTargetBatcher = ReturnType<typeof createTargetBatcher>;
