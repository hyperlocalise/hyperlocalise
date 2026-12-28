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
  ContentEditorLiveDrafts,
  ContentEditorLiveEditing,
  ContentEditorStringFocus,
} from "@/packages/content-editor/working-together/live-editing";
import { hashKey } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import type {
  ProjectFileCatTargetRow,
  ProjectFileContentEditorComment,
} from "@/api/routes/project/project.schema";
import { CommentType, type Comment } from "@/lib/harmonia/gen/harmonia/v1/entities_pb";
import type { Rejected } from "@/lib/harmonia/gen/harmonia/v1/mutation_pb";
import type { ScopeView } from "@/lib/harmonia/harmonia-client";
import type { HarmoniaReads } from "@/lib/harmonia/harmonia-provider";
import {
  editedKey,
  type EditContext,
  type EditIntent,
  type Outcome,
  type Pending,
} from "@/lib/harmonia/replica";
import type { ContentEditorQueueSync } from "../queue-sync/content-editor-queue-sync";
import type { ContentEditorQueueRow } from "../queue-sync/content-editor-row-mutation";
import { SEGMENT_COMMENTS_QUERY_KEY_PREFIX } from "../content-editor-segment-comments-key";
import {
  projectFileCatSegmentTargetQueryKey,
  SEGMENT_TARGET_QUERY_KEY_PREFIX,
  segmentTargetQueryIdentity,
} from "../content-editor-segment-target-key";
import type { ContentEditorCellNotice } from "@/packages/content-editor/working-together/conflicts-store";
import type { ContentEditorSourceChange } from "@/packages/content-editor/working-together/typed-over";
import { ContentEditorEditsStore } from "./content-editor-edits-store";
import { ContentEditorNewStringsStore } from "./content-editor-new-strings-store";
import {
  commentsFromRecords,
  liveRowFromRecord,
  targetFromRecord,
} from "./content-editor-live-records";
import {
  changedCommentKeys,
  changedIds,
  pendingSave,
  saveGroup,
  withVersion,
  type ContentEditorLiveCell,
  type ContentEditorLiveFile,
  type ContentEditorLiveSave,
  type ContentEditorLiveScope,
  type ContentEditorLiveSyncInput,
  type ContentEditorLiveTarget,
} from "./content-editor-live-file";
import {
  ContentEditorLiveConflicts,
  type ContentEditorSaveCheck,
  type ContentEditorSettledEdit,
} from "./content-editor-live-conflicts";
import type { FileView } from "@/lib/harmonia/file-parts";
import { ContentEditorLiveFiles } from "./content-editor-live-files";
import { ContentEditorLiveTranslations } from "./content-editor-live-translations";

type Target = ContentEditorLiveTarget;

/** How long an opened file waits to go live before its cached translations are read over REST. */
export const LIVE_OPEN_TIMEOUT_MS = 3_000;
/** Lists whose rows depend on more than their own record are read again this long after a change. */
export const LIVE_LIST_REFRESH_DELAY_MS = 1_000;
/** And at most this often while changes keep coming. */
export const LIVE_LIST_REFRESH_INTERVAL_MS = 5_000;

/** How long a caller that needs a save's answer waits for it. The save itself is kept for longer. */
export const LIVE_ANSWER_TIMEOUT_MS = 15_000;

/**
 * How an edit to a string should be sent: through Harmonia, over REST, or over REST with Harmonia
 * keeping it when REST cannot be reached either.
 */
export type ContentEditorEditRoute = "live" | "rest" | "rest_then_live";

/** The server refused a save that its caller waited for. */
export class ContentEditorRejectedSaveError extends Error {
  override readonly name = "ContentEditorRejectedSaveError";
  constructor(readonly rejection: Rejected) {
    super(rejection.message);
  }
}

/** The server did not answer in time. The save is kept, and may still be accepted or refused. */
export class ContentEditorUnansweredSaveError extends Error {
  override readonly name = "ContentEditorUnansweredSaveError";
}

/**
 * Keeps the open editor's cached translations, comments and rows in step with Harmonia.
 *
 * The caches stay the one place the MobX stores and views read from: this writes what the feed
 * says into them, so nothing has to read it again over REST. A file in the open language, or in
 * one the All languages view shows, is "live" while its replica follows the server. Everything
 * else reads as it did without Harmonia: languages not on screen, files past the limit, connected TMS projects, and every file while the feed cannot be reached.
 *
 * The work is split: {@link ContentEditorLiveFiles} follows files, {@link ContentEditorLiveTranslations}
 * writes translations, and {@link ContentEditorLiveConflicts} settles refused saves. This wires them
 * together, sends edits, and keeps comments and the list current.
 */
export class ContentEditorLiveSync implements ContentEditorLiveEditing {
  private scopeKey = "";
  private listKey = "";
  private rowsById = new Map<string, ContentEditorQueueRow>();
  private drafts: ContentEditorLiveDrafts | null = null;
  private openTimer: ReturnType<typeof setTimeout> | undefined;
  private listTimer: ReturnType<typeof setTimeout> | undefined;
  private listRefreshedAt = Number.NEGATIVE_INFINITY;
  private listMembersChanged = false;
  /** Strings the open files gained that its list has not shown. */
  private readonly addedIds = new Set<string>();
  /** Whether the open list leaves out new strings, because showing them would move its rows. */
  readonly newStrings = new ContentEditorNewStringsStore();
  private unsubscribeCache: (() => void) | undefined;
  /** The person's edits the server has not confirmed, and those it refused. */
  readonly edits: ContentEditorEditsStore;
  private readonly files: ContentEditorLiveFiles;
  private readonly translations: ContentEditorLiveTranslations;
  private readonly conflicts: ContentEditorLiveConflicts;
  private stopEdits: (() => void) | undefined;
  /** Callers that wait for the server's answer, by mutation id. */
  private readonly answers = new Map<string, (outcome: Outcome | null) => void>();
  private readonly settledListeners = new Set<(settled: ContentEditorSettledEdit) => void>();

  constructor(
    private readonly queryClient: QueryClient,
    private readonly reads: HarmoniaReads,
    private readonly queueSync: ContentEditorQueueSync,
  ) {
    this.edits = new ContentEditorEditsStore(
      (mutationIds) => reads.dismiss(mutationIds),
      (edit) => this.conflicts.dropRefusedText(edit),
    );
    const drafts = () => this.drafts;
    this.files = new ContentEditorLiveFiles(queryClient, reads, {
      drafts,
      receive: (file, view) => this.receive(file, view),
    });
    this.translations = new ContentEditorLiveTranslations(
      queryClient,
      this.files,
      this.edits.conflicts,
      drafts,
    );
    this.conflicts = new ContentEditorLiveConflicts(this.files, this.translations, this.edits, {
      drafts,
      row: (segmentId) => this.rowsById.get(segmentId),
      save: (save) => this.save(save),
      report: (settled) => this.report(settled),
      refreshRows: (segmentIds) => queueSync.refreshRows(segmentIds),
    });
  }

  private get input() {
    return this.files.input;
  }

  /** Who else is in the files this follows. */
  get presence() {
    return this.files.presence;
  }

  /** The languages on screen besides the open one, as the All languages view scrolls. */
  showLocales(targetLocales: readonly string[]) {
    this.files.showLocales(targetLocales);
  }

  focusString(field: object, focus: ContentEditorStringFocus) {
    this.files.focusString(field, focus);
  }

  leaveString(field: object) {
    this.files.leaveString(field);
  }

  matches(scope: ContentEditorLiveScope) {
    return this.files.matches(scope);
  }

  attachSaveCheck(check: ContentEditorSaveCheck) {
    return this.conflicts.attachSaveCheck(check);
  }

  showConflict(...conflict: Parameters<ContentEditorLiveConflicts["showConflict"]>) {
    this.conflicts.showConflict(...conflict);
  }

  keepMine(notice: ContentEditorCellNotice) {
    return this.conflicts.keepMine(notice);
  }

  keepOverSource(change: ContentEditorSourceChange) {
    return this.conflicts.keepOverSource(change);
  }

  takeTheirs(notice: ContentEditorCellNotice) {
    this.conflicts.takeTheirs(notice);
  }

  start() {
    if (!this.stopEdits) {
      const stopWatching = this.reads.watchEdits((state) => {
        this.edits.update(state);
        if (state.connection === "offline") this.stopWaiting();
      });
      const stopSettled = this.reads.onSettled((edit, outcome) => this.settled(edit, outcome));
      this.stopEdits = () => {
        stopWatching();
        stopSettled();
      };
    }
    // A REST read that began before a change can land after it and put the old value back.
    this.unsubscribeCache ??= this.queryClient.getQueryCache().subscribe((event) => {
      if (event.type === "observerAdded") this.files.noteOnScreen(event.query.queryKey);
      if (event.type !== "updated") return;
      const { query, action } = event;
      if (action.type === "fetch" || (action.type === "success" && action.manual)) {
        this.translations.noteBeforeRead(query);
      }
      if (action.type !== "success" || action.manual) return;
      const cell = this.files.cell(query.queryKey);
      const file = cell && this.files.find(cell.sourcePath, cell.targetLocale);
      if (!file) return;
      void Promise.resolve().then(() => {
        if (!this.unsubscribeCache) return;
        if (cell.kind === "target")
          this.translations.keepBaseUnderDraft(file, cell.externalStringId, query);
        const ids = new Set([cell.externalStringId]);
        if (file.view?.status !== "live") {
          // REST does not know about an edit that has not been sent.
          if (cell.kind === "target" && pendingSave(file.view, cell.externalStringId))
            this.translations.syncTargets(file, ids);
          else if (cell.kind === "comments") this.syncPendingComments(file);
          return;
        }
        // The read may also be ahead of the feed, so only a newer version replaces it.
        if (cell.kind === "target")
          this.translations.syncTargets(file, ids, { isAhead: () => false });
        else if (this.files.isOpenLocale(file)) this.syncComments(file, ids);
      });
    });
  }

  dispose() {
    this.unsubscribeCache?.();
    this.unsubscribeCache = undefined;
    this.stopEdits?.();
    this.stopEdits = undefined;
    this.stopWaiting();
    this.files.dispose();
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
    const listKey = hashKey(input.queryKey);
    if (listKey !== this.listKey) {
      this.listKey = listKey;
      this.forgetNewStrings();
    }
    const previousRows = this.rowsById;
    if (this.input?.rows !== input.rows || previousRows.size === 0) {
      this.rowsById = new Map(input.rows.map((row) => [row.externalStringId, row]));
    }
    this.files.input = input;
    this.settleNewStrings();
    this.files.followFiles();
    const added = new Set(
      [...this.rowsById.keys()].filter((segmentId) => !previousRows.has(segmentId)),
    );
    if (added.size > 0) {
      for (const file of this.files.values()) {
        if (this.files.isOpenLocale(file) && file.view?.status === "live") {
          this.syncRows(file.view, added);
        }
      }
    }
    this.settleOpen();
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

  attachDrafts(drafts: ContentEditorLiveDrafts) {
    this.drafts = drafts;
    this.edits.conflicts.setDrafts(drafts);
    const unsubscribe = drafts.subscribe(() => {
      this.translations.releaseHeld();
      this.conflicts.clearSettledNotices();
    });
    return () => {
      unsubscribe();
      if (this.drafts !== drafts) return;
      this.drafts = null;
      this.edits.conflicts.setDrafts(null);
    };
  }

  /**
   * Whether the feed keeps this string current in this language, or every string of the file when
   * none is given.
   */
  isLive(sourcePath: string, targetLocale: string, externalStringId?: string) {
    const { view } = this.files.findLive(sourcePath, targetLocale) ?? {};
    if (view?.partial) {
      return externalStringId !== undefined && view.keys.has(externalStringId);
    }
    // The feed carries strings. A whole image, video or document has none, and is read over REST.
    return Boolean(view?.keys.size);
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
        const { sourcePath } = segmentTargetQueryIdentity(row, input.fileIdentity);
        const file = this.files.find(sourcePath, targetLocale);
        if (file && pendingSave(file.view, row.externalStringId)) {
          // The person's own save is newer than anything the page can say.
          if (cached === undefined) {
            this.queryClient.setQueryData<Target | null>(queryKey, target);
            this.translations.syncTargets(file, new Set([row.externalStringId]));
          }
        } else if (isNewer && !replacesUnderDraft) {
          this.queryClient.setQueryData<Target | null>(queryKey, target);
        }
      }
    }
  }

  /** One string's comments from the replica, or undefined when it does not hold the string. */
  comments(input: { sourcePath: string; targetLocale: string; externalStringId: string }) {
    const file = this.files.find(input.sourcePath, input.targetLocale);
    const { view } = file ?? {};
    if (
      !this.input ||
      !file ||
      !this.files.isOpenLocale(file) ||
      !view?.keys.has(input.externalStringId)
    )
      return undefined;
    return commentsFromRecords(
      [...view.comments.values()].filter((comment) => comment.keyId === input.externalStringId),
      this.input.viewer,
    );
  }

  /** The version of a string's translation in the replica, or 0 for none. */
  syncedVersion(cell: ContentEditorLiveCell) {
    const { view } = this.files.find(cell.sourcePath, cell.targetLocale) ?? {};
    return Number(view?.rows.get(cell.externalStringId)?.version ?? 0);
  }

  /** How to send an edit to this string. */
  editRoute(cell: ContentEditorLiveCell): ContentEditorEditRoute {
    const { view } = this.files.find(cell.sourcePath, cell.targetLocale) ?? {};
    if (!view?.keys.has(cell.externalStringId) || view.status === "denied") return "rest";
    // Edits to one string must arrive in the order they were made.
    if (pendingSave(view, cell.externalStringId)) return "live";
    return view.status === "unavailable" ? "rest_then_live" : "live";
  }

  /**
   * Saves a translation through Harmonia, which shows it at once. Resolves with what the editor
   * shows once the browser has stored the save, or, with `waitForAnswer`, once the server has
   * answered or cannot be reached. With `requireAnswer`, no answer is an error. Resolves with
   * undefined when the save has to go over REST.
   */
  async save(
    save: ContentEditorLiveSave,
    options?: { waitForAnswer?: boolean; requireAnswer?: boolean },
  ): Promise<Target | undefined> {
    const { externalStringId: keyId, targetLocale, text, approve, group, qa } = save;
    const file = this.files.find(save.sourcePath, targetLocale);
    if (!file) return undefined;
    const mutationId = await this.send(
      file,
      {
        case: "saveTranslation",
        value: {
          keyId,
          locale: targetLocale,
          text,
          approve,
          group: group ? saveGroup(group) : undefined,
          qa,
          baseSourceText: save.baseSourceText,
        },
      },
      { baseVersion: BigInt(save.baseVersion), baseText: save.baseText },
    );
    if (mutationId === undefined) return undefined;
    const record = file.view?.rows.get(keyId);
    const saved: Target = record
      ? withVersion(targetFromRecord(record), save.baseVersion)
      : { text, externalTranslationId: null, isApproved: approve, version: save.baseVersion };
    if (!options?.waitForAnswer && !options?.requireAnswer) return saved;
    const outcome = await this.answer(mutationId);
    if (!outcome) {
      if (options.requireAnswer) throw new ContentEditorUnansweredSaveError();
      return saved;
    }
    if ("rejection" in outcome) throw new ContentEditorRejectedSaveError(outcome.rejection);
    return withVersion(saved, Number(outcome.version));
  }

  /** Posts a comment, or a reply, on a string. Resolves false when it has to go over REST. */
  async addComment(
    cell: ContentEditorLiveCell,
    comment: { text: string; parentId?: string; mentionedUserIds?: string[] },
  ) {
    const file = this.files.find(cell.sourcePath, cell.targetLocale);
    if (!file || !this.canComment(file, comment.parentId)) return false;
    const mutationId = await this.send(file, {
      case: "addComment",
      value: {
        commentId: crypto.randomUUID(),
        keyId: cell.externalStringId,
        locale: cell.targetLocale,
        type: CommentType.COMMENT,
        ...comment,
      },
    });
    return mutationId !== undefined;
  }

  /** Resolves or reopens a comment. Resolves false when it has to go over REST. */
  async resolveComment(cell: ContentEditorLiveCell, commentId: string, resolved: boolean) {
    const file = this.files.find(cell.sourcePath, cell.targetLocale);
    if (!file || !this.canComment(file, commentId)) return false;
    const mutationId = await this.send(file, {
      case: "resolveComment",
      value: { commentId, resolved },
    });
    return mutationId !== undefined;
  }

  /** Issues are more than comments, and other languages' comments are read over REST. */
  private canComment(file: ContentEditorLiveFile, commentId: string | undefined) {
    if (!this.files.isOpenLocale(file)) return false;
    return (
      commentId === undefined || file.view?.comments.get(commentId)?.type === CommentType.COMMENT
    );
  }

  /** Calls back with the server's answers to edits in the open files. */
  onSettled(listener: (settled: ContentEditorSettledEdit) => void) {
    this.settledListeners.add(listener);
    return () => {
      this.settledListeners.delete(listener);
    };
  }

  /** The browser may be unable to store the edit, as in some private windows. */
  private async send(file: ContentEditorLiveFile, intent: EditIntent, context?: EditContext) {
    try {
      return await this.reads.edit(this.files.scopeOf(file), intent, context);
    } catch {
      return undefined;
    }
  }

  private answer(mutationId: string) {
    return new Promise<Outcome | null>((resolve) => {
      if (this.edits.isOffline) return resolve(null);
      const finish = (outcome: Outcome | null) => {
        clearTimeout(timer);
        this.answers.delete(mutationId);
        resolve(outcome);
      };
      const timer = setTimeout(() => finish(null), LIVE_ANSWER_TIMEOUT_MS);
      this.answers.set(mutationId, finish);
    });
  }

  private stopWaiting() {
    for (const finish of this.answers.values()) finish(null);
  }

  /** Runs before the edit's scope is published with the outcome in it. */
  private settled(edit: Pending, outcome: Outcome) {
    const { mutationId, intent, baseVersion } = edit.mutation;
    const answer = this.answers.get(mutationId);
    const { input } = this;
    const file =
      input?.projectId === edit.scope.projectId && input.branch === edit.scope.branch
        ? this.files.get(edit.scope.fileId, edit.scope.locale)
        : undefined;
    if ("rejection" in outcome) {
      if (file) {
        this.conflicts.refuse(edit, outcome.rejection, answer !== undefined);
      }
    } else if (file && intent.case === "saveTranslation" && outcome.version > BigInt(0)) {
      this.translations.confirmSave(file, {
        segmentId: intent.value.keyId,
        text: intent.value.text,
        baseVersion: Number(baseVersion),
        version: Number(outcome.version),
      });
    }
    answer?.(outcome);
    const segmentId = file && editedKey(file.view, edit);
    if (file && segmentId && "version" in outcome) {
      const { sourcePath, targetLocale } = file;
      const version = Number(outcome.version);
      this.report({ edit, segmentId, sourcePath, targetLocale, version });
    }
  }

  private report(settled: ContentEditorSettledEdit) {
    for (const listener of this.settledListeners) listener(settled);
  }

  private clearFiles() {
    this.files.clear();
    this.translations.clear();
    this.conflicts.clear();
    clearTimeout(this.openTimer);
    this.openTimer = undefined;
    clearTimeout(this.listTimer);
    this.listTimer = undefined;
    this.listMembersChanged = false;
    this.forgetNewStrings();
  }

  private receive(file: ContentEditorLiveFile, view: FileView) {
    const previous = file.view;
    file.view = view;
    // Strings of a large file arrive as the person scrolls to them.
    const arrived = new Set([...view.keys.keys()].filter((id) => !previous?.keys.has(id)));
    // The person can be in a string before it has arrived.
    if (
      this.files.focus &&
      view.status === "live" &&
      (previous?.status !== "live" || this.files.focus.segmentIds.some((id) => arrived.has(id)))
    )
      this.files.sendFocus();
    if (view.status === "unavailable" || view.status === "denied") {
      if (previous?.status !== view.status) this.readOverRest(file);
    } else if (view.status === "live" && previous?.status !== "live") {
      // Anything cached may have changed while the feed was not followed.
      this.translations.syncTargets(file, "all");
      this.syncComments(file, "all");
      // The list's rows are the open language's: its locks, and what its filters go by.
      if (this.files.isOpenLocale(file)) {
        this.syncRows(view, "all");
        if (previous?.keys.size) this.noteListChanges(previous, view);
      }
    } else {
      const translations = changedIds(previous?.rows, view.rows);
      if (this.files.isOpenLocale(file) && view.status === "live" && previous) {
        this.noteListChanges(previous, view);
      }
      // What changed before a string arrived is brought up to date, and not marked as new.
      const known = new Set([...translations].filter((id) => !arrived.has(id)));
      this.translations.syncTargets(file, known, { highlight: view.status === "live" });
      this.translations.syncTargets(file, arrived);
      if (view.status === "live") {
        this.syncComments(
          file,
          new Set([...arrived, ...changedCommentKeys(previous?.comments, view.comments)]),
        );
        if (this.files.isOpenLocale(file)) {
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
    if (view.status !== "live") {
      const saves = [...(previous?.pending ?? []), ...view.pending].flatMap(({ mutation }) =>
        mutation.intent.case === "saveTranslation" ? [mutation.intent.value.keyId] : [],
      );
      this.translations.syncTargets(file, new Set(saves));
      this.syncPendingComments(file);
    }
    if (view.status === "live" && previous) this.conflicts.noteDeletedStrings(file, previous, view);
    this.conflicts.settleRefusals(file);
    this.settleOpen();
  }

  private syncComments(file: ContentEditorLiveFile, ids: ReadonlySet<string> | "all") {
    const { view } = file;
    const queries = this.files.queriesFor(SEGMENT_COMMENTS_QUERY_KEY_PREFIX, file, ids);
    if (!view || !this.input || queries.length === 0) return;
    if (!this.files.isOpenLocale(file)) {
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

  /**
   * Adds comments the server does not have yet to those on screen. While the feed is not live, what
   * REST read can be newer than the replica, so the rest stay as they are.
   */
  private syncPendingComments(file: ContentEditorLiveFile) {
    const { view } = file;
    if (!view || !this.input || !this.files.isOpenLocale(file)) return;
    const byKey = new Map<string, Comment[]>();
    for (const { mutation } of view.pending) {
      const { intent } = mutation;
      if (intent.case !== "addComment" && intent.case !== "resolveComment") continue;
      const comment = view.comments.get(intent.value.commentId);
      if (comment) byKey.set(comment.keyId, [...(byKey.get(comment.keyId) ?? []), comment]);
    }
    for (const { query, segmentId } of this.files.queriesFor(
      SEGMENT_COMMENTS_QUERY_KEY_PREFIX,
      file,
      new Set(byKey.keys()),
    )) {
      const cached = query.state.data as ProjectFileContentEditorComment[] | undefined;
      if (!cached) continue;
      const edited = commentsFromRecords(byKey.get(segmentId) ?? [], this.input.viewer, cached);
      this.queryClient.setQueryData(query.queryKey, [
        ...cached.map(
          (comment) =>
            edited.find((entry) => entry.externalCommentId === comment.externalCommentId) ??
            comment,
        ),
        ...edited.filter(
          (comment) =>
            !cached.some((entry) => entry.externalCommentId === comment.externalCommentId),
        ),
      ]);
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
  private noteListChanges(previous: FileView, view: FileView) {
    const { input } = this;
    if (!input) return;
    const { partial } = view;
    // The strings the file has, or for a large one those it gained: the view has only some.
    const members = partial?.added ?? view.keys;
    const previousMembers = partial ? (previous.partial?.added ?? new Map()) : previous.keys;
    const membersChanged = partial
      ? previous.partial !== undefined && previous.partial.strings !== partial.strings
      : previous.keys.size !== view.keys.size ||
        [...view.keys.keys()].some((keyId) => !previous.keys.has(keyId));
    const translations = this.changedElsewhere(previous, view);
    this.queueSync.noteRowsChanged([...translations].filter((id) => this.rowsById.has(id)));
    // A large file does not say which strings changed outside its parts. Loaded rows can be among
    // them, and those that left a filtered list move where its next page starts.
    const changedAnywhere =
      partial !== undefined &&
      previous.partial !== undefined &&
      previous.partial.content !== partial.content;
    const mergedRowsChanged =
      input.grouped &&
      (translations.size > 0 ||
        (!partial &&
          (changedIds(previous.keys, view.keys).size > 0 ||
            changedIds(previous.locks, view.locks).size > 0)));
    const rowsMayHaveMoved = changedAnywhere && (input.rowsCanMove || input.grouped);
    if (!membersChanged && !mergedRowsChanged && !rowsMayHaveMoved) return;
    this.listMembersChanged ||= membersChanged;
    if (membersChanged && (input.rowsCanMove || input.grouped)) {
      for (const keyId of members.keys()) {
        if (!previousMembers.has(keyId)) this.addedIds.add(keyId);
      }
      for (const keyId of previousMembers.keys()) {
        if (!members.has(keyId)) this.addedIds.delete(keyId);
      }
    }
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
  private changedElsewhere(previous: FileView, view: FileView) {
    // Strings that come and go as the person scrolls in a large file have not changed.
    const ids = new Set(
      [...changedIds(previous.rows, view.rows)].filter(
        (id) => !view.partial || (previous.keys.has(id) && view.keys.has(id)),
      ),
    );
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
    // A filtered or merged list keeps its rows in place, so nothing moves under the reader. New
    // strings that belong in it are offered instead.
    const { listKey } = this;
    void this.queueSync.refreshAfterUnknownChanges().then(() => {
      const { unlisted } = this.queueSync;
      if (this.listKey !== listKey || !unlisted) return;
      const isLeftOut = [...this.addedIds].some((segmentId) => unlisted.rowIds.has(segmentId));
      this.newStrings.setWaiting(isLeftOut || (unlisted.hasMoreRows && this.addedIds.size > 0));
      this.settleNewStrings();
    });
  }

  /** Reads the open list again from its start, with its new strings in their places. */
  async showNewStrings() {
    const { input } = this;
    if (!input) return;
    this.forgetNewStrings();
    await this.queryClient.invalidateQueries({ queryKey: input.queryKey, exact: true });
  }

  private forgetNewStrings() {
    this.addedIds.clear();
    this.newStrings.setWaiting(false);
  }

  /** The list can come to show the new strings by itself, as its next page loads. */
  private settleNewStrings() {
    for (const segmentId of this.addedIds) {
      if (this.rowsById.has(segmentId)) this.addedIds.delete(segmentId);
    }
    if (this.addedIds.size === 0) this.newStrings.setWaiting(false);
  }

  /** The feed stopped for a file: read what it kept current once, as without Harmonia. */
  private readOverRest(file: ContentEditorLiveFile) {
    for (const root of [SEGMENT_TARGET_QUERY_KEY_PREFIX, SEGMENT_COMMENTS_QUERY_KEY_PREFIX]) {
      for (const { query, segmentId } of this.files.queriesFor(root, file, "all")) {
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
      (file) =>
        this.files.isOpenLocale(file) &&
        (!file.view || file.view.status === "connecting" || file.view.partial?.isLoading),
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
        const cell = this.files.cell(queryKey);
        return (
          !cell ||
          (!this.isLive(cell.sourcePath, cell.targetLocale, cell.externalStringId) &&
            !this.drafts?.isDirty(cell.externalStringId, cell.targetLocale))
        );
      },
    });
  }
}
