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
import type { Query, QueryClient, QueryKey } from "@tanstack/react-query";

import type {
  ProjectFileCatTargetRow,
  ProjectFileContentEditorComment,
  ProjectFileContentEditorTranslation,
} from "@/api/routes/project/project.schema";
import {
  CommentType,
  TranslationStatus,
  type Comment,
  type Translation,
} from "@/lib/harmonia/gen/harmonia/v1/entities_pb";
import {
  RejectReason,
  type Rejected,
  type SaveGroup,
} from "@/lib/harmonia/gen/harmonia/v1/mutation_pb";
import type { ScopeView } from "@/lib/harmonia/harmonia-client";
import type { HarmoniaReads } from "@/lib/harmonia/harmonia-provider";
import {
  ownText,
  type EditContext,
  type EditIntent,
  type Outcome,
  type Pending,
} from "@/lib/harmonia/replica";
import type { TranslationSaveQaReport } from "@/lib/qa/revision-qa-check";

import {
  ContentEditorPresenceStore,
  presenceFileKey as liveFileKey,
} from "@/packages/content-editor/working-together/presence-store";
import type { ContentEditorQueueSync } from "../queue-sync/content-editor-queue-sync";
import type { ContentEditorFormatCheck } from "@/packages/strings/describing-strings/string-types";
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
import type {
  ContentEditorCell,
  ContentEditorCellNotice,
} from "@/packages/content-editor/working-together/conflicts-store";
import type { ContentEditorSourceChange } from "@/packages/content-editor/working-together/typed-over";
import { ContentEditorEditsStore } from "./content-editor-edits-store";
import { ContentEditorNewStringsStore } from "./content-editor-new-strings-store";
import {
  commentsFromRecords,
  liveRowFromRecord,
  targetFromRecord,
  type ContentEditorCommentViewer,
} from "./content-editor-live-records";

type Target = ProjectFileContentEditorTranslation;

/**
 * Files followed at once. An All Files list can span more: it follows the ones with rows on
 * screen, and the rest keep reading over REST until they are scrolled to.
 */
export const MAX_LIVE_FILES = 16;
/** Files in one language followed at once. The gateway allows 64 for one connection. */
export const MAX_LIVE_SCOPES = 48;
/** How long an opened file waits to go live before its cached translations are read over REST. */
export const LIVE_OPEN_TIMEOUT_MS = 3_000;
/** Lists whose rows depend on more than their own record are read again this long after a change. */
export const LIVE_LIST_REFRESH_DELAY_MS = 1_000;
/** And at most this often while changes keep coming. */
export const LIVE_LIST_REFRESH_INTERVAL_MS = 5_000;

/** Scrolling settles this long before the files on screen are followed. */
export const LIVE_FOLLOW_DELAY_MS = 200;
/** How long a string changed by someone else stays marked. */
export const CHANGE_HIGHLIGHT_MS = 2_000;

/** How long a caller that needs a save's answer waits for it. The save itself is kept for longer. */
export const LIVE_ANSWER_TIMEOUT_MS = 15_000;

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

/** One string in one language. */
type Cell = { sourcePath: string; targetLocale: string; externalStringId: string };

export type ContentEditorLiveSave = Cell & {
  text: string;
  approve: boolean;
  /** The translation the person saw: its version, or 0 for none, and its text. */
  baseVersion: number;
  baseText: string | undefined;
  /** The source text the person translated. */
  baseSourceText?: string;
  /** Every string of a merged row, or some of them, and the texts the person saw in them. */
  group?: {
    sourcePath: string;
    sourcePaths?: string[];
    occurrenceIds?: string[];
    baseTexts: readonly string[];
  } | null;
  qa?: TranslationSaveQaReport;
};

/**
 * How an edit to a string should be sent: through Harmonia, over REST, or over REST with Harmonia
 * keeping it when REST cannot be reached either.
 */
export type ContentEditorEditRoute = "live" | "rest" | "rest_then_live";

export type ContentEditorSettledEdit = {
  edit: Pending;
  segmentId: string;
  targetLocale: string;
  sourcePath: string;
} & (
  | { version: number }
  | {
      rejection: Rejected;
      /** The refused text is in its input again. */
      isRestored: boolean;
      /** Whoever sent it waited for the answer, and shows it. */
      isAwaited: boolean;
    }
);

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

type ConflictNotice = Extract<ContentEditorCellNotice, { kind: "conflict" }>;

type LiveScope = { organizationSlug: string; projectId: string };

/** A newer translation, and what its query showed under the unsaved text. */
type UnseenTarget = { query: Query; base: Target | null; read: Target | null };

/** Runs before a save. Resolves with its QA report, and rejects when the text may not be saved. */
export type ContentEditorSaveCheck = (save: {
  segment: Pick<ContentEditorQueueRow, "externalStringId" | "sourceText" | "maxLength">;
  sourcePath: string;
  targetLocale: string;
  text: string;
  reportedChecks?: readonly ContentEditorFormatCheck[];
}) => Promise<TranslationSaveQaReport | undefined>;

/**
 * Keeps the open editor's cached translations, comments and rows in step with Harmonia.
 *
 * The caches stay the one place the MobX stores and views read from: this writes what the feed
 * says into them, so nothing has to read it again over REST. A file in the open language, or in
 * one the All languages view shows, is "live" while its replica follows the server. Everything
 * else reads as it did without Harmonia: languages not on screen, files past
 * {@link MAX_LIVE_FILES}, connected TMS projects, and every file while the feed cannot be reached.
 */
export class ContentEditorLiveSync implements ContentEditorLiveEditing {
  /** Who else is in the files this follows. */
  readonly presence = new ContentEditorPresenceStore();
  /** The fields the person is in, the latest last. An open image stays while they type elsewhere. */
  private readonly fields = new Map<object, ContentEditorStringFocus>();
  private isFocusSent = false;
  private input: ContentEditorLiveSyncInput | null = null;
  private scopeKey = "";
  private listKey = "";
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
  private followTimer: ReturnType<typeof setTimeout> | undefined;
  /** By {@link cellKey}. */
  private readonly highlightTimers = new Map<string, ReturnType<typeof setTimeout>>();
  /** What a target query held before the read it is making, which may land under unsaved text. */
  private readonly beforeRead = new WeakMap<Query, Target | null | undefined>();
  /** By {@link cellKey}: newer translations REST read under unsaved text, kept out of the cache. */
  private readonly unseen = new Map<string, UnseenTarget>();
  private checkSave: ContentEditorSaveCheck | null = null;
  /** Strings the open files gained that its list has not shown. */
  private readonly addedIds = new Set<string>();
  /** Whether the open list leaves out new strings, because showing them would move its rows. */
  readonly newStrings = new ContentEditorNewStringsStore();
  private unsubscribeCache: (() => void) | undefined;
  /** The person's edits the server has not confirmed, and those it refused. */
  readonly edits: ContentEditorEditsStore;
  private stopEdits: (() => void) | undefined;
  /** Callers that wait for the server's answer, by mutation id. */
  private readonly answers = new Map<string, (outcome: Outcome | null) => void>();
  private readonly settledListeners = new Set<(settled: ContentEditorSettledEdit) => void>();
  /** By {@link cellKey}: the strings a refused save would have written, to save to them again. */
  private readonly refusedGroups = new Map<string, NonNullable<ContentEditorLiveSave["group"]>>();
  /** Refused edits whose scope has not been published without them yet. */
  private refusals: { edit: Pending; rejection: Rejected; isAwaited: boolean }[] = [];

  constructor(
    private readonly queryClient: QueryClient,
    private readonly reads: HarmoniaReads,
    private readonly queueSync: ContentEditorQueueSync,
  ) {
    this.edits = new ContentEditorEditsStore(
      (mutationIds) => reads.dismiss(mutationIds),
      (edit) => this.dropRefusedText(edit),
    );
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
      if (event.type === "observerAdded") this.noteOnScreen(event.query.queryKey);
      if (event.type !== "updated") return;
      const { query, action } = event;
      if (action.type === "fetch" || (action.type === "success" && action.manual)) {
        this.beforeRead.set(query, query.state.data as Target | null | undefined);
      }
      if (action.type !== "success" || action.manual) return;
      const cell = this.cell(query.queryKey);
      const file = cell && this.file(cell.sourcePath, cell.targetLocale);
      if (!file) return;
      void Promise.resolve().then(() => {
        if (!this.unsubscribeCache) return;
        if (cell.kind === "target") this.keepBaseUnderDraft(file, cell.externalStringId, query);
        const ids = new Set([cell.externalStringId]);
        if (file.view?.status !== "live") {
          // REST does not know about an edit that has not been sent.
          if (cell.kind === "target" && pendingSave(file.view, cell.externalStringId))
            this.syncTargets(file, ids);
          else if (cell.kind === "comments") this.syncPendingComments(file);
          return;
        }
        // The read may also be ahead of the feed, so only a newer version replaces it.
        if (cell.kind === "target") this.syncTargets(file, ids, { isAhead: () => false });
        else if (this.isOpenLocale(file)) this.syncComments(file, ids);
      });
    });
  }

  dispose() {
    this.unsubscribeCache?.();
    this.unsubscribeCache = undefined;
    this.stopEdits?.();
    this.stopEdits = undefined;
    this.stopWaiting();
    this.fields.clear();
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
    this.input = input;
    this.settleNewStrings();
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

  /**
   * The person is in the input for this string: any one of them, when it saves to several. A whole
   * document also gives its file's id, for when it has no strings.
   */
  focusString(field: object, focus: ContentEditorStringFocus) {
    this.fields.delete(field);
    this.fields.set(field, focus);
    this.sendFocus();
  }

  /** The person left that input. They are then back on what is still open, if anything. */
  leaveString(field: object) {
    if (this.fields.delete(field)) this.sendFocus();
  }

  private get focus(): ContentEditorStringFocus | undefined {
    return [...this.fields.values()].at(-1);
  }

  private sendFocus() {
    const { focus, input } = this;
    if (focus && input) {
      for (const file of this.files.values()) {
        if (file.targetLocale !== focus.targetLocale) continue;
        const keyId = focus.segmentIds.find((segmentId) => isInFile(file, segmentId));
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
    this.edits.conflicts.setDrafts(drafts);
    const unsubscribe = drafts.subscribe(() => {
      this.releaseHeld();
      this.clearSettledNotices();
    });
    return () => {
      unsubscribe();
      if (this.drafts !== drafts) return;
      this.drafts = null;
      this.edits.conflicts.setDrafts(null);
    };
  }

  /** The checks of the editor's own saves, for saves made from a conflict. */
  attachSaveCheck(check: ContentEditorSaveCheck) {
    this.checkSave = check;
    return () => {
      if (this.checkSave === check) this.checkSave = null;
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
    // The feed carries strings. A whole image, video or document has none, and is read over REST.
    return Boolean(this.liveFile(sourcePath, targetLocale)?.view?.keys.size);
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
        const file = this.file(sourcePath, targetLocale);
        if (file && pendingSave(file.view, row.externalStringId)) {
          // The person's own save is newer than anything the page can say.
          if (cached === undefined) {
            this.queryClient.setQueryData<Target | null>(queryKey, target);
            this.syncTargets(file, new Set([row.externalStringId]));
          }
        } else if (isNewer && !replacesUnderDraft) {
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

  /** The version of a string's translation in the replica, or 0 for none. */
  syncedVersion(cell: Cell) {
    const { view } = this.file(cell.sourcePath, cell.targetLocale) ?? {};
    return Number(view?.rows.get(cell.externalStringId)?.version ?? 0);
  }

  /** How to send an edit to this string. */
  editRoute(cell: Cell): ContentEditorEditRoute {
    const { view } = this.file(cell.sourcePath, cell.targetLocale) ?? {};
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
    const file = this.file(save.sourcePath, targetLocale);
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
    cell: Cell,
    comment: { text: string; parentId?: string; mentionedUserIds?: string[] },
  ) {
    const file = this.file(cell.sourcePath, cell.targetLocale);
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
  async resolveComment(cell: Cell, commentId: string, resolved: boolean) {
    const file = this.file(cell.sourcePath, cell.targetLocale);
    if (!file || !this.canComment(file, commentId)) return false;
    const mutationId = await this.send(file, {
      case: "resolveComment",
      value: { commentId, resolved },
    });
    return mutationId !== undefined;
  }

  /** Issues are more than comments, and other languages' comments are read over REST. */
  private canComment(file: LiveFile, commentId: string | undefined) {
    if (!this.isOpenLocale(file)) return false;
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
  private async send(file: LiveFile, intent: EditIntent, context?: EditContext) {
    const { projectId, branch } = this.input!;
    const scope = { projectId, branch, fileId: file.fileId, locale: file.targetLocale };
    try {
      return await this.reads.edit(scope, intent, context);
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
        ? this.files.get(liveFileKey(edit.scope.fileId, edit.scope.locale))
        : undefined;
    if ("rejection" in outcome) {
      if (file) {
        const isAwaited = answer !== undefined;
        this.refusals.push({ edit, rejection: outcome.rejection, isAwaited });
        // Whoever waited still has the text, in the input it was saved from.
        if (isAwaited) this.edits.dismiss([mutationId]);
      }
    } else if (file && intent.case === "saveTranslation" && outcome.version > BigInt(0)) {
      // The text on screen is now this version, also under newer unsaved text: that was typed over
      // the person's own save, so it must not be refused as out of date.
      const { keyId, text } = intent.value;
      for (const { query } of this.queriesFor(
        SEGMENT_TARGET_QUERY_KEY_PREFIX,
        file,
        new Set([keyId]),
      )) {
        const cached = query.state.data as Target | null | undefined;
        if (cached?.text === text && (cached.version ?? 0) === Number(baseVersion)) {
          this.queryClient.setQueryData<Target | null>(
            query.queryKey,
            withVersion(cached, Number(outcome.version)),
          );
        }
      }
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

  /** Shows the server's translation again in place of a refused one, and keeps its text. */
  private settleRefusals(file: LiveFile) {
    const { view } = file;
    const refusals = this.refusals.filter(
      ({ edit }) => liveFileKey(edit.scope.fileId, edit.scope.locale) === fileKey(file),
    );
    if (!view || refusals.length === 0) return;
    this.refusals = this.refusals.filter((refusal) => !refusals.includes(refusal));
    for (const { edit, rejection, isAwaited } of refusals) {
      const segmentId = editedKey(view, edit);
      if (!segmentId) continue;
      let isRestored = false;
      if (edit.mutation.intent.case === "saveTranslation" && !pendingSave(view, segmentId)) {
        const record = view.rows.get(segmentId);
        this.showServerTarget(file, segmentId);
        this.held.get(file.targetLocale)?.delete(segmentId);
        const text = ownText(edit);
        isRestored =
          !isAwaited &&
          text !== undefined &&
          (this.drafts?.restore?.({
            sourcePath: file.sourcePath,
            targetLocale: file.targetLocale,
            segmentId,
            text,
            savedText: record?.text ?? "",
          }) ??
            false);
        const { sourcePath, targetLocale } = file;
        const cell = { sourcePath, targetLocale, segmentId };
        if (text !== undefined && this.drafts?.isDirty(segmentId, file.targetLocale)) {
          // An awaited edit was dismissed already: its text never left the input.
          const mutationId = isAwaited ? undefined : edit.mutation.mutationId;
          const { approve, group, baseSourceText } = edit.mutation.intent.value;
          if (rejection.reason === RejectReason.CONFLICT) {
            this.edits.conflicts.show({
              ...cell,
              ...this.refusedOver(cell, rejection, record, group),
              kind: "conflict",
              changedBy: rejection.changedByName,
              mutationId,
              approve,
            });
          } else if (rejection.reason === RejectReason.SOURCE_CHANGED) {
            // The string is in the feed, and so is its new source.
            const newerSource = view.keys.get(segmentId)?.sourceText;
            this.edits.conflicts.typedOver.refuse(cell, {
              sourceText: baseSourceText,
              newerSource,
              approve,
            });
            if (group) this.refusedGroups.set(cellKey(segmentId, targetLocale), savedGroup(group));
          } else if (rejection.reason === RejectReason.NOT_FOUND) {
            this.edits.conflicts.show({ ...cell, kind: "deleted", mutationId });
          }
        }
      }
      const { sourcePath, targetLocale } = file;
      this.report({
        edit,
        segmentId,
        sourcePath,
        targetLocale,
        rejection,
        isRestored,
        isAwaited,
      });
    }
  }

  /**
   * What the server holds in place of a refused save. A save to several identical strings can be
   * refused for another one than the row's own.
   */
  private refusedOver(
    { segmentId, targetLocale }: { segmentId: string; targetLocale: string },
    rejection: Rejected,
    record: Translation | undefined,
    group: SaveGroup | undefined,
  ) {
    const current =
      rejection.current?.entity.case === "translation" ? rejection.current.entity.value : record;
    const theirs = current?.text ?? "";
    const isApproved = current?.status === TranslationStatus.APPROVED;
    if (!group) return { theirs, isApproved };
    const saved = savedGroup(group);
    const seenTexts = withText(saved.baseTexts, theirs);
    this.refusedGroups.set(cellKey(segmentId, targetLocale), saved);
    const copies = { changed: rejection.changedCopies, total: rejection.copies };
    return { theirs, isApproved, seenTexts, ...(copies.total > 1 ? { copies } : {}) };
  }

  /**
   * REST refused a save as out of date, and the translation has been read again. Shows it next to
   * the person's text.
   */
  showConflict(
    cell: Cell,
    conflict: Pick<ConflictNotice, "changedBy" | "approve"> &
      Partial<Pick<ConflictNotice, "theirs" | "isApproved" | "copies" | "seenTexts">>,
    group?: ContentEditorLiveSave["group"],
  ) {
    const { sourcePath, targetLocale, externalStringId: segmentId } = cell;
    const file = this.file(sourcePath, targetLocale);
    if (!file || !this.drafts?.isDirty(segmentId, targetLocale)) return;
    this.showUnseen(segmentId, targetLocale);
    const target = this.cachedTarget(file, segmentId);
    if (group) this.refusedGroups.set(cellKey(segmentId, targetLocale), group);
    this.edits.conflicts.show({
      theirs: target?.text ?? "",
      isApproved: target?.isApproved ?? false,
      ...conflict,
      kind: "conflict",
      sourcePath,
      targetLocale,
      segmentId,
    });
  }

  /**
   * Keeps the person's text over someone else's, which they have seen. After a refused save this
   * saves it again; text that was never saved only stays, to be saved over the newer version.
   * Resolves false when the text could not be saved and is still unsaved, and rejects when the
   * checks every save goes through stop it.
   */
  async keepMine(notice: ContentEditorCellNotice): Promise<boolean> {
    const { segmentId, sourcePath, targetLocale } = notice;
    const file = this.file(sourcePath, targetLocale);
    if (!file) return false;
    if (notice.kind !== "conflict") {
      this.held.get(targetLocale)?.delete(segmentId);
      this.showServerTarget(file, segmentId);
      this.edits.conflicts.clear(segmentId, targetLocale);
      return true;
    }
    return await this.saveAgain(notice, notice.approve, notice.seenTexts);
  }

  /**
   * The person's text fits the changed source. When a save was refused for that change this saves
   * it again; otherwise the text only stays, to be saved for the new source.
   */
  async keepOverSource(change: ContentEditorSourceChange): Promise<boolean> {
    const { segmentId, sourcePath, targetLocale } = change;
    const file = this.file(sourcePath, targetLocale);
    if (!file) return false;
    this.edits.conflicts.typedOver.accept(change);
    if (change.refused) return await this.saveAgain(change, change.refused.approve);
    // The change also gave the translation a new version. A new text has a notice of its own.
    if (!this.edits.conflicts.noticeOn([segmentId], targetLocale)) {
      this.held.get(targetLocale)?.delete(segmentId);
      this.showServerTarget(file, segmentId);
    }
    return true;
  }

  private async saveAgain(
    { segmentId, sourcePath, targetLocale }: ContentEditorCell,
    approve: boolean,
    seenTexts?: readonly string[],
  ): Promise<boolean> {
    const file = this.file(sourcePath, targetLocale);
    const cell = { sourcePath, targetLocale, segmentId };
    const text = this.drafts?.unsavedText?.(cell);
    if (!file || text === undefined) return false;
    const { conflicts } = this.edits;
    // Read before the checks: a change that arrives during them has not been seen.
    const theirs = this.cachedTarget(file, segmentId);
    const key = file.view?.keys.get(segmentId);
    const baseSourceText =
      conflicts.typedOver.sourceText(segmentId, targetLocale) ?? key?.sourceText;
    const group = this.refusedGroups.get(cellKey(segmentId, targetLocale));
    const qa = await this.checkSave?.({
      segment: this.rowsById.get(segmentId) ?? {
        externalStringId: segmentId,
        sourceText: key?.sourceText ?? "",
        maxLength: key?.maxLength,
      },
      sourcePath,
      targetLocale,
      text,
      reportedChecks: this.drafts?.reportedChecks?.(cell),
    });
    const saved = await this.save({
      sourcePath,
      targetLocale,
      externalStringId: segmentId,
      text,
      approve,
      baseVersion: theirs?.version ?? 0,
      baseText: theirs?.text,
      baseSourceText,
      group: group && { ...group, baseTexts: seenTexts ?? group.baseTexts },
      qa,
    });
    if (!saved) return false;
    // Typing went on while the browser stored the save.
    if (this.drafts?.unsavedText?.(cell) === text) {
      this.drafts.discard?.({ ...cell, savedText: text });
    }
    this.refusedGroups.delete(cellKey(segmentId, targetLocale));
    conflicts.clear(segmentId, targetLocale);
    return true;
  }

  /** Drops the person's text for the translation someone else saved. */
  takeTheirs(notice: ContentEditorCellNotice) {
    const { segmentId, sourcePath, targetLocale } = notice;
    const file = this.file(sourcePath, targetLocale);
    if (!file) return;
    if (notice.kind === "changed") {
      this.held.get(targetLocale)?.delete(segmentId);
      this.showServerTarget(file, segmentId);
    }
    const savedText = this.cachedTarget(file, segmentId)?.text ?? "";
    this.drafts?.discard?.({ sourcePath, targetLocale, segmentId, savedText });
    if ("mutationId" in notice && notice.mutationId) this.edits.dismiss([notice.mutationId]);
    this.refusedGroups.delete(cellKey(segmentId, targetLocale));
    this.edits.conflicts.clear(segmentId, targetLocale);
    // The strings of the row now say different things, which only go-svc knows.
    if (notice.kind === "conflict" && notice.copies) void this.queueSync.refreshRows([segmentId]);
  }

  /** Leaves text the person has typed since. */
  private dropRefusedText(edit: Pending) {
    const file = this.files.get(liveFileKey(edit.scope.fileId, edit.scope.locale));
    const { intent } = edit.mutation;
    if (!file || intent.case !== "saveTranslation") return;
    const { sourcePath, targetLocale } = file;
    const cell = { sourcePath, targetLocale, segmentId: intent.value.keyId };
    if (this.drafts?.unsavedText?.(cell) !== intent.value.text) return;
    const savedText = this.cachedTarget(file, cell.segmentId)?.text ?? "";
    this.drafts.discard?.({ ...cell, savedText });
    this.edits.conflicts.clear(cell.segmentId, targetLocale);
  }

  private cachedTarget(file: LiveFile, segmentId: string) {
    const [entry] = this.queriesFor(SEGMENT_TARGET_QUERY_KEY_PREFIX, file, new Set([segmentId]));
    return entry?.query.state.data as Target | null | undefined;
  }

  /** Puts the feed's translation in the cache, whatever text the person has typed over it. */
  private showServerTarget(file: LiveFile, segmentId: string) {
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
    for (const { query } of this.queriesFor(
      SEGMENT_TARGET_QUERY_KEY_PREFIX,
      file,
      new Set([segmentId]),
    )) {
      if (query.state.data === undefined) continue;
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
  private keepBaseUnderDraft(file: LiveFile, segmentId: string, query: Query) {
    const { view, sourcePath, targetLocale } = file;
    const base = this.beforeRead.get(query);
    const read = query.state.data as Target | null | undefined;
    if (base === undefined || read === undefined || isSameTarget(base, read)) return;
    if (!view?.keys.has(segmentId) || view.status === "denied" || pendingSave(view, segmentId))
      return;
    if (!this.drafts?.isDirty(segmentId, targetLocale)) return;
    const { conflicts } = this.edits;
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
  private showUnseen(segmentId: string, targetLocale: string) {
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
    const { conflicts } = this.edits;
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

  /** The person saved or dropped their text, which leaves nothing to choose. */
  private clearSettledNotices() {
    const { conflicts } = this.edits;
    for (const { kind, segmentId, targetLocale } of conflicts.all) {
      if (kind !== "deleted" && !this.drafts?.isDirty(segmentId, targetLocale)) {
        conflicts.clear(segmentId, targetLocale);
      }
    }
  }

  /** Says which strings on screen, or with unsaved text, were deleted. */
  private noteDeletedStrings(file: LiveFile, previous: ScopeView, view: ScopeView) {
    const { sourcePath, targetLocale } = file;
    for (const segmentId of previous.keys.keys()) {
      if (view.keys.has(segmentId)) continue;
      const isShown = this.isOpenLocale(file) && this.rowsById.has(segmentId);
      if (isShown || this.drafts?.isDirty(segmentId, targetLocale)) {
        this.edits.conflicts.show({ kind: "deleted", sourcePath, targetLocale, segmentId });
      }
    }
    for (const { kind, segmentId, targetLocale: locale } of this.edits.conflicts.all) {
      if (kind === "deleted" && locale === targetLocale && view.keys.has(segmentId)) {
        this.edits.conflicts.clear(segmentId, locale);
      }
    }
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

  /** A row came on screen: rows read their translation while they show. */
  private noteOnScreen(queryKey: QueryKey) {
    if (this.followTimer || !this.input) return;
    const cell = parseProjectFileCatSegmentTargetQueryKey(queryKey);
    if (!cell || !this.matches(cell) || this.file(cell.sourcePath, this.input.targetLocale)) return;
    this.followTimer = setTimeout(() => {
      this.followTimer = undefined;
      this.followFiles();
    }, LIVE_FOLLOW_DELAY_MS);
  }

  /** The files to follow, by id: up to the limit, those with rows on screen first. */
  private filesToFollow(input: ContentEditorLiveSyncInput) {
    const listed = new Map<string, string>();
    for (const row of input.rows) {
      if (row.sourceFileId && !listed.has(row.sourceFileId)) {
        listed.set(row.sourceFileId, row.sourcePath?.trim() || input.fileIdentity.sourcePath);
      }
    }
    const open = [...this.files.values()].filter((file) => this.isOpenLocale(file));
    // Files the list no longer shows stay followed while there is room.
    const known = new Map([
      ...open.map(({ fileId, sourcePath }) => [fileId, sourcePath] as const),
      ...listed,
    ]);
    if (known.size <= MAX_LIVE_FILES) return known;
    const onScreen = new Set(
      this.queryClient
        .getQueryCache()
        .findAll({
          queryKey: [SEGMENT_TARGET_QUERY_KEY_PREFIX, input.organizationSlug, input.projectId],
        })
        .flatMap((query) => {
          const cell =
            query.getObserversCount() > 0
              ? parseProjectFileCatSegmentTargetQueryKey(query.queryKey)
              : undefined;
          return cell ? [cell.sourcePath] : [];
        }),
    );
    const files = new Map<string, string>();
    const take = (fileIds: Iterable<string>) => {
      for (const fileId of fileIds) {
        if (files.size === MAX_LIVE_FILES) return;
        files.set(fileId, known.get(fileId)!);
      }
    };
    take(this.filesInUse());
    take([...known].flatMap(([fileId, path]) => (onScreen.has(path) ? [fileId] : [])));
    // Then the ones followed last, so that scrolling back finds them current.
    take(open.map(({ fileId }) => fileId).toReversed());
    take(listed.keys());
    return files;
  }

  /** Files that must stay followed: the person has work in them that is not settled. */
  private filesInUse() {
    const used = new Set<string>();
    for (const file of this.files.values()) {
      const { view, targetLocale, fileId } = file;
      if (!view) continue;
      const isDirty = [...view.keys.keys()].some((id) => this.drafts?.isDirty(id, targetLocale));
      const isFocused =
        this.focus?.targetLocale === targetLocale &&
        this.focus.segmentIds.some((id) => isInFile(file, id));
      if (isDirty || isFocused || view.pending.length > 0) used.add(fileId);
    }
    return used;
  }

  /** Follows the open list's files in the languages on screen, the open language first. */
  private followFiles() {
    const { input } = this;
    if (!input) return;
    const files = this.filesToFollow(input);
    const others = this.otherLocales.filter((locale) => locale !== input.targetLocale);
    const wanted = new Map(
      [input.targetLocale, ...others]
        .flatMap((targetLocale) =>
          [...files].map(([fileId, sourcePath]) => ({ fileId, sourcePath, targetLocale })),
        )
        .slice(0, MAX_LIVE_SCOPES)
        .map((file) => [liveFileKey(file.fileId, file.targetLocale), file]),
    );
    for (const [key, file] of this.files) {
      if (wanted.has(key)) continue;
      this.files.delete(key);
      this.presence.setPeers(key, file.targetLocale, []);
      file.stop();
    }
    for (const [key, { fileId, sourcePath, targetLocale }] of wanted) {
      if (!this.files.has(key)) this.follow(fileId, sourcePath, targetLocale);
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
    this.refusals = [];
    this.edits.conflicts.reset();
    for (const timer of this.highlightTimers.values()) clearTimeout(timer);
    this.highlightTimers.clear();
    this.unseen.clear();
    clearTimeout(this.openTimer);
    this.openTimer = undefined;
    clearTimeout(this.listTimer);
    this.listTimer = undefined;
    this.listMembersChanged = false;
    clearTimeout(this.followTimer);
    this.followTimer = undefined;
    this.forgetNewStrings();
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
      this.syncTargets(file, translations, { highlight: view.status === "live" });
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
    if (view.status !== "live") {
      const saves = [...(previous?.pending ?? []), ...view.pending].flatMap(({ mutation }) =>
        mutation.intent.case === "saveTranslation" ? [mutation.intent.value.keyId] : [],
      );
      this.syncTargets(file, new Set(saves));
      this.syncPendingComments(file);
    }
    if (view.status === "live" && previous) this.noteDeletedStrings(file, previous, view);
    this.settleRefusals(file);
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
    for (const { query, segmentId } of this.queriesFor(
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
        const { conflicts } = this.edits;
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

  private releaseHeld() {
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

  /**
   * Adds comments the server does not have yet to those on screen. While the feed is not live, what
   * REST read can be newer than the replica, so the rest stay as they are.
   */
  private syncPendingComments(file: LiveFile) {
    const { view } = file;
    if (!view || !this.input || !this.isOpenLocale(file)) return;
    const byKey = new Map<string, Comment[]>();
    for (const { mutation } of view.pending) {
      const { intent } = mutation;
      if (intent.case !== "addComment" && intent.case !== "resolveComment") continue;
      const comment = view.comments.get(intent.value.commentId);
      if (comment) byKey.set(comment.keyId, [...(byKey.get(comment.keyId) ?? []), comment]);
    }
    for (const { query, segmentId } of this.queriesFor(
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
    if (membersChanged && (input.rowsCanMove || input.grouped)) {
      for (const keyId of view.keys.keys()) {
        if (!previous.keys.has(keyId)) this.addedIds.add(keyId);
      }
      for (const keyId of previous.keys.keys()) {
        if (!view.keys.has(keyId)) this.addedIds.delete(keyId);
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

/** A string of the file, or the file itself, which is the one row of a file without strings. */
const isInFile = (file: LiveFile, segmentId: string) =>
  file.view !== undefined && (segmentId === file.fileId || file.view.keys.has(segmentId));
const fileKey = (file: LiveFile) => liveFileKey(file.fileId, file.targetLocale);

const withText = (texts: readonly string[], text: string) =>
  text.trim() === "" ? [...texts] : [...new Set([...texts, text])];

/** A save to several strings as Harmonia sends it, with the texts the person saw in them. */
const saveGroup = ({ baseTexts, ...scope }: NonNullable<ContentEditorLiveSave["group"]>) => ({
  ...scope,
  base: { texts: [...baseTexts] },
});

const savedGroup = (group: SaveGroup): NonNullable<ContentEditorLiveSave["group"]> => ({
  sourcePath: group.sourcePath,
  sourcePaths: group.sourcePaths,
  occurrenceIds: group.occurrenceIds,
  baseTexts: group.base?.texts ?? [],
});

const withVersion = (target: Target, version: number): Target => ({
  ...target,
  version,
  revision: String(version),
});

/** The person's last unconfirmed save of a string. */
function pendingSave(view: ScopeView | undefined, segmentId: string) {
  return view?.pending.findLast(
    ({ mutation: { intent } }) =>
      intent.case === "saveTranslation" && intent.value.keyId === segmentId,
  );
}

/** The string an edit is about. */
function editedKey(view: ScopeView | undefined, { mutation: { intent } }: Pending) {
  if (intent.case === "resolveComment") return view?.comments.get(intent.value.commentId)?.keyId;
  return intent.value && "keyId" in intent.value ? intent.value.keyId : undefined;
}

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

const cellKey = (segmentId: string, targetLocale: string) => `${segmentId}\0${targetLocale}`;

function isSameTarget(left: Target | null | undefined, right: Target | null | undefined) {
  return (
    left === right ||
    ((left?.version ?? 0) === (right?.version ?? 0) &&
      (left?.externalTranslationId ?? null) === (right?.externalTranslationId ?? null))
  );
}

/** Whether the server says something else about the very version that is cached. */
function isCorrected(cached: Target, record: Translation) {
  const server = targetFromRecord(record);
  return (
    cached.version === server.version &&
    cached.externalTranslationId === server.externalTranslationId &&
    cached.text === server.text &&
    (cached.status !== server.status ||
      cached.origin !== server.origin ||
      cached.isApproved !== server.isApproved ||
      Boolean(cached.sourceOutdated) !== Boolean(server.sourceOutdated))
  );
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
