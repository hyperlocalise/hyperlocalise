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
import type { Query, QueryClient, QueryKey } from "@tanstack/react-query";

import type {
  ProjectFileCatTargetRow,
  ProjectFileContentEditorComment,
  ProjectFileContentEditorTranslation,
} from "@/api/routes/project/project.schema";
import type { Comment } from "@/lib/harmonia/gen/harmonia/v1/entities_pb";
import type { ScopeView } from "@/lib/harmonia/harmonia-client";
import type { HarmoniaReads } from "@/lib/harmonia/harmonia-provider";

import { ContentEditorPresenceStore } from "../../presence/content-editor-presence-store";
import type { ContentEditorQueueSync } from "../queue-sync/content-editor-queue-sync";
import type { ContentEditorQueueRow } from "../queue-sync/content-editor-row-mutation";
import {
  parseProjectFileCatSegmentCommentsQueryKey,
  SEGMENT_COMMENTS_QUERY_KEY_PREFIX,
} from "../content-editor-segment-comments-key";
import {
  parseProjectFileCatSegmentTargetQueryKey,
  projectFileCatSegmentTargetQueryKey,
  SEGMENT_TARGET_QUERY_KEY_PREFIX,
  segmentTargetQueryIdentity,
} from "../content-editor-segment-target-key";
import {
  commentsFromRecords,
  liveRowFromRecord,
  targetFromRecord,
  type ContentEditorCommentViewer,
} from "./content-editor-live-records";

type Target = ProjectFileContentEditorTranslation;

/** Files followed at once. An All Files list can span more; the rest keep reading over REST. */
export const MAX_LIVE_FILES = 16;
/** Files in one language followed at once. The gateway allows 64 for one connection. */
export const MAX_LIVE_SCOPES = 48;
/** How long an opened file waits to go live before its cached translations are read over REST. */
export const LIVE_OPEN_TIMEOUT_MS = 3_000;
/** Lists whose rows depend on more than their own record are read again this long after a change. */
export const LIVE_LIST_REFRESH_DELAY_MS = 1_000;
/** And at most this often while changes keep coming. */
export const LIVE_LIST_REFRESH_INTERVAL_MS = 5_000;

export type ContentEditorLiveSyncInput = {
  organizationSlug: string;
  projectId: string;
  branch: string;
  targetLocale: string;
  /** What a row's query keys use when the row does not say. */
  fileIdentity: {
    sourcePath: string;
    externalResourceId?: string | null;
    resourceType?: "file" | "key" | null;
  };
  /** The open list's rows. */
  rows: readonly ContentEditorQueueRow[];
  queryKey: QueryKey;
  /** The list shows only some rows, or in an order, that depends on their content. */
  rowsCanMove: boolean;
  /** Rows summarise every occurrence of their source text. */
  grouped: boolean;
  viewer: ContentEditorCommentViewer;
};

/** One file in one language. */
type LiveFile = {
  fileId: string;
  sourcePath: string;
  targetLocale: string;
  view?: ScopeView;
  stop: () => void;
};

/** The editor's unsaved text. A row that has some keeps the translation it was typed over. */
export type ContentEditorLiveDrafts = {
  isDirty: (segmentId: string, targetLocale: string) => boolean;
  /** Calls back when a row stops being dirty. */
  subscribe: (listener: () => void) => () => void;
};

type LiveScope = { organizationSlug: string; projectId: string };

/** Where this person's caret is. */
type StringFocus = { segmentIds: readonly string[]; targetLocale: string; editing: boolean };

/**
 * Keeps the open editor's cached translations, comments and rows in step with Harmonia.
 *
 * The caches stay the one place the MobX stores and views read from: this writes what the feed
 * says into them, so nothing has to read it again over REST. A file in the open language, or in
 * one the All languages view shows, is "live" while its replica follows the server. Everything
 * else reads as it did without Harmonia: languages not on screen, files past
 * {@link MAX_LIVE_FILES}, connected TMS projects, and every file while the feed cannot be reached.
 */
export class ContentEditorLiveSync {
  /** Who else is in the files this follows. */
  readonly presence = new ContentEditorPresenceStore();
  private focus: (StringFocus & { field: object }) | null = null;
  private isFocusSent = false;
  private input: ContentEditorLiveSyncInput | null = null;
  private scopeKey = "";
  private rowsById = new Map<string, ContentEditorQueueRow>();
  /** By {@link liveFileKey}. */
  private readonly files = new Map<string, LiveFile>();
  /** Languages on screen besides the open one. */
  private otherLocales: readonly string[] = [];
  private drafts: ContentEditorLiveDrafts | null = null;
  /** Cells, by language and row, with a newer translation that waits for unsaved text to go. */
  private readonly held = new Map<string, Map<string, Target | null>>();
  private openTimer: ReturnType<typeof setTimeout> | undefined;
  private listTimer: ReturnType<typeof setTimeout> | undefined;
  private listRefreshedAt = Number.NEGATIVE_INFINITY;
  private listMembersChanged = false;
  private unsubscribeCache: (() => void) | undefined;

  constructor(
    private readonly queryClient: QueryClient,
    private readonly reads: HarmoniaReads,
    private readonly queueSync: ContentEditorQueueSync,
  ) {}

  start() {
    // A REST read that began before a change can land after it and put the old value back.
    this.unsubscribeCache ??= this.queryClient.getQueryCache().subscribe((event) => {
      if (event.type !== "updated" || event.action.type !== "success" || event.action.manual) {
        return;
      }
      const cell = this.cell(event.query.queryKey);
      const file = cell && this.liveFile(cell.sourcePath, cell.targetLocale);
      if (!file) return;
      void Promise.resolve().then(() => {
        if (!this.unsubscribeCache) return;
        const ids = new Set([cell.externalStringId]);
        // The read may also be ahead of the feed, so only a newer version replaces it.
        if (cell.kind === "target") this.syncTargets(file, ids, () => false);
        else if (this.isOpenLocale(file)) this.syncComments(file, ids);
      });
    });
  }

  dispose() {
    this.unsubscribeCache?.();
    this.unsubscribeCache = undefined;
    this.focus = null;
    this.clearFiles();
  }

  /** Latest inputs from React. */
  configure(input: ContentEditorLiveSyncInput) {
    const scopeKey = JSON.stringify([
      input.organizationSlug,
      input.projectId,
      input.branch,
      input.targetLocale,
      input.fileIdentity.sourcePath,
    ]);
    if (scopeKey !== this.scopeKey) {
      this.clearFiles();
      this.scopeKey = scopeKey;
      this.rowsById = new Map();
    }
    const previousRows = this.rowsById;
    if (this.input?.rows !== input.rows || previousRows.size === 0) {
      this.rowsById = new Map(input.rows.map((row) => [row.externalStringId, row]));
    }
    this.input = input;
    this.followFiles();
    const added = new Set(
      [...this.rowsById.keys()].filter((segmentId) => !previousRows.has(segmentId)),
    );
    if (added.size > 0) {
      for (const file of this.files.values()) {
        if (this.isOpenLocale(file) && file.view?.status === "live") {
          this.syncRows(file.view, added);
        }
      }
    }
    this.settleOpen();
  }

  /** The languages on screen besides the open one, as the All languages view scrolls. */
  showLocales(targetLocales: readonly string[]) {
    this.otherLocales = targetLocales;
    this.followFiles();
  }

  /**
   * A file or language was opened. Its cached translations may have changed since the last visit:
   * the feed brings a live file's up to date, and the others are read again once it is known
   * which they are.
   */
  opened() {
    clearTimeout(this.openTimer);
    this.openTimer = setTimeout(() => this.finishOpen(), LIVE_OPEN_TIMEOUT_MS);
    this.settleOpen();
  }

  /** The person is in the input for this string: any one of them, when it saves to several. */
  focusString(field: object, focus: StringFocus) {
    this.focus = { ...focus, field };
    this.sendFocus();
  }

  /** The person left that input. Does nothing once another input has the focus. */
  leaveString(field: object) {
    if (this.focus?.field !== field) return;
    this.focus = null;
    this.sendFocus();
  }

  private sendFocus() {
    const { focus, input } = this;
    if (focus && input) {
      for (const file of this.files.values()) {
        if (file.targetLocale !== focus.targetLocale) continue;
        const keyId = focus.segmentIds.find((segmentId) => file.view?.keys.has(segmentId));
        if (keyId === undefined) continue;
        this.isFocusSent = true;
        this.reads.setFocus({
          scope: {
            projectId: input.projectId,
            branch: input.branch,
            fileId: file.fileId,
            locale: file.targetLocale,
          },
          keyId,
          editing: focus.editing,
        });
        return;
      }
    }
    if (!this.isFocusSent) return;
    this.isFocusSent = false;
    this.reads.setFocus(null);
  }

  attachDrafts(drafts: ContentEditorLiveDrafts) {
    this.drafts = drafts;
    const unsubscribe = drafts.subscribe(() => this.releaseHeld());
    return () => {
      unsubscribe();
      if (this.drafts === drafts) this.drafts = null;
    };
  }

  matches(scope: LiveScope) {
    return (
      this.input?.organizationSlug === scope.organizationSlug &&
      this.input.projectId === scope.projectId
    );
  }

  /** Whether the feed keeps this file's strings current in this language. */
  isLive(sourcePath: string, targetLocale: string) {
    return this.liveFile(sourcePath, targetLocale) !== undefined;
  }

  /**
   * Keeps the translations, with their QA, that came with a queue page. The page can be older
   * than what the feed wrote since, so each is taken only when it says something new.
   */
  acceptQueueTargets(rows: readonly ProjectFileCatTargetRow[]) {
    const { input } = this;
    if (!input) return;
    for (const row of rows) {
      for (const [targetLocale, target] of Object.entries(row.targets)) {
        const queryKey = projectFileCatSegmentTargetQueryKey({
          organizationSlug: input.organizationSlug,
          projectId: input.projectId,
          ...segmentTargetQueryIdentity(row, input.fileIdentity),
          targetLocale,
          externalStringId: row.externalStringId,
        });
        const cached = this.queryClient.getQueryData<Target | null>(queryKey);
        const isNewer =
          cached === undefined ||
          (target !== null &&
            (cached === null ||
              (target.version ?? 0) > (cached.version ?? 0) ||
              (target.version === cached.version && !cached.qaChecks && target.qaChecks)));
        // Text typed over the cached translation is saved against its version: see syncTargets.
        const replacesUnderDraft =
          cached !== undefined &&
          target?.version !== cached?.version &&
          this.drafts?.isDirty(row.externalStringId, targetLocale);
        if (isNewer && !replacesUnderDraft) {
          this.queryClient.setQueryData<Target | null>(queryKey, target);
        }
      }
    }
  }

  /** One string's comments from the replica, or undefined when it does not hold the string. */
  comments(input: { sourcePath: string; targetLocale: string; externalStringId: string }) {
    const file = this.file(input.sourcePath, input.targetLocale);
    const { view } = file ?? {};
    if (!this.input || !file || !this.isOpenLocale(file) || !view?.keys.has(input.externalStringId))
      return undefined;
    return commentsFromRecords(
      [...view.comments.values()].filter((comment) => comment.keyId === input.externalStringId),
      this.input.viewer,
    );
  }

  private file(sourcePath: string, targetLocale: string) {
    for (const file of this.files.values()) {
      if (file.sourcePath === sourcePath && file.targetLocale === targetLocale) return file;
    }
    return undefined;
  }

  private liveFile(sourcePath: string, targetLocale: string) {
    const file = this.file(sourcePath, targetLocale);
    return file?.view?.status === "live" ? file : undefined;
  }

  private cell(queryKey: QueryKey) {
    const target = parseProjectFileCatSegmentTargetQueryKey(queryKey);
    const cell = target ?? parseProjectFileCatSegmentCommentsQueryKey(queryKey);
    if (!cell || !this.matches(cell)) return undefined;
    return { ...cell, kind: target ? ("target" as const) : ("comments" as const) };
  }

  private isOpenLocale(file: LiveFile) {
    return file.targetLocale === this.input?.targetLocale;
  }

  /** Follows the open list's files in the languages on screen, the open language first. */
  private followFiles() {
    const { input } = this;
    if (!input) return;
    const sourcePaths = new Map<string, string>();
    for (const row of input.rows) {
      if (sourcePaths.size === MAX_LIVE_FILES) break;
      if (row.sourceFileId && !sourcePaths.has(row.sourceFileId)) {
        sourcePaths.set(row.sourceFileId, row.sourcePath?.trim() || input.fileIdentity.sourcePath);
      }
    }
    // Files the list no longer shows stay followed in the open language, up to the limit.
    const others = this.otherLocales.filter((locale) => locale !== input.targetLocale);
    const wanted = new Set(
      others.flatMap((locale) =>
        [...sourcePaths.keys()].map((fileId) => liveFileKey(fileId, locale)),
      ),
    );
    for (const [key, file] of this.files) {
      if (this.isOpenLocale(file) || wanted.has(key)) continue;
      this.files.delete(key);
      this.presence.setPeers(key, file.targetLocale, []);
      file.stop();
    }
    for (const targetLocale of [input.targetLocale, ...others]) {
      const limit = targetLocale === input.targetLocale ? MAX_LIVE_FILES : MAX_LIVE_SCOPES;
      for (const [fileId, sourcePath] of sourcePaths) {
        const isFollowed = this.files.has(liveFileKey(fileId, targetLocale));
        const followed =
          limit === MAX_LIVE_SCOPES
            ? this.files.size
            : [...this.files.values()].filter((file) => this.isOpenLocale(file)).length;
        if (!isFollowed && followed < limit) this.follow(fileId, sourcePath, targetLocale);
      }
    }
  }

  private follow(fileId: string, sourcePath: string, targetLocale: string) {
    const { projectId, branch } = this.input!;
    const file: LiveFile = { fileId, sourcePath, targetLocale, stop: () => {} };
    const key = liveFileKey(fileId, targetLocale);
    this.files.set(key, file);
    file.stop = this.reads.subscribe(
      { projectId, branch, fileId, locale: targetLocale },
      (view) => {
        if (this.files.get(key) === file) this.receive(file, view);
      },
      (peers) => {
        if (this.files.get(key) === file) this.presence.setPeers(key, targetLocale, peers);
      },
    );
  }

  private clearFiles() {
    for (const file of this.files.values()) file.stop();
    this.files.clear();
    this.presence.clear();
    this.sendFocus();
    this.held.clear();
    clearTimeout(this.openTimer);
    this.openTimer = undefined;
    clearTimeout(this.listTimer);
    this.listTimer = undefined;
    this.listMembersChanged = false;
  }

  private receive(file: LiveFile, view: ScopeView) {
    const previous = file.view;
    file.view = view;
    // The person can be in a string before its file has arrived.
    if (this.focus && view.status === "live" && previous?.status !== "live") this.sendFocus();
    if (view.status === "unavailable" || view.status === "denied") {
      if (previous?.status !== view.status) this.readOverRest(file);
    } else if (view.status === "live" && previous?.status !== "live") {
      // Anything cached may have changed while the feed was not followed.
      this.syncTargets(file, "all");
      this.syncComments(file, "all");
      // The list's rows are the open language's: its locks, and what its filters go by.
      if (this.isOpenLocale(file)) {
        this.syncRows(view, "all");
        if (previous?.keys.size) this.noteListChanges(previous, view);
      }
    } else {
      const translations = changedIds(previous?.rows, view.rows);
      if (this.isOpenLocale(file) && view.status === "live" && previous) {
        this.noteListChanges(previous, view);
      }
      this.syncTargets(file, translations);
      if (view.status === "live") {
        this.syncComments(file, changedCommentKeys(previous?.comments, view.comments));
        if (this.isOpenLocale(file)) {
          this.syncRows(
            view,
            new Set([
              ...changedIds(previous?.keys, view.keys),
              ...changedIds(previous?.locks, view.locks),
            ]),
          );
        }
      }
    }
    this.settleOpen();
  }

  private queriesFor(
    root: string,
    file: LiveFile,
    ids: ReadonlySet<string> | "all",
  ): { query: Query; segmentId: string }[] {
    const { input } = this;
    if (!input || (ids !== "all" && ids.size === 0)) return [];
    return this.queryClient
      .getQueryCache()
      .findAll({ queryKey: [root, input.organizationSlug, input.projectId] })
      .flatMap((query) => {
        const cell = this.cell(query.queryKey);
        return cell &&
          cell.sourcePath === file.sourcePath &&
          cell.targetLocale === file.targetLocale &&
          (ids === "all" || ids.has(cell.externalStringId))
          ? [{ query, segmentId: cell.externalStringId }]
          : [];
      });
  }

  /**
   * Writes the replica's translations over older cached ones. Rows nothing has read stay unread.
   *
   * A save sends the version of the cached translation as the one the person saw. While a row has
   * unsaved text, a newer translation must not move that version forward unseen, or the save would
   * overwrite someone else's text instead of being refused: such rows wait in {@link held}.
   */
  private syncTargets(
    file: LiveFile,
    ids: ReadonlySet<string> | "all",
    /** Whether the replica is known to be ahead of this cached value, so a removal counts. */
    isAhead: (segmentId: string, cached: Target | null) => boolean = () =>
      file.view?.status === "live",
  ) {
    const { view } = file;
    if (!view) return;
    for (const { query, segmentId } of this.queriesFor(
      SEGMENT_TARGET_QUERY_KEY_PREFIX,
      file,
      ids,
    )) {
      const cached = query.state.data as Target | null | undefined;
      if (cached === undefined) continue;
      const record = view.rows.get(segmentId);
      const ahead = isAhead(segmentId, cached);
      // A translation deleted and written again is a new row, whose version starts over.
      const changed = record
        ? Number(record.version) > (cached?.version ?? 0) ||
          (ahead && cached?.externalTranslationId !== record.id)
        : cached !== null && ahead && view.keys.has(segmentId);
      if (!changed) continue;
      if (this.drafts?.isDirty(segmentId, file.targetLocale)) {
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
      }
    }
  }

  private releaseHeld() {
    for (const [targetLocale, held] of this.held) {
      const ready = new Map([...held].filter(([id]) => !this.drafts?.isDirty(id, targetLocale)));
      for (const segmentId of ready.keys()) held.delete(segmentId);
      if (ready.size === 0) continue;
      for (const file of this.files.values()) {
        if (file.targetLocale !== targetLocale) continue;
        // A save since then wrote its own answer, which the feed may not have reached.
        this.syncTargets(
          file,
          new Set(ready.keys()),
          (segmentId, cached) => file.view?.status === "live" && ready.get(segmentId) === cached,
        );
      }
    }
  }

  private syncComments(file: LiveFile, ids: ReadonlySet<string> | "all") {
    const { view } = file;
    const queries = this.queriesFor(SEGMENT_COMMENTS_QUERY_KEY_PREFIX, file, ids);
    if (!view || !this.input || queries.length === 0) return;
    if (!this.isOpenLocale(file)) {
      // `viewer` is what the person may do in the open language: go-svc knows about the others.
      for (const { query } of queries) {
        void this.queryClient.invalidateQueries({ queryKey: query.queryKey, exact: true });
      }
      return;
    }
    const byKey = new Map<string, Comment[]>();
    for (const comment of view.comments.values()) {
      const comments = byKey.get(comment.keyId);
      if (comments) comments.push(comment);
      else byKey.set(comment.keyId, [comment]);
    }
    for (const { query, segmentId } of queries) {
      if (query.state.data === undefined || !view.keys.has(segmentId)) continue;
      const cached = query.state.data as ProjectFileContentEditorComment[];
      // Equal comments keep their objects, so nothing renders again for them.
      this.queryClient.setQueryData(
        query.queryKey,
        commentsFromRecords(byKey.get(segmentId) ?? [], this.input.viewer, cached),
      );
    }
  }

  private syncRows(view: ScopeView, ids: ReadonlySet<string> | "all") {
    // A merged row stands for several strings, so go-svc works out what it says.
    if (this.input?.grouped) return;
    const live = new Map(
      [...(ids === "all" ? this.rowsById.keys() : ids)].flatMap((segmentId) => {
        const key = this.rowsById.has(segmentId) ? view.keys.get(segmentId) : undefined;
        return key ? [[segmentId, liveRowFromRecord(key, view.locks.has(segmentId))] as const] : [];
      }),
    );
    this.queueSync.applyLiveRows(live);
  }

  /** Changes that decide which rows the open list has, or what its merged rows say. */
  private noteListChanges(previous: ScopeView, view: ScopeView) {
    const { input } = this;
    if (!input) return;
    const membersChanged =
      previous.keys.size !== view.keys.size ||
      [...view.keys.keys()].some((keyId) => !previous.keys.has(keyId));
    const translations = this.changedElsewhere(previous, view);
    this.queueSync.noteRowsChanged([...translations].filter((id) => this.rowsById.has(id)));
    const mergedRowsChanged =
      input.grouped &&
      (translations.size > 0 ||
        changedIds(previous.keys, view.keys).size > 0 ||
        changedIds(previous.locks, view.locks).size > 0);
    if (!membersChanged && !mergedRowsChanged) return;
    this.listMembersChanged ||= membersChanged;
    if (this.listTimer) return;
    const wait = Math.max(
      LIVE_LIST_REFRESH_DELAY_MS,
      this.listRefreshedAt + LIVE_LIST_REFRESH_INTERVAL_MS - Date.now(),
    );
    this.listTimer = setTimeout(() => this.refreshList(), wait);
  }

  /**
   * Strings whose translation changed other than through this editor's own saves. A save's answer
   * is in the cache by the time the feed repeats it; a merged row's save also writes the same text
   * to occurrences the list does not show.
   */
  private changedElsewhere(previous: ScopeView, view: ScopeView) {
    const ids = changedIds(previous.rows, view.rows);
    const saved = new Set<string>();
    for (const segmentId of ids) {
      const record = view.rows.get(segmentId);
      const row = this.rowsById.get(segmentId);
      if (!record || !row) continue;
      const cached = this.queryClient.getQueryData<Target | null>(this.targetKey(row));
      if ((cached?.version ?? 0) >= Number(record.version)) saved.add(record.text);
    }
    return new Set(
      [...ids].filter((segmentId) => {
        const text = view.rows.get(segmentId)?.text;
        return text === undefined || !saved.has(text);
      }),
    );
  }

  private targetKey(row: ContentEditorQueueRow) {
    const { organizationSlug, projectId, targetLocale, fileIdentity } = this.input!;
    return projectFileCatSegmentTargetQueryKey({
      organizationSlug,
      projectId,
      targetLocale,
      ...segmentTargetQueryIdentity(row, fileIdentity),
      externalStringId: row.externalStringId,
    });
  }

  private refreshList() {
    const { input, listMembersChanged } = this;
    this.listTimer = undefined;
    this.listMembersChanged = false;
    this.listRefreshedAt = Date.now();
    if (!input) return;
    if (listMembersChanged && !input.rowsCanMove && !input.grouped) {
      void this.queryClient.invalidateQueries({ queryKey: input.queryKey, exact: true });
      return;
    }
    // A filtered or merged list keeps its rows in place, so nothing moves under the reader.
    void this.queueSync.refreshAfterUnknownChanges();
  }

  /** The feed stopped for a file: read what it kept current once, as without Harmonia. */
  private readOverRest(file: LiveFile) {
    for (const root of [SEGMENT_TARGET_QUERY_KEY_PREFIX, SEGMENT_COMMENTS_QUERY_KEY_PREFIX]) {
      for (const { query, segmentId } of this.queriesFor(root, file, "all")) {
        if (
          root === SEGMENT_TARGET_QUERY_KEY_PREFIX &&
          this.drafts?.isDirty(segmentId, file.targetLocale)
        ) {
          continue;
        }
        void this.queryClient.invalidateQueries({ queryKey: query.queryKey, exact: true });
      }
    }
  }

  private settleOpen() {
    if (!this.openTimer || this.files.size === 0) return;
    const waiting = [...this.files.values()].some(
      (file) => this.isOpenLocale(file) && (!file.view || file.view.status === "connecting"),
    );
    if (!waiting) this.finishOpen();
  }

  private finishOpen() {
    clearTimeout(this.openTimer);
    this.openTimer = undefined;
    const { input } = this;
    if (!input) return;
    void this.queryClient.invalidateQueries({
      queryKey: [SEGMENT_TARGET_QUERY_KEY_PREFIX, input.organizationSlug, input.projectId],
      predicate: ({ queryKey }) => {
        const cell = this.cell(queryKey);
        return (
          !cell ||
          (!this.isLive(cell.sourcePath, cell.targetLocale) &&
            !this.drafts?.isDirty(cell.externalStringId, cell.targetLocale))
        );
      },
    });
  }
}

const liveFileKey = (fileId: string, targetLocale: string) => `${fileId}\0${targetLocale}`;

/** Keys whose record was added, replaced or removed. Records are never changed in place. */
function changedIds<T>(
  previous: ReadonlyMap<string, T> | undefined,
  next: ReadonlyMap<string, T>,
): Set<string> {
  const changed = new Set<string>();
  for (const [id, value] of next) if (previous?.get(id) !== value) changed.add(id);
  if (previous) for (const id of previous.keys()) if (!next.has(id)) changed.add(id);
  return changed;
}

function changedCommentKeys(
  previous: ReadonlyMap<string, Comment> | undefined,
  next: ReadonlyMap<string, Comment>,
) {
  return new Set(
    [...changedIds(previous, next)].flatMap((id) => {
      const comment = next.get(id) ?? previous?.get(id);
      return comment ? [comment.keyId] : [];
    }),
  );
}
