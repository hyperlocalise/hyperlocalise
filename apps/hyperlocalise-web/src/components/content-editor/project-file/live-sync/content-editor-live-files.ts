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
import { editedKey } from "@/lib/harmonia/replica";
import type {
  ContentEditorLiveDrafts,
  ContentEditorStringFocus,
} from "@/packages/content-editor/working-together/live-editing";
import type { Query, QueryClient, QueryKey } from "@tanstack/react-query";
import type { ScopeView } from "@/lib/harmonia/harmonia-client";
import type { HarmoniaReads, HarmoniaScopeInput } from "@/lib/harmonia/harmonia-provider";
import {
  ContentEditorPresenceStore,
  presenceFileKey as liveFileKey,
} from "@/packages/content-editor/working-together/presence-store";
import { parseProjectFileCatSegmentCommentsQueryKey } from "../content-editor-segment-comments-key";
import {
  parseProjectFileCatSegmentTargetQueryKey,
  SEGMENT_TARGET_QUERY_KEY_PREFIX,
} from "../content-editor-segment-target-key";
import {
  FileParts,
  fileStringCount,
  MAX_WHOLE_FILE_STRINGS,
  type FileView,
} from "@/lib/harmonia/file-parts";
import {
  isInFile,
  type ContentEditorLiveFile,
  type ContentEditorLiveScope,
  type ContentEditorLiveSyncInput,
} from "./content-editor-live-file";

/**
 * Files followed at once. An All Files list can span more: it follows the ones with rows on
 * screen, and the rest keep reading over REST until they are scrolled to.
 */
export const MAX_LIVE_FILES = 16;
/**
 * Scopes followed at once: a file in one language is one, and each part of a large file is one more.
 * The gateway allows 64 for one connection.
 */
export const MAX_LIVE_SCOPES = 48;
/** Parts of one large file followed at once: about 400 strings, with 50 in a page. */
export const MAX_FILE_PARTS = 8;
/** The same in a language that is on screen besides the open one. */
export const MAX_OTHER_LOCALE_PARTS = 2;
/** Scrolling settles this long before the files on screen are followed. */
export const LIVE_FOLLOW_DELAY_MS = 200;

/**
 * Which files, in which languages, the open editor follows through Harmonia, and which string the
 * person is on in them. It knows nothing of what a change means: {@link ContentEditorLiveSync} does.
 */
export class ContentEditorLiveFiles {
  /** Who else is in the files this follows. */
  readonly presence = new ContentEditorPresenceStore();
  /** Latest inputs from React. Call {@link followFiles} after a change. */
  input: ContentEditorLiveSyncInput | null = null;
  /** The fields the person is in, the latest last. An open image stays while they type elsewhere. */
  private readonly fields = new Map<object, ContentEditorStringFocus>();
  private isFocusSent = false;
  /** By {@link liveFileKey}. */
  private readonly files = new Map<string, ContentEditorLiveFile>();
  /** Languages on screen besides the open one. */
  private otherLocales: readonly string[] = [];
  private followTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly queryClient: QueryClient,
    private readonly reads: HarmoniaReads,
    private readonly deps: {
      drafts: () => ContentEditorLiveDrafts | null;
      receive: (file: ContentEditorLiveFile, view: FileView) => void;
    },
  ) {}

  get size() {
    return this.files.size;
  }

  values() {
    return this.files.values();
  }

  get(fileId: string, targetLocale: string) {
    return this.files.get(liveFileKey(fileId, targetLocale));
  }

  /** Stops following everything. */
  clear() {
    for (const file of this.files.values()) file.stop();
    this.files.clear();
    this.presence.clear();
    this.sendFocus();
    clearTimeout(this.followTimer);
    this.followTimer = undefined;
  }

  dispose() {
    this.fields.clear();
    this.clear();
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

  get focus(): ContentEditorStringFocus | undefined {
    return [...this.fields.values()].at(-1);
  }

  sendFocus() {
    const { focus, input } = this;
    if (focus && input) {
      for (const file of this.files.values()) {
        if (file.targetLocale !== focus.targetLocale) continue;
        const keyId = focus.segmentIds.find((segmentId) => isInFile(file, segmentId));
        if (keyId === undefined) continue;
        this.isFocusSent = true;
        this.reads.setFocus({
          scope: this.scopeOf(file),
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

  /** The scope that a file's edits and focus go with. */
  scopeOf({ fileId, targetLocale, parts }: ContentEditorLiveFile): HarmoniaScopeInput {
    const { projectId, branch } = this.input!;
    const scope = { projectId, branch, fileId, locale: targetLocale };
    return parts ? { ...scope, part: "activity" } : scope;
  }

  matches(scope: ContentEditorLiveScope) {
    return (
      this.input?.organizationSlug === scope.organizationSlug &&
      this.input.projectId === scope.projectId
    );
  }

  find(sourcePath: string, targetLocale: string) {
    for (const file of this.files.values()) {
      if (file.sourcePath === sourcePath && file.targetLocale === targetLocale) return file;
    }
    return undefined;
  }

  findLive(sourcePath: string, targetLocale: string) {
    const file = this.find(sourcePath, targetLocale);
    return file?.view?.status === "live" ? file : undefined;
  }

  cell(queryKey: QueryKey) {
    const target = parseProjectFileCatSegmentTargetQueryKey(queryKey);
    const cell = target ?? parseProjectFileCatSegmentCommentsQueryKey(queryKey);
    if (!cell || !this.matches(cell)) return undefined;
    return { ...cell, kind: target ? ("target" as const) : ("comments" as const) };
  }

  isOpenLocale(file: ContentEditorLiveFile) {
    return file.targetLocale === this.input?.targetLocale;
  }

  queriesFor(
    root: string,
    file: ContentEditorLiveFile,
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

  /** A row came on screen: rows read their translation while they show. */
  noteOnScreen(queryKey: QueryKey) {
    if (this.followTimer || !this.input) return;
    const cell = parseProjectFileCatSegmentTargetQueryKey(queryKey);
    if (!cell || !this.matches(cell)) return;
    const file = this.find(cell.sourcePath, this.input.targetLocale);
    const shown = this.find(cell.sourcePath, cell.targetLocale);
    if (file && (!shown?.parts || shown.parts.follows(cell.externalStringId))) return;
    this.followTimer = setTimeout(() => {
      this.followTimer = undefined;
      this.followFiles();
    }, LIVE_FOLLOW_DELAY_MS);
  }

  /** The languages on screen besides the open one, as the All languages view scrolls. */
  showLocales(targetLocales: readonly string[]) {
    this.otherLocales = targetLocales;
    this.followFiles();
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
    const drafts = this.deps.drafts();
    for (const file of this.files.values()) {
      const { view, targetLocale, fileId } = file;
      if (!view) continue;
      const isDirty = [...view.keys.keys()].some((id) => drafts?.isDirty(id, targetLocale));
      const isFocused =
        this.focus?.targetLocale === targetLocale &&
        this.focus.segmentIds.some((id) => isInFile(file, id));
      if (isDirty || isFocused || view.pending.length > 0) used.add(fileId);
    }
    return used;
  }

  /** Follows the open list's files in the languages on screen, the open language first. */
  followFiles() {
    const { input } = this;
    if (!input) return;
    const files = this.filesToFollow(input);
    const others = this.otherLocales.filter((locale) => locale !== input.targetLocale);
    const wanted = new Map<string, { fileId: string; sourcePath: string; targetLocale: string }>();
    let room = MAX_LIVE_SCOPES;
    for (const targetLocale of [input.targetLocale, ...others]) {
      for (const [fileId, sourcePath] of files) {
        const key = liveFileKey(fileId, targetLocale);
        room -= this.files.get(key)?.parts ? 1 + this.partLimit(targetLocale) : 1;
        if (room < 0) break;
        wanted.set(key, { fileId, sourcePath, targetLocale });
      }
    }
    for (const [key, file] of this.files) {
      if (wanted.has(key)) continue;
      this.files.delete(key);
      this.presence.setPeers(key, file.targetLocale, []);
      file.stop();
    }
    for (const [key, { fileId, sourcePath, targetLocale }] of wanted) {
      const file = this.files.get(key);
      if (!file) this.follow(fileId, sourcePath, targetLocale);
      else if (file.parts) this.followParts(file, file.parts);
    }
  }

  private partLimit(targetLocale: string) {
    return targetLocale === this.input?.targetLocale ? MAX_FILE_PARTS : MAX_OTHER_LOCALE_PARTS;
  }

  /** The person's own work first, then what is on screen, then what the list loaded last. */
  private followParts(file: ContentEditorLiveFile, parts: FileParts) {
    const { fileId, targetLocale, view } = file;
    const listed = this.input!.rows.flatMap((row) =>
      row.sourceFileId === fileId ? [row.externalStringId] : [],
    );
    parts.load(listed);
    const drafts = this.deps.drafts();
    const edited = (view?.pending ?? []).flatMap((edit) => editedKey(view, edit) ?? []);
    const focused = this.focus?.targetLocale === targetLocale ? this.focus.segmentIds : [];
    const onScreen = this.queriesFor(SEGMENT_TARGET_QUERY_KEY_PREFIX, file, "all").flatMap(
      ({ query, segmentId }) => (query.getObserversCount() > 0 ? [segmentId] : []),
    );
    const needed = [
      ...focused,
      ...listed.filter((id) => drafts?.isDirty(id, targetLocale)),
      ...edited,
      ...onScreen,
      // Before any row is on screen, the start of the list is about to be.
      ...(onScreen.length === 0 ? listed.slice(0, 1) : []),
    ];
    parts.follow(needed, this.partLimit(targetLocale));
  }

  /** Follows a file whole, unless it can be too large for that: then its activity says so first. */
  private follow(fileId: string, sourcePath: string, targetLocale: string) {
    const file: ContentEditorLiveFile = { fileId, sourcePath, targetLocale, stop: () => {} };
    const key = liveFileKey(fileId, targetLocale);
    this.files.set(key, file);
    const isFollowed = () => this.files.get(key) === file;
    const receive = (view: FileView) => {
      if (isFollowed()) this.deps.receive(file, view);
    };
    const scope = this.scopeOf(file);
    const subscribe = (part: HarmoniaScopeInput["part"], listener: (view: ScopeView) => void) =>
      this.reads.subscribe({ ...scope, part }, listener, (peers) => {
        if (isFollowed()) this.presence.setPeers(key, targetLocale, peers);
      });
    // No file of the list has more strings than the list.
    if ((this.input?.stringCount ?? Infinity) <= MAX_WHOLE_FILE_STRINGS) {
      file.stop = subscribe(undefined, receive);
      return;
    }
    const stopActivity = subscribe("activity", (activity) => {
      if (!isFollowed()) return;
      if (file.parts) return file.parts.receiveActivity(activity);
      const count = fileStringCount(activity);
      const isOffline = typeof navigator !== "undefined" && !navigator.onLine;
      if (count === undefined && !(activity.status === "unavailable" && isOffline)) {
        if (activity.status !== "connecting") receive(activity);
        return;
      }
      // Offline, only a file followed whole before has rows in the browser.
      if (count === undefined || count <= MAX_WHOLE_FILE_STRINGS) {
        stopActivity();
        file.stop = subscribe(undefined, receive);
        return;
      }
      const parts = new FileParts(
        (keyIds, listener) => this.reads.subscribe({ ...scope, part: { keyIds } }, listener),
        receive,
      );
      file.parts = parts;
      file.stop = () => {
        stopActivity();
        parts.stop();
      };
      parts.receiveActivity(activity);
      // Its parts leave less room for other files and languages.
      this.followFiles();
    });
    file.stop = stopActivity;
  }
}
