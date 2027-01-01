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
import { create, type MessageInitShape } from "@bufbuild/protobuf";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  CommentSchema,
  CommentType,
  KeySchema,
  SegmentLockSchema,
  TranslationOrigin,
  TranslationSchema,
  TranslationStatus,
} from "@/lib/harmonia/gen/harmonia/v1/entities_pb";
import { RejectedSchema, RejectReason } from "@/lib/harmonia/gen/harmonia/v1/mutation_pb";
import { ScopeKind, ScopeSchema } from "@/lib/harmonia/gen/harmonia/v1/subscribe_pb";
import type { EditsState, ScopePeer, ScopeStatus, ScopeView } from "@/lib/harmonia/harmonia-client";
import type { HarmoniaReads } from "@/lib/harmonia/harmonia-provider";
import { overlay, pendingEdit, type Outcome, type Pending } from "@/lib/harmonia/replica";

import { projectFileCatSegmentCommentsQueryKey } from "../content-editor-segment-comments-key";
import { projectFileCatSegmentTargetQueryKey } from "../content-editor-segment-target-key";
import { ContentEditorQueueSync } from "../queue-sync/content-editor-queue-sync";
import type { ContentEditorQueueRow } from "../queue-sync/content-editor-row-mutation";
import {
  invalidateContentEditorTargets,
  registerContentEditorLiveSync,
} from "./content-editor-live-registry";
import {
  ContentEditorLiveSync,
  LIVE_LIST_REFRESH_DELAY_MS,
  LIVE_OPEN_TIMEOUT_MS,
  ContentEditorUnansweredSaveError,
} from "./content-editor-live-sync";
import type { ContentEditorLiveSyncInput } from "./content-editor-live-file";
import {
  LIVE_FOLLOW_DELAY_MS,
  MAX_FILE_PARTS,
  MAX_LIVE_FILES,
  MAX_LIVE_SCOPES,
} from "./content-editor-live-files";
import { CHANGE_HIGHLIGHT_MS } from "./content-editor-live-translations";

const scope = { organizationSlug: "acme", projectId: "proj_1" };
const file = { sourcePath: "en.json", externalResourceId: null, resourceType: undefined };
const queueKey = ["project-file-content-editor-queue", "acme", "proj_1", "en.json"];

const row = (id: string, extra: Partial<ContentEditorQueueRow> = {}): ContentEditorQueueRow => ({
  externalStringId: id,
  key: id,
  sourceText: "Hello",
  context: null,
  type: null,
  sourceFileId: "file-1",
  ...extra,
});
const key = (id: string, extra: MessageInitShape<typeof KeySchema> = {}) =>
  create(KeySchema, { id, sourceText: "Hello", version: BigInt(1), ...extra });
const translation = (keyId: string, text: string, version: number, id = `t-${keyId}`) =>
  create(TranslationSchema, {
    id,
    keyId,
    text,
    version: BigInt(version),
    status: TranslationStatus.NEEDS_REVIEW,
  });

// The replica keeps a record's object until a newer version arrives.
const defaultKeys = [key("a"), key("b")];

function view(input: {
  status?: ScopeStatus;
  keys?: ReturnType<typeof key>[];
  rows?: ReturnType<typeof translation>[];
  comments?: MessageInitShape<typeof CommentSchema>[];
  locked?: string[];
}): ScopeView {
  return {
    status: input.status ?? "live",
    keys: new Map((input.keys ?? defaultKeys).map((item) => [item.id, item])),
    rows: new Map((input.rows ?? []).map((item) => [item.keyId, item])),
    comments: new Map(
      (input.comments ?? []).map((item) => [item.id!, create(CommentSchema, item)]),
    ),
    locks: new Map(
      (input.locked ?? []).map((keyId) => [keyId, create(SegmentLockSchema, { keyId })]),
    ),
    concepts: new Map(),
    languageResources: new Map(),
    lists: new Map(),
    jobs: new Map(),
    scans: new Map(),
    imports: new Map(),
    queries: new Map(),
    oldQueryDeletes: 0,
    queryReplies: new Map(),
    pending: [],
  };
}

const targetKey = (externalStringId: string, targetLocale = "fr", sourcePath = "en.json") =>
  projectFileCatSegmentTargetQueryKey({
    ...scope,
    ...file,
    sourcePath,
    targetLocale,
    externalStringId,
  });
const commentsKey = (externalStringId: string, targetLocale = "fr") =>
  projectFileCatSegmentCommentsQueryKey({
    ...scope,
    ...file,
    targetLocale,
    externalStringId,
  });
const cached = (text: string, version: number, extra = {}) => ({
  text,
  version,
  externalTranslationId: "t-a",
  isApproved: false,
  ...extra,
});

describe("ContentEditorLiveSync", () => {
  let queryClient: QueryClient;
  let queueSync: ContentEditorQueueSync;
  let sync: ContentEditorLiveSync;
  let listeners: Map<string, (view: ScopeView) => void>;
  let peerListeners: Map<string, (peers: readonly ScopePeer[]) => void>;
  const fetchPage = vi.fn();
  const setFocus = vi.fn();
  const stop = vi.fn();
  const dismiss = vi.fn(() => Promise.resolve());
  let settle: (edit: Pending, outcome: Outcome) => void;
  let showEdits: (state: EditsState) => void;
  let sent: Pending[];
  /** What the server has, and the unconfirmed edits the replica shows over it. */
  let server: Parameters<typeof view>[0];
  const edit: HarmoniaReads["edit"] = async ({ part, ...input }, intent, context) => {
    const editScope = create(ScopeSchema, {
      organizationId: "org",
      ...input,
      ...(part === "activity" ? { kind: ScopeKind.FILE_ACTIVITY } : {}),
    });
    const next = pendingEdit(editScope, intent, context);
    sent.push(next);
    publish();
    return next.mutation.mutationId;
  };
  function publish() {
    const next = view(server);
    for (const pending of sent)
      overlay(next as unknown as Parameters<typeof overlay>[0], pending, {
        userId: "me",
        organizationId: "org",
      });
    receive({ ...next, pending: [...sent] });
  }
  /** Answers the first edit, as the client does: the outcome, then the scope without the edit. */
  function answer(outcome: Outcome, next: Partial<typeof server> = {}) {
    const [head] = sent.splice(0, 1);
    settle(head, outcome);
    server = { ...server, ...next };
    publish();
  }
  const refusal = (reason: RejectReason) => ({
    rejection: create(RejectedSchema, { reason }),
  });
  const save = (text: string, extra = {}) => ({
    sourcePath: "en.json",
    targetLocale: "fr",
    externalStringId: "a",
    text,
    approve: false,
    baseVersion: 1,
    baseText: "Bonjour",
    ...extra,
  });
  const text = (id: string) => queryClient.getQueryData<{ text: string } | null>(targetKey(id));
  const isStale = (queryKey: readonly unknown[]) =>
    queryClient.getQueryState(queryKey)?.isInvalidated;
  const receive = (next: ScopeView, fileId = "file-1") => listeners.get(fileId)!(next);
  const listRow = (id: string) =>
    queryClient
      .getQueryData<{ pages: { segments: ContentEditorQueueRow[] }[] }>(queueKey)!
      .pages[0].segments.find((item) => item.externalStringId === id);

  function configure(extra: Partial<ContentEditorLiveSyncInput> = {}) {
    const input: ContentEditorLiveSyncInput = {
      ...scope,
      branch: "main",
      targetLocale: "fr",
      fileIdentity: file,
      rows: [row("a"), row("b")],
      queryKey: queueKey,
      rowsCanMove: false,
      grouped: false,
      stringCount: 2,
      viewer: {
        userId: "me",
        userName: "Me",
        taskScoped: false,
        canEdit: true,
        canApprove: false,
        canManage: false,
      },
      ...extra,
    };
    queryClient.setQueryData(queueKey, {
      pages: [{ segments: input.rows }],
      pageParams: [{ offset: 0 }],
    });
    queueSync.configure({
      scope,
      queryKey: queueKey,
      fetchPage,
      rowsCanMove: input.rowsCanMove,
      grouped: input.grouped,
    });
    sync.configure(input);
  }

  beforeEach(() => {
    vi.useFakeTimers();
    queryClient = new QueryClient();
    queueSync = new ContentEditorQueueSync(queryClient);
    listeners = new Map();
    peerListeners = new Map();
    sent = [];
    server = {};
    fetchPage.mockResolvedValue({ segments: [row("a"), row("b")] });
    sync = new ContentEditorLiveSync(
      queryClient,
      {
        owner: { userId: "me", organizationId: "org" },
        userName: "Me",
        setFocus,
        openItem: () => ({ setEditing: () => {}, close: () => {} }),
        subscribeToStatus: () => () => {},
        subscribeToQueries: () => () => {},
        subscribeToLanguage: () => () => {},
        subscribeToList: () => () => {},
        wake: () => {},
        canEditQueries: () => false,
        editQueries: async () => "",
        edit,
        dismiss,
        watchEdits: (listener) => {
          showEdits = listener;
          return () => {};
        },
        onSettled: (listener) => {
          settle = listener;
          return () => {};
        },
        subscribe: (input, listener, onPeers) => {
          const base = input.locale === "fr" ? input.fileId : `${input.fileId}:${input.locale}`;
          const { part } = input;
          const id = part ? `${base}/${part === "activity" ? part : part.keyIds.join()}` : base;
          listeners.set(id, listener);
          if (onPeers) peerListeners.set(id, onPeers);
          return () => stop(id);
        },
      },
      queueSync,
    );
    sync.start();
    registerContentEditorLiveSync(queryClient, sync);
  });
  afterEach(() => {
    sync.dispose();
    queueSync.dispose();
    queryClient.clear();
    vi.clearAllMocks();
    vi.useRealTimers();
  });

  describe("a file too large to follow whole", () => {
    const activity = (
      marks: { size?: string; strings?: string; content?: string } = {},
      added = {},
    ) =>
      ({
        ...view({ keys: [], ...added }),
        lists: new Map(
          Object.entries({ size: "200000", strings: "1", content: "1", ...marks }).map(
            ([id, mark]) => [id, { id, mark }],
          ),
        ),
      }) as unknown as ScopeView;
    const part = (...ids: string[]) => `file-1/${ids.join()}`;
    const page = (start: number) => [row(`s${start}`), row(`s${start + 1}`)];
    function openLargeFile(extra: Partial<ContentEditorLiveSyncInput> = {}) {
      configure({ stringCount: 200_000, ...extra });
      receive(activity(), "file-1/activity");
    }

    it("follows only the strings of the list", () => {
      openLargeFile();
      expect([...listeners.keys()]).toEqual(["file-1/activity", part("a", "b")]);
      queryClient.setQueryData(targetKey("a"), cached("Bonjour", 1));
      receive(view({ rows: [translation("a", "Salut", 2)] }), part("a", "b"));
      expect(text("a")).toMatchObject({ text: "Salut", version: 2 });
      expect(sync.isLive("en.json", "fr", "a")).toBe(true);
      expect(sync.isLive("en.json", "fr", "other")).toBe(false);
      expect(sync.isLive("en.json", "fr")).toBe(false);
    });

    it("follows a small file whole once its size is known", () => {
      configure({ stringCount: undefined });
      receive(activity({ size: "50000" }), "file-1/activity");
      expect(stop).toHaveBeenCalledExactlyOnceWith("file-1/activity");
      expect(listeners.has("file-1")).toBe(true);
    });

    it("does not say that strings were deleted when the person scrolls away from them", () => {
      openLargeFile({ rows: page(0) });
      receive(view({ keys: [key("s0"), key("s1")] }), part("s0", "s1"));
      const rows = [...page(0)];
      const observers: (() => void)[] = [];
      for (let start = 2; start <= 2 * MAX_FILE_PARTS; start += 2) {
        rows.push(...page(start));
        const observer = new QueryObserver(queryClient, {
          queryKey: targetKey(`s${start}`),
          queryFn: () => null,
        });
        observers.push(observer.subscribe(() => {}));
        configure({ stringCount: 200_000, rows: [...rows] });
      }
      expect(stop).toHaveBeenCalledExactlyOnceWith(part("s0", "s1"));
      expect(sync.edits.conflicts.all).toHaveLength(0);
      expect(sync.isLive("en.json", "fr", "s0")).toBe(false);
      for (const unsubscribe of observers) unsubscribe();
    });

    it("says when a string on screen was deleted", () => {
      openLargeFile();
      receive(view({}), part("a", "b"));
      receive(view({ keys: [key("b")] }), part("a", "b"));
      expect(sync.edits.conflicts.all).toMatchObject([{ kind: "deleted", segmentId: "a" }]);
    });

    it("says that a string with unsaved text was deleted while its part was read again", () => {
      openLargeFile({ rows: [row("b")] });
      const names = part("b");
      receive(view({ keys: [key("b")] }), names);
      sync.attachDrafts({ isDirty: (id) => id === "b", subscribe: () => () => {} });
      receive(view({ keys: [key("b")], status: "connecting" }), names);
      expect(sync.edits.conflicts.all).toHaveLength(0);
      receive(view({ keys: [] }), names);
      expect(sync.edits.conflicts.all).toMatchObject([{ kind: "deleted", segmentId: "b" }]);
    });

    it("says that a string was deleted when its part is back before the file's activity", () => {
      openLargeFile();
      receive(view({}), part("a", "b"));
      receive(activity({}, { status: "connecting" }), "file-1/activity");
      receive(view({ keys: [key("b")] }), part("a", "b"));
      expect(sync.edits.conflicts.all).toHaveLength(0);
      receive(activity(), "file-1/activity");
      expect(sync.edits.conflicts.all).toMatchObject([{ kind: "deleted", segmentId: "a" }]);
    });

    it("starts a filtered list's next page earlier after a change outside the parts", async () => {
      openLargeFile({ rowsCanMove: true });
      receive(view({}), part("a", "b"));
      fetchPage.mockResolvedValue({ segments: [row("b")] });
      receive(activity({ content: "2" }), "file-1/activity");
      await vi.advanceTimersByTimeAsync(LIVE_LIST_REFRESH_DELAY_MS);
      expect(queueSync.prepareFetch(queueKey, { offset: 2 }).param.offset).toBe(1);
      expect(listRow("a")).toBeDefined();
    });

    it("reads the list again when strings were added elsewhere in the file", async () => {
      openLargeFile();
      receive(view({}), part("a", "b"));
      await vi.advanceTimersByTimeAsync(LIVE_LIST_REFRESH_DELAY_MS);
      expect(isStale(queueKey)).toBe(false);
      receive(activity({ strings: "2", content: "2" }, { keys: [key("new")] }), "file-1/activity");
      await vi.advanceTimersByTimeAsync(LIVE_LIST_REFRESH_DELAY_MS);
      expect(isStale(queueKey)).toBe(true);
    });

    it("sends edits and the focus with the file's activity", async () => {
      openLargeFile();
      receive(view({ rows: [translation("a", "Bonjour", 1)] }), part("a", "b"));
      sync.focusString({}, { segmentIds: ["a"], targetLocale: "fr", editing: true });
      expect(setFocus).toHaveBeenLastCalledWith(
        expect.objectContaining({
          scope: expect.objectContaining({ part: "activity" }),
          keyId: "a",
        }),
      );
      expect(
        sync.editRoute({ sourcePath: "en.json", targetLocale: "fr", externalStringId: "a" }),
      ).toBe("live");
      expect(
        sync.editRoute({ sourcePath: "en.json", targetLocale: "fr", externalStringId: "z" }),
      ).toBe("rest");
    });
  });

  it("shows a translation another writer changed, and a removed one as empty", () => {
    configure();
    queryClient.setQueryData(targetKey("a"), cached("Bonjour", 1, { qaChecks: [] }));
    const same = translation("a", "Bonjour", 1);
    receive(view({ rows: [same] }));
    expect(text("a")).toHaveProperty("qaChecks");
    receive(view({ rows: [translation("a", "Salut", 2)] }));
    expect(text("a")).toMatchObject({ text: "Salut", version: 2, status: "needs_review" });
    receive(view({ rows: [] }));
    expect(text("a")).toBeNull();
    expect(text("b")).toBeUndefined();
  });

  it("keeps the version a person typed over until their text is saved or dropped", () => {
    configure();
    const dirty = new Set(["a"]);
    let release = () => {};
    sync.attachDrafts({
      isDirty: (id) => dirty.has(id),
      subscribe: (listener) => {
        release = listener;
        return () => {};
      },
    });
    queryClient.setQueryData(targetKey("a"), cached("Bonjour", 1));
    receive(view({ rows: [translation("a", "Bonjour", 1)] }));
    receive(view({ rows: [translation("a", "Salut", 2)] }));
    sync.acceptQueueTargets([
      { sourcePath: "en.json", externalStringId: "a", targets: { fr: cached("Salut", 2) } },
    ] as never);
    expect(text("a")).toMatchObject({ version: 1 });
    dirty.clear();
    release();
    expect(text("a")).toMatchObject({ text: "Salut", version: 2 });
  });

  it("follows the other languages on screen, without changing the open language's rows", async () => {
    configure();
    sync.showLocales(["fr", "de"]);
    const german = () => queryClient.getQueryData<{ text: string }>(targetKey("a", "de"));
    queryClient.setQueryData(targetKey("a", "de"), cached("Hallo", 1));
    queryClient.setQueryData(commentsKey("a", "de"), []);
    receive(view({}));
    receive(view({ rows: [translation("a", "Hallo", 1)] }), "file-1:de");
    expect(sync.isLive("en.json", "de")).toBe(true);
    receive(view({ rows: [translation("a", "Guten Tag", 2)], locked: ["a"] }), "file-1:de");
    expect(german()).toMatchObject({ text: "Guten Tag", version: 2 });
    expect(text("a")).toBeUndefined();
    expect(listRow("a")?.isLocked).toBeUndefined();
    // Who may resolve a comment is decided for each language, so these are read from go-svc.
    expect(isStale(commentsKey("a", "de"))).toBe(true);
    await vi.advanceTimersByTimeAsync(LIVE_LIST_REFRESH_DELAY_MS);
    expect(fetchPage).not.toHaveBeenCalled();
    sync.showLocales([]);
    expect(stop).toHaveBeenCalledExactlyOnceWith("file-1:de");
    expect(sync.isLive("en.json", "de")).toBe(false);
    expect(sync.isLive("en.json", "fr")).toBe(true);
  });

  it("holds a translation back only in the language that has unsaved text", () => {
    configure();
    sync.showLocales(["de"]);
    let dirty = "de";
    let release = () => {};
    sync.attachDrafts({
      isDirty: (id, locale) => id === "a" && locale === dirty,
      subscribe: (listener) => {
        release = listener;
        return () => {};
      },
    });
    for (const locale of ["fr", "de"]) {
      queryClient.setQueryData(targetKey("a", locale), cached("Old", 1));
    }
    receive(view({ rows: [translation("a", "New", 2)] }));
    receive(view({ rows: [translation("a", "New", 2)] }), "file-1:de");
    expect(text("a")).toMatchObject({ version: 2 });
    expect(queryClient.getQueryData(targetKey("a", "de"))).toMatchObject({ version: 1 });
    dirty = "";
    release();
    expect(queryClient.getQueryData(targetKey("a", "de"))).toMatchObject({ version: 2 });
  });

  it("stays within what one connection may follow", () => {
    configure({
      rows: Array.from({ length: 20 }, (_, index) =>
        row(`k${index}`, { sourceFileId: `file-${index}`, sourcePath: `${index}.json` }),
      ),
    });
    expect(listeners.size).toBe(MAX_LIVE_FILES);
    sync.showLocales(["de", "es", "it", "pt"]);
    expect(listeners.size).toBe(MAX_LIVE_SCOPES);
  });

  describe("a list with more files than one connection may follow", () => {
    const rows = Array.from({ length: 20 }, (_, index) =>
      row(`k${index}`, { sourceFileId: `file-${index}`, sourcePath: `${index}.json` }),
    );
    const show = (index: number) =>
      new QueryObserver(queryClient, {
        queryKey: targetKey(`k${index}`, "fr", `${index}.json`),
        enabled: false,
      }).subscribe(() => {});
    const isFollowed = (index: number) => sync.isLive(`${index}.json`, "fr");
    const answerAll = () => {
      for (const [fileId, listener] of listeners) {
        listener(view({ keys: [key(`k${fileId.slice("file-".length)}`)] }));
      }
    };

    it("follows the files with rows on screen in place of the ones left longest ago", async () => {
      configure({ rows });
      answerAll();
      expect(isFollowed(19)).toBe(false);
      show(19);
      await vi.advanceTimersByTimeAsync(LIVE_FOLLOW_DELAY_MS);
      answerAll();
      expect(isFollowed(19)).toBe(true);
      expect(stop).toHaveBeenCalledTimes(1);
    });

    it("keeps following a file the person works in", async () => {
      configure({ rows });
      answerAll();
      sync.focusString({}, { segmentIds: ["k0"], targetLocale: "fr", editing: false });
      sync.attachDrafts({ isDirty: (id) => id === "k1", subscribe: () => () => {} });
      for (let index = 4; index < 20; index++) show(index);
      await vi.advanceTimersByTimeAsync(LIVE_FOLLOW_DELAY_MS);
      answerAll();
      expect([0, 1].map(isFollowed)).toEqual([true, true]);
      expect(isFollowed(2)).toBe(false);
      expect(
        Array.from({ length: 20 }, (_, index) => isFollowed(index)).filter(Boolean),
      ).toHaveLength(MAX_LIVE_FILES);
    });
  });

  describe("strings a list that keeps its rows in place has gained", () => {
    const gain = async (listed: string[]) => {
      configure({ rowsCanMove: true });
      receive(view({}));
      fetchPage.mockResolvedValue({ segments: listed.map((id) => row(id)) });
      receive(view({ keys: [...defaultKeys, key("c")] }));
      await vi.advanceTimersByTimeAsync(LIVE_LIST_REFRESH_DELAY_MS);
    };

    it("offers them, and shows them when asked", async () => {
      await gain(["a", "c", "b"]);
      expect(sync.newStrings.isWaiting).toBe(true);
      expect(listRow("c")).toBeUndefined();
      await sync.showNewStrings();
      expect(sync.newStrings.isWaiting).toBe(false);
      expect(isStale(queueKey)).toBe(true);
    });

    it("says nothing about strings its filter leaves out", async () => {
      await gain(["a", "b"]);
      expect(sync.newStrings.isWaiting).toBe(false);
    });

    it("says nothing about rows that only moved up from a later page", async () => {
      await gain(["a", "b", "d"]);
      expect(sync.newStrings.isWaiting).toBe(false);
    });

    it("stops offering them when another list opens", async () => {
      await gain(["a", "c", "b"]);
      configure({ rowsCanMove: true, queryKey: [...queueKey, "other"] });
      expect(sync.newStrings.isWaiting).toBe(false);
    });
  });

  it("does not let a slow read put an older translation back", async () => {
    configure();
    queryClient.setQueryData(targetKey("a"), cached("Bonjour", 1));
    receive(view({ rows: [translation("a", "Bonjour", 1)] }));
    let answer: (value: unknown) => void = () => {};
    const read = queryClient.fetchQuery({
      queryKey: targetKey("a"),
      queryFn: () => new Promise((resolve) => (answer = resolve)),
      staleTime: 0,
    });
    await vi.advanceTimersByTimeAsync(0);
    receive(view({ rows: [translation("a", "Salut", 2)] }));
    answer(cached("Bonjour", 1));
    await read;
    await vi.advanceTimersByTimeAsync(0);
    expect(text("a")).toMatchObject({ text: "Salut" });
    // A read ahead of the feed stays.
    await queryClient.fetchQuery({
      queryKey: targetKey("a"),
      queryFn: () => cached("Coucou", 1, { externalTranslationId: "t-new" }),
      staleTime: 0,
    });
  });

  it("follows comments, without those a query tracks or an email address it cannot know", () => {
    configure();
    const comment = {
      id: "c1",
      keyId: "a",
      locale: "fr",
      type: CommentType.COMMENT,
      text: "Check this",
      authorUserId: "me",
      version: BigInt(1),
      createdAt: { seconds: BigInt(1_700_000_000), nanos: 123_456_000 },
    };
    queryClient.setQueryData(commentsKey("a"), [
      { externalCommentId: "c1", author: "me@example.com" },
    ]);
    receive(view({ comments: [comment] }));
    receive(
      view({
        comments: [
          comment,
          {
            ...comment,
            id: "c2",
            authorUserId: "you",
            authorName: "You",
            editedAt: comment.createdAt,
          },
          { ...comment, id: "c3", type: CommentType.ISSUE, linkedToQuery: true },
        ],
      }),
    );
    expect(queryClient.getQueryData(commentsKey("a"))).toMatchObject([
      {
        externalCommentId: "c1",
        author: "me@example.com",
        canResolve: true,
        canEdit: true,
        canDelete: true,
        editedAt: null,
        createdAt: "2023-11-14T22:13:20.123456Z",
      },
      {
        externalCommentId: "c2",
        author: "You",
        canResolve: false,
        canEdit: false,
        canDelete: false,
        editedAt: "2023-11-14T22:13:20.123456Z",
      },
    ]);
  });

  it("updates rows in place when a string is locked, hidden or given other text", async () => {
    configure();
    receive(view({}));
    receive(
      view({ locked: ["a"], keys: [key("a"), key("b", { sourceText: "Hi", hidden: true })] }),
    );
    expect(listRow("a")).toMatchObject({ isLocked: true });
    expect(listRow("b")).toMatchObject({ sourceText: "Hi", isHidden: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchPage).toHaveBeenCalledTimes(1);
    receive(view({ keys: [key("a"), key("b", { sourceText: "Hi", hidden: true })] }));
    expect(listRow("a")?.isLocked).toBeUndefined();
  });

  it("reads a plain list again when a file gains strings", async () => {
    configure();
    receive(view({}));
    receive(view({ keys: [key("a"), key("b"), key("c")] }));
    expect(isStale(queueKey)).toBe(false);
    await vi.advanceTimersByTimeAsync(LIVE_LIST_REFRESH_DELAY_MS);
    expect(isStale(queueKey)).toBe(true);
  });

  it("reads merged rows again for someone else's change, not for a save made here", async () => {
    configure({ grouped: true });
    receive(view({ rows: [translation("a", "Bonjour", 1), translation("x", "Bonjour", 1)] }));
    // The save's answer reached the cache first; "x" is an occurrence the list does not show.
    queryClient.setQueryData(targetKey("a"), cached("Salut", 2));
    receive(view({ rows: [translation("a", "Salut", 2), translation("x", "Salut", 2)] }));
    await vi.advanceTimersByTimeAsync(LIVE_LIST_REFRESH_DELAY_MS);
    expect(fetchPage).not.toHaveBeenCalled();
    receive(view({ rows: [translation("a", "Salut", 2), translation("x", "Coucou", 3)] }));
    await vi.advanceTimersByTimeAsync(LIVE_LIST_REFRESH_DELAY_MS);
    expect(fetchPage).toHaveBeenCalledTimes(1);
  });

  it("reads only what is not live again when a file opens or a job ends", async () => {
    configure();
    for (const queryKey of [targetKey("a"), targetKey("a", "de"), targetKey("z", "fr", "z.json")]) {
      queryClient.setQueryData(queryKey, cached("Bonjour", 1));
    }
    sync.opened();
    receive(view({ status: "connecting" }));
    expect(isStale(targetKey("a", "de"))).toBe(false);
    receive(view({ rows: [translation("a", "Bonjour", 1)] }));
    expect(isStale(targetKey("a"))).toBe(false);
    expect(isStale(targetKey("a", "de"))).toBe(true);
    expect(isStale(targetKey("z", "fr", "z.json"))).toBe(true);
    await invalidateContentEditorTargets(queryClient, scope);
    expect(isStale(targetKey("a"))).toBe(false);
  });

  it("reads over REST when the feed does not answer in time, or stops", async () => {
    configure();
    queryClient.setQueryData(targetKey("a"), cached("Bonjour", 1));
    sync.opened();
    await vi.advanceTimersByTimeAsync(LIVE_OPEN_TIMEOUT_MS);
    expect(isStale(targetKey("a"))).toBe(true);

    queryClient.setQueryData(targetKey("a"), cached("Bonjour", 1));
    receive(view({ rows: [translation("a", "Bonjour", 1)] }));
    expect(sync.isLive("en.json", "fr")).toBe(true);
    receive(view({ status: "connecting", rows: [translation("a", "Bonjour", 1)] }));
    expect(isStale(targetKey("a"))).toBe(false);
    receive(view({ status: "unavailable", rows: [translation("a", "Bonjour", 1)] }));
    expect([isStale(targetKey("a")), sync.isLive("en.json", "fr")]).toEqual([true, false]);
  });

  it("leaves a whole image to REST, since the feed carries only strings", () => {
    configure();
    receive(view({ keys: [] }));
    expect(sync.isLive("en.json", "fr")).toBe(false);
  });

  it("leaves image and video strings to REST, which has their file links", () => {
    configure();
    queryClient.setQueryData(
      targetKey("a"),
      cached("https://img.example/1.png", 1, { contentKind: "image_url" }),
    );
    receive(view({ rows: [translation("a", "https://img.example/2.png", 2)] }));
    expect(text("a")?.text).toBe("https://img.example/1.png");
    expect(isStale(targetKey("a"))).toBe(true);
  });

  it("follows another file or language afresh", () => {
    configure();
    receive(view({}));
    configure({ targetLocale: "de" });
    expect(stop).toHaveBeenCalledTimes(1);
    expect(sync.isLive("en.json", "fr")).toBe(false);
  });

  describe("who else is here", () => {
    const grace = { userId: "grace", userName: "Grace Hopper", keyId: "a", editing: true };

    it("shows people by string and language, and forgets them with the file", () => {
      configure();
      peerListeners.get("file-1")!([grace]);
      expect(sync.presence.peopleOn(["a"], "fr")).toEqual([
        { userId: "grace", name: "Grace Hopper", editing: true },
      ]);
      expect(sync.presence.peopleOn(["b"], "fr")).toEqual([]);
      expect(sync.presence.peopleOn(["a"], "de")).toEqual([]);
      configure({ targetLocale: "de" });
      expect(sync.presence.peopleIn("fr")).toEqual([]);
    });

    it("is back on an open preview when the person leaves an input beside it", () => {
      const input = {};
      configure();
      receive(view({}));
      sync.focusString({}, { segmentIds: ["a"], targetLocale: "fr", editing: false });
      sync.focusString(input, { segmentIds: ["b"], targetLocale: "fr", editing: true });
      sync.leaveString(input);
      expect(setFocus).toHaveBeenLastCalledWith(
        expect.objectContaining({ keyId: "a", editing: false }),
      );
    });

    it("reports a file without strings by the file's own id", () => {
      configure({ rows: [row("file-1")] });
      receive(view({ keys: [] }));
      sync.focusString({}, { segmentIds: ["file-1"], targetLocale: "fr", editing: true });
      expect(setFocus).toHaveBeenLastCalledWith(
        expect.objectContaining({ keyId: "file-1", editing: true }),
      );
    });

    it("says which string this person is on once its file is live", () => {
      const field = {};
      configure();
      sync.focusString(field, { segmentIds: ["x", "a"], targetLocale: "fr", editing: false });
      expect(setFocus).not.toHaveBeenCalled();
      receive(view({}));
      expect(setFocus).toHaveBeenLastCalledWith({
        scope: { projectId: "proj_1", branch: "main", fileId: "file-1", locale: "fr" },
        keyId: "a",
        editing: false,
      });
      // The next input takes the focus before the last one lets go of it.
      sync.focusString({}, { segmentIds: ["b"], targetLocale: "fr", editing: true });
      sync.leaveString(field);
      expect(setFocus).toHaveBeenLastCalledWith(
        expect.objectContaining({ keyId: "b", editing: true }),
      );
      configure({ targetLocale: "de" });
      expect(setFocus).toHaveBeenLastCalledWith(null);
    });
  });

  describe("the person's own edits", () => {
    beforeEach(() => {
      configure();
      queryClient.setQueryData(targetKey("a"), cached("Bonjour", 1));
      queryClient.setQueryData(commentsKey("a"), []);
      server = { rows: [translation("a", "Bonjour", 1)] };
      publish();
    });

    it("shows a save at once, and moves to its version when it is confirmed", async () => {
      const settled = vi.fn();
      sync.onSettled(settled);
      await expect(sync.save(save("Salut"))).resolves.toMatchObject({ text: "Salut", version: 1 });
      expect(text("a")).toMatchObject({ text: "Salut", version: 1, status: "draft" });
      answer({ version: BigInt(2) }, { rows: [translation("a", "Salut", 2)] });
      expect(text("a")).toMatchObject({ text: "Salut", version: 2 });
      expect(settled).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ segmentId: "a", version: 2 }),
      );
    });

    it("lets text typed after a save be saved over it", async () => {
      sync.attachDrafts({ isDirty: () => true, subscribe: () => () => {} });
      await sync.save(save("Salut"));
      answer({ version: BigInt(2) }, { rows: [translation("a", "Salut", 2)] });
      expect(text("a")).toMatchObject({ text: "Salut", version: 2 });
    });

    it("keeps the version a waiting save was typed over when someone else saves first", async () => {
      await sync.save(save("Salut"));
      server = { rows: [translation("a", "Coucou", 5)] };
      publish();
      expect(text("a")).toMatchObject({ text: "Salut", version: 1 });
    });

    it("gives refused text back to its input, over the server's translation", async () => {
      const restore = vi.fn(() => true);
      const settled = vi.fn();
      sync.attachDrafts({ isDirty: () => false, subscribe: () => () => {}, restore });
      sync.onSettled(settled);
      await sync.save(save("Salut"));
      answer(refusal(RejectReason.CONFLICT), { rows: [translation("a", "Coucou", 5)] });
      expect(text("a")).toMatchObject({ text: "Coucou", version: 5 });
      expect(restore).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ segmentId: "a", text: "Salut", savedText: "Coucou" }),
      );
      expect(settled).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ isRestored: true, isAwaited: false }),
      );
    });

    it("tells a caller that waits what the server said", async () => {
      const saved = sync.save(save("Salut"), { waitForAnswer: true });
      await vi.waitFor(() => expect(sent).toHaveLength(1));
      await Promise.resolve();
      answer({ version: BigInt(2) });
      await expect(saved).resolves.toMatchObject({ version: 2 });

      const refused = sync.save(save("Coucou"), { waitForAnswer: true });
      const failure = expect(refused).rejects.toMatchObject({
        rejection: { reason: RejectReason.LOCKED },
      });
      await vi.waitFor(() => expect(sent).toHaveLength(1));
      await Promise.resolve();
      answer(refusal(RejectReason.LOCKED));
      await failure;
      expect(dismiss).toHaveBeenCalledTimes(1);
    });

    it("stops waiting when the connection is down, and keeps the save", async () => {
      const saved = sync.save(save("Salut"), { waitForAnswer: true });
      await vi.waitFor(() => expect(sent).toHaveLength(1));
      await Promise.resolve();
      showEdits({ pending: sent, rejected: [], connection: "offline" });
      await expect(saved).resolves.toMatchObject({ text: "Salut", version: 1 });
      expect(sync.edits.unsyncedCount).toBe(1);
    });

    it("says so when a caller needs an answer and there is none", async () => {
      const saved = sync.save(save("Salut"), { requireAnswer: true });
      const failure = expect(saved).rejects.toBeInstanceOf(ContentEditorUnansweredSaveError);
      await vi.waitFor(() => expect(sent).toHaveLength(1));
      await Promise.resolve();
      showEdits({ pending: sent, rejected: [], connection: "offline" });
      await failure;
      expect(sync.edits.unsyncedCount).toBe(1);
    });

    it("sends edits over REST for what it does not follow, and first while the feed is down", async () => {
      const cell = { sourcePath: "en.json", targetLocale: "fr", externalStringId: "a" };
      expect(sync.editRoute(cell)).toBe("live");
      expect(sync.editRoute({ ...cell, externalStringId: "other" })).toBe("rest");
      expect(sync.editRoute({ ...cell, targetLocale: "de" })).toBe("rest");
      server = { ...server, status: "unavailable" };
      publish();
      expect(sync.editRoute(cell)).toBe("rest_then_live");
      // A second save must not overtake the first.
      await sync.save(save("Salut"));
      expect(sync.editRoute(cell)).toBe("live");
    });

    it("shows a comment before the server has it, also while the feed is down", async () => {
      server = { ...server, status: "unavailable" };
      publish();
      const cell = { sourcePath: "en.json", targetLocale: "fr", externalStringId: "a" };
      await expect(sync.addComment(cell, { text: "Why?" })).resolves.toBe(true);
      expect(queryClient.getQueryData(commentsKey("a"))).toMatchObject([
        { text: "Why?", author: "Me" },
      ]);
    });

    it("leaves issues to REST", async () => {
      const issue = { id: "i", keyId: "a", locale: "fr", type: CommentType.ISSUE };
      server = { ...server, comments: [issue] };
      publish();
      const cell = { sourcePath: "en.json", targetLocale: "fr", externalStringId: "a" };
      await expect(sync.resolveComment(cell, "i", true)).resolves.toBe(false);
      await expect(sync.addComment(cell, { text: "Yes", parentId: "i" })).resolves.toBe(false);
    });
  });

  describe("a string someone else changes", () => {
    /** The person's unsaved text in string "a", as the workspace keeps it. */
    let draft: string | undefined;
    let draftsChanged = () => {};
    const type = (value: string | undefined) => {
      draft = value;
      draftsChanged();
    };
    const notice = () => sync.edits.conflicts.noticeOn(["a"], "fr");
    const theirs = { rows: [translation("a", "Coucou", 5)] };

    beforeEach(() => {
      draft = undefined;
      configure();
      sync.attachDrafts({
        isDirty: (id) => id === "a" && draft !== undefined,
        subscribe: (listener) => {
          draftsChanged = listener;
          return () => {};
        },
        restore: ({ text: refused }) => {
          if (draft !== undefined) return false;
          draft = refused;
          return true;
        },
        unsavedText: ({ segmentId }) => (segmentId === "a" ? draft : undefined),
        discard: () => type(undefined),
      });
      queryClient.setQueryData(targetKey("a"), cached("Bonjour", 1));
      server = { rows: [translation("a", "Bonjour", 1)] };
      publish();
    });

    async function refuse(approve = false) {
      await sync.save(save("Salut", { approve }));
      const rejection = create(RejectedSchema, {
        reason: RejectReason.CONFLICT,
        changedByName: "Grace Hopper",
      });
      answer({ rejection }, theirs);
    }

    it("marks it for a moment when the person has no unsaved text", () => {
      server = theirs;
      publish();
      expect(text("a")).toMatchObject({ text: "Coucou" });
      expect(sync.edits.conflicts.isHighlighted(["a"], "fr")).toBe(true);
      vi.advanceTimersByTime(CHANGE_HIGHLIGHT_MS);
      expect(sync.edits.conflicts.isHighlighted(["a"], "fr")).toBe(false);
      expect(notice()).toBeUndefined();
    });

    it("does not mark the person's own save", async () => {
      await sync.save(save("Salut"));
      answer({ version: BigInt(2) }, { rows: [translation("a", "Salut", 2)] });
      expect(sync.edits.conflicts.isHighlighted(["a"], "fr")).toBe(false);
    });

    it("offers the new text without touching the unsaved one", async () => {
      type("Mon texte");
      server = theirs;
      publish();
      expect(notice()).toMatchObject({ kind: "changed", theirs: "Coucou" });
      expect(text("a")).toMatchObject({ text: "Bonjour", version: 1 });
      // Kept: the next save goes over the version they have now seen.
      await expect(sync.keepMine(notice()!)).resolves.toBe(true);
      expect(draft).toBe("Mon texte");
      expect(text("a")).toMatchObject({ text: "Coucou", version: 5 });
      expect(sent).toEqual([]);
      expect(notice()).toBeUndefined();
    });

    /** What a read over REST says, however it was started. */
    const read = async (value: string, version: number, extra = {}) => {
      await queryClient.fetchQuery({
        queryKey: targetKey("a"),
        queryFn: () => Promise.resolve(cached(value, version, extra)),
        staleTime: 0,
      });
      await Promise.resolve();
    };

    it.each(["live", "unavailable"] as const)(
      "keeps the version text was typed over when a read lands first (%s)",
      async (status) => {
        server = { ...server, status };
        publish();
        type("Mon texte");
        await read("Coucou", 5);
        expect(notice()).toMatchObject({ kind: "changed", theirs: "Coucou" });
        expect(text("a")).toMatchObject({ text: "Bonjour", version: 1 });
        await expect(sync.keepMine(notice()!)).resolves.toBe(true);
        expect(draft).toBe("Mon texte");
        expect(text("a")).toMatchObject({ text: "Coucou", version: 5 });
      },
    );

    it("shows what a read said once the unsaved text is dropped", async () => {
      type("Mon texte");
      await read("Coucou", 5);
      type(undefined);
      expect(text("a")).toMatchObject({ text: "Coucou", version: 5 });
    });

    it("shows what a read said when REST refuses the save", async () => {
      server = { ...server, status: "unavailable" };
      publish();
      type("Mon texte");
      await read("Coucou", 5);
      sync.showConflict(
        { sourcePath: "en.json", targetLocale: "fr", externalStringId: "a" },
        { changedBy: "", approve: false },
      );
      expect(notice()).toMatchObject({ kind: "conflict", theirs: "Coucou" });
      expect(text("a")).toMatchObject({ version: 5 });
    });

    it("runs the save's checks before keeping the person's text, and sends their report", async () => {
      await refuse();
      type("Encore");
      const check = vi.fn().mockRejectedValueOnce(new Error("Must fix"));
      sync.attachSaveCheck(check);
      await expect(sync.keepMine(notice()!)).rejects.toThrow("Must fix");
      expect(sent).toEqual([]);
      expect(draft).toBe("Encore");
      const qa = { failed: [], overridden: true };
      check.mockImplementationOnce(async () => {
        // Not seen yet, so the save must not go over it.
        server = { rows: [translation("a", "Bonsoir", 6)] };
        publish();
        return qa;
      });
      await expect(sync.keepMine(notice()!)).resolves.toBe(true);
      expect(check).toHaveBeenLastCalledWith(
        expect.objectContaining({ text: "Encore", targetLocale: "fr" }),
      );
      expect(sent[0].mutation.baseVersion).toBe(BigInt(5));
      expect(sent[0].mutation.intent.value).toHaveProperty("qa");
    });

    it("takes the server's word for a confirmed save over its own guess", async () => {
      await sync.save(save("Bonjour", { approve: true }));
      answer({ version: BigInt(2) });
      queryClient.setQueryData(targetKey("a"), {
        ...cached("Bonjour", 2, { status: "approved", origin: "human", qaChecks: [] }),
        isApproved: true,
      });
      const row = translation("a", "Bonjour", 2);
      server = {
        rows: [{ ...row, status: TranslationStatus.APPROVED, origin: TranslationOrigin.MACHINE }],
      };
      publish();
      expect(text("a")).toMatchObject({ origin: "machine", isApproved: true, qaChecks: [] });
    });

    it("drops the notice with the unsaved text", () => {
      type("Mon texte");
      server = theirs;
      publish();
      sync.takeTheirs(notice()!);
      expect(draft).toBeUndefined();
      expect(text("a")).toMatchObject({ text: "Coucou", version: 5 });
      expect(notice()).toBeUndefined();
    });

    it("shows who was first when a save is refused, and saves again over their version", async () => {
      await refuse(true);
      expect(draft).toBe("Salut");
      expect(notice()).toMatchObject({
        kind: "conflict",
        theirs: "Coucou",
        changedBy: "Grace Hopper",
      });
      await expect(sync.keepMine(notice()!)).resolves.toBe(true);
      expect(sent).toHaveLength(1);
      expect(sent[0].mutation.baseVersion).toBe(BigInt(5));
      expect(sent[0].mutation.intent.value).toMatchObject({ text: "Salut", approve: true });
      expect(draft).toBeUndefined();
      expect(text("a")).toMatchObject({ text: "Salut" });
      expect(notice()).toBeUndefined();
    });

    it("asks about a changed source, and saves again for the new one", async () => {
      await sync.save(save("Salut", { approve: true, baseSourceText: "Hello" }));
      expect(sent[0]!.mutation.intent.value).toMatchObject({ baseSourceText: "Hello" });
      answer(refusal(RejectReason.SOURCE_CHANGED));
      expect(draft).toBe("Salut");
      expect(notice()).toBeUndefined();
      const { typedOver } = sync.edits.conflicts;
      expect(typedOver.sourceText("a", "fr")).toBe("Hello");
      const change = {
        sourcePath: "en.json",
        targetLocale: "fr",
        segmentId: "a",
        before: "Hello",
        after: "Hello there",
        refused: { approve: true },
      };
      await expect(sync.keepOverSource(change)).resolves.toBe(true);
      expect(sent.at(-1)!.mutation.intent.value).toMatchObject({
        text: "Salut",
        approve: true,
        baseSourceText: "Hello there",
      });
    });

    it("shows another string's text when a save to identical strings is refused", async () => {
      const group = { sourcePath: "*", baseTexts: ["Bonjour"] };
      await sync.save(save("Salut", { group }));
      expect(sent[0]!.mutation.intent.value).toMatchObject({
        group: { sourcePath: "*", base: { texts: ["Bonjour"] } },
      });
      const rejection = create(RejectedSchema, {
        reason: RejectReason.CONFLICT,
        changedByName: "Grace Hopper",
        changedCopies: 1,
        copies: 3,
        current: {
          entity: { case: "translation", value: { ...translation("z", "Coucou", 4), status: 3 } },
        },
      });
      answer({ rejection });
      expect(notice()).toMatchObject({
        theirs: "Coucou",
        isApproved: true,
        copies: { changed: 1, total: 3 },
        seenTexts: ["Bonjour", "Coucou"],
      });
      await sync.keepMine(notice()!);
      expect(sent.at(-1)!.mutation.intent.value).toMatchObject({
        text: "Salut",
        group: { sourcePath: "*", base: { texts: ["Bonjour", "Coucou"] } },
      });
    });

    it("takes their text and forgets the refused one", async () => {
      await refuse();
      sync.takeTheirs(notice()!);
      expect(draft).toBeUndefined();
      expect(text("a")).toMatchObject({ text: "Coucou", version: 5 });
      expect(dismiss).toHaveBeenCalledTimes(1);
      expect(sent).toEqual([]);
    });

    it("drops refused text from its input when the person discards it", async () => {
      await sync.save(save("Salut"));
      const [edit] = sent;
      answer(refusal(RejectReason.LOCKED));
      expect(draft).toBe("Salut");
      sync.edits.discard({ ...edit, ...refusal(RejectReason.LOCKED) });
      expect(draft).toBeUndefined();
      expect(dismiss).toHaveBeenCalledExactlyOnceWith([edit.mutation.mutationId]);
    });

    it("follows the other text while the person decides", async () => {
      await refuse();
      server = { rows: [translation("a", "Bonsoir", 6)] };
      publish();
      expect(notice()).toMatchObject({ kind: "conflict", theirs: "Bonsoir", changedBy: "" });
      expect(text("a")).toMatchObject({ version: 6 });
    });

    it("says that a string was deleted, and keeps its unsaved text", () => {
      type("Mon texte");
      server = { keys: [] };
      publish();
      expect(notice()).toMatchObject({ kind: "deleted" });
      expect(sync.edits.conflicts.deletedWithText).toMatchObject([{ text: "Mon texte" }]);
      server = { rows: [translation("a", "Bonjour", 1)] };
      publish();
      expect(notice()).toBeUndefined();
    });
  });
});
