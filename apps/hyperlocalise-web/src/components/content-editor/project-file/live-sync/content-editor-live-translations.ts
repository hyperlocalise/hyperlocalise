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
import type { ContentEditorLiveDrafts } from "@/packages/content-editor/working-together/live-editing";
import type { Query, QueryClient } from "@tanstack/react-query";
import { SEGMENT_TARGET_QUERY_KEY_PREFIX } from "../content-editor-segment-target-key";
import { targetFromRecord } from "./content-editor-live-records";
import {
  cellKey,
  isCorrected,
  isSameTarget,
  pendingSave,
  withVersion,
  type ContentEditorLiveFile,
  type ContentEditorLiveTarget,
} from "./content-editor-live-file";
import type { ContentEditorConflictsStore } from "@/packages/content-editor/working-together/conflicts-store";
import type { ContentEditorLiveFiles } from "./content-editor-live-files";

type Target = ContentEditorLiveTarget;

/** How long a string changed by someone else stays marked. */
export const CHANGE_HIGHLIGHT_MS = 2_000;

/** A newer translation, and what its query showed under the unsaved text. */
type UnseenTarget = { query: Query; base: Target | null; read: Target | null };

/**
 * Writes the replica's translations into the query cache, which the editor's stores and views read.
 * A row with unsaved text keeps the translation it was typed over until that text is gone.
 */
export class ContentEditorLiveTranslations {
  /** Cells, by language and row, with a newer translation that waits for unsaved text to go. */
  private readonly held = new Map<string, Map<string, Target | null>>();
  /** What a target query held before the read it is making, which may land under unsaved text. */
  private readonly beforeRead = new WeakMap<Query, Target | null | undefined>();
  /** By {@link cellKey}: newer translations REST read under unsaved text, kept out of the cache. */
  private readonly unseen = new Map<string, UnseenTarget>();
  /** By {@link cellKey}. */
  private readonly highlightTimers = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(
    private readonly queryClient: QueryClient,
    private readonly files: ContentEditorLiveFiles,
    private readonly conflicts: ContentEditorConflictsStore,
    private readonly readDrafts: () => ContentEditorLiveDrafts | null,
  ) {}

  private get drafts() {
    return this.readDrafts();
  }

  /** Forgets what waits, for another file or language. */
  clear() {
    this.held.clear();
    for (const timer of this.highlightTimers.values()) clearTimeout(timer);
    this.highlightTimers.clear();
    this.unseen.clear();
  }

  /** Remembers what a query holds as it starts to read, or as something else writes to it. */
  noteBeforeRead(query: Query) {
    this.beforeRead.set(query, query.state.data as Target | null | undefined);
  }

  /** The feed's newer translation no longer waits: the person has decided about it. */
  stopHolding(segmentId: string, targetLocale: string) {
    this.held.get(targetLocale)?.delete(segmentId);
  }

  /**
   * The server has the person's save. The text on screen is now this version, also under newer
   * unsaved text: that was typed over the person's own save, so it must not be refused as out of
   * date.
   */
  confirmSave(
    file: ContentEditorLiveFile,
    save: { segmentId: string; text: string; baseVersion: number; version: number },
  ) {
    for (const { query } of this.files.queriesFor(
      SEGMENT_TARGET_QUERY_KEY_PREFIX,
      file,
      new Set([save.segmentId]),
    )) {
      const cached = query.state.data as Target | null | undefined;
      if (cached?.text === save.text && (cached.version ?? 0) === save.baseVersion) {
        this.queryClient.setQueryData<Target | null>(
          query.queryKey,
          withVersion(cached, save.version),
        );
      }
    }
  }

  /**
   * Writes the replica's translations over older cached ones. Rows nothing has read stay unread.
   *
   * A save sends the version of the cached translation as the one the person saw. While a row has
   * unsaved text, a newer translation must not move that version forward unseen, or the save would
   * overwrite someone else's text instead of being refused: such rows wait in {@link held}.
   */
  syncTargets(
    file: ContentEditorLiveFile,
    ids: ReadonlySet<string> | "all",
    {
      isAhead = () => file.view?.status === "live",
      highlight = false,
    }: {
      /** Whether the replica is known to be ahead of this cached value, so a removal counts. */
      isAhead?: (segmentId: string, cached: Target | null) => boolean;
      /** Marks the rows whose text this replaces. */
      highlight?: boolean;
    } = {},
  ) {
    const { view } = file;
    if (!view) return;
    for (const { query, segmentId } of this.files.queriesFor(
      SEGMENT_TARGET_QUERY_KEY_PREFIX,
      file,
      ids,
    )) {
      const cached = query.state.data as Target | null | undefined;
      if (cached === undefined) continue;
      const record = view.rows.get(segmentId);
      const save = pendingSave(view, segmentId);
      if (save) {
        // Shown against the version it was typed over. Someone else's newer version waits for the
        // server's answer to this save, which says who was first.
        if (record) {
          this.queryClient.setQueryData<Target | null>(
            query.queryKey,
            withVersion(targetFromRecord(record), Number(save.mutation.baseVersion)),
          );
        }
        continue;
      }
      const ahead = isAhead(segmentId, cached);
      // A save shows a guess of what the server makes of it, under the version it then gets.
      if (
        record &&
        cached &&
        ahead &&
        !cached.contentKind &&
        !cached.targetAssetUrl &&
        isCorrected(cached, record)
      ) {
        const { status: _status, origin: _origin, sourceOutdated: _outdated, ...rest } = cached;
        this.queryClient.setQueryData<Target | null>(query.queryKey, {
          ...rest,
          ...targetFromRecord(record),
        });
        continue;
      }
      // A translation deleted and written again is a new row, whose version starts over.
      const changed = record
        ? Number(record.version) > (cached?.version ?? 0) ||
          (ahead && (cached?.externalTranslationId ?? null) !== (record.id || null))
        : cached !== null && ahead && view.keys.has(segmentId);
      if (!changed) continue;
      // The row of the person's own save arrives after its version, and moves nothing.
      const isSameText =
        record && cached?.text === record.text && cached.version === Number(record.version);
      if (!isSameText && this.drafts?.isDirty(segmentId, file.targetLocale)) {
        const { conflicts } = this;
        const { sourcePath, targetLocale } = file;
        const theirs = record?.text ?? "";
        const notice = conflicts.noticeOn([segmentId], targetLocale);
        if (notice?.kind === "conflict") {
          // Still being decided: what they see is what "keep mine" saves over.
          if (!notice.copies && notice.theirs !== theirs) {
            conflicts.show({ ...notice, theirs, isApproved: false, changedBy: "" });
          }
          this.showServerTarget(file, segmentId);
          continue;
        }
        if (theirs !== (cached?.text ?? "")) {
          conflicts.show({ kind: "changed", sourcePath, targetLocale, segmentId, theirs });
        }
        const held = this.held.get(file.targetLocale) ?? new Map<string, Target | null>();
        this.held.set(file.targetLocale, held);
        held.set(segmentId, cached);
      } else if (cached?.contentKind || cached?.targetAssetUrl) {
        // The feed carries text. An image or video string's file links come from REST.
        void this.queryClient.invalidateQueries({ queryKey: query.queryKey, exact: true });
      } else {
        this.queryClient.setQueryData<Target | null>(
          query.queryKey,
          record ? targetFromRecord(record) : null,
        );
        if (highlight && (record?.text ?? "") !== (cached?.text ?? "")) {
          this.highlight(segmentId, file.targetLocale);
        }
      }
    }
  }

  releaseHeld() {
    for (const key of this.unseen.keys()) {
      const [segmentId, targetLocale] = key.split("\0");
      if (!this.drafts?.isDirty(segmentId, targetLocale)) this.showUnseen(segmentId, targetLocale);
    }
    for (const [targetLocale, held] of this.held) {
      const ready = new Map([...held].filter(([id]) => !this.drafts?.isDirty(id, targetLocale)));
      for (const segmentId of ready.keys()) held.delete(segmentId);
      if (ready.size === 0) continue;
      for (const file of this.files.values()) {
        if (file.targetLocale !== targetLocale) continue;
        // A save since then wrote its own answer, which the feed may not have reached.
        this.syncTargets(file, new Set(ready.keys()), {
          isAhead: (segmentId, cached) =>
            file.view?.status === "live" && ready.get(segmentId) === cached,
        });
      }
    }
  }

  cachedTarget(file: ContentEditorLiveFile, segmentId: string) {
    const [entry] = this.files.queriesFor(
      SEGMENT_TARGET_QUERY_KEY_PREFIX,
      file,
      new Set([segmentId]),
    );
    return entry?.query.state.data as Target | null | undefined;
  }

  /** Puts the feed's translation in the cache, whatever text the person has typed over it. */
  showServerTarget(file: ContentEditorLiveFile, segmentId: string) {
    const record = file.view?.rows.get(segmentId);
    const unseen = this.unseen.get(cellKey(segmentId, file.targetLocale))?.read;
    if (
      unseen !== undefined &&
      (file.view?.status !== "live" || (unseen?.version ?? 0) > Number(record?.version ?? 0))
    ) {
      this.showUnseen(segmentId, file.targetLocale);
      return;
    }
    this.unseen.delete(cellKey(segmentId, file.targetLocale));
    for (const { query } of this.files.queriesFor(
      SEGMENT_TARGET_QUERY_KEY_PREFIX,
      file,
      new Set([segmentId]),
    )) {
      if (query.state.data === undefined) continue;
      if (file.view?.partial && !file.view.keys.has(segmentId)) {
        // The replica does not hold the string, which says nothing about its translation.
        void this.queryClient.invalidateQueries({ queryKey: query.queryKey, exact: true });
        continue;
      }
      this.queryClient.setQueryData<Target | null>(
        query.queryKey,
        record ? targetFromRecord(record) : null,
      );
    }
  }

  /**
   * A save sends the cached version as the one the person saw. A read that lands under unsaved
   * text must not move it forward unseen, just like the feed: see {@link syncTargets}.
   */
  keepBaseUnderDraft(file: ContentEditorLiveFile, segmentId: string, query: Query) {
    const { view, sourcePath, targetLocale } = file;
    const base = this.beforeRead.get(query);
    const read = query.state.data as Target | null | undefined;
    if (base === undefined || read === undefined || isSameTarget(base, read)) return;
    if (!view?.keys.has(segmentId) || view.status === "denied" || pendingSave(view, segmentId))
      return;
    if (!this.drafts?.isDirty(segmentId, targetLocale)) return;
    const { conflicts } = this;
    const notice = conflicts.noticeOn([segmentId], targetLocale);
    const theirs = read?.text ?? "";
    if (notice?.kind === "conflict") {
      // Still being decided: what they see is what "keep mine" saves over.
      if (!notice.copies) conflicts.show({ ...notice, theirs });
      return;
    }
    this.queryClient.setQueryData<Target | null>(query.queryKey, base);
    const isOlder =
      read !== null &&
      base?.externalTranslationId === read.externalTranslationId &&
      (read.version ?? 0) < (base.version ?? 0);
    if (isOlder) return;
    this.unseen.set(cellKey(segmentId, targetLocale), { query, base, read });
    if (theirs !== (base?.text ?? "")) {
      conflicts.show({ kind: "changed", sourcePath, targetLocale, segmentId, theirs });
    }
  }

  /** Puts a translation kept out of the cache in it. */
  showUnseen(segmentId: string, targetLocale: string) {
    const key = cellKey(segmentId, targetLocale);
    const unseen = this.unseen.get(key);
    if (!unseen) return;
    this.unseen.delete(key);
    const { query, base, read } = unseen;
    // A save since then, or the feed, can have put something newer there.
    if (isSameTarget(query.state.data as Target | null | undefined, base)) {
      this.queryClient.setQueryData<Target | null>(query.queryKey, read);
    }
  }

  /** Marks a string for a moment. */
  private highlight(segmentId: string, targetLocale: string) {
    const { conflicts } = this;
    const key = cellKey(segmentId, targetLocale);
    clearTimeout(this.highlightTimers.get(key));
    conflicts.startHighlight(segmentId, targetLocale);
    this.highlightTimers.set(
      key,
      setTimeout(() => {
        this.highlightTimers.delete(key);
        conflicts.endHighlight(segmentId, targetLocale);
      }, CHANGE_HIGHLIGHT_MS),
    );
  }
}
