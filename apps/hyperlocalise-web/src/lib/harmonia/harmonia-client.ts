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
import { Connection, SessionMismatch, type SessionOptions } from "./connection";
import { HARMONIA_PROTOCOL_VERSION } from "./codec";
import type { ServerMessage } from "./gen/harmonia/v1/envelope_pb";
import { ErrorCode, type Error as ProtocolError } from "./gen/harmonia/v1/error_pb";
import type { Rejected } from "./gen/harmonia/v1/mutation_pb";
import type { Peer } from "./gen/harmonia/v1/presence_pb";
import { type Scope, ScopeKind } from "./gen/harmonia/v1/subscribe_pb";
import {
  CACHE_KINDS,
  applyDelta,
  applyRecord,
  confirmedVersion,
  deletesAddedRow,
  deletesOfOldQueries,
  editsKey,
  bringsTermsBack,
  emptyCache,
  holdsEdit,
  isStored,
  needsWebSocket,
  overlay,
  pendingEdit,
  scopeKey,
  settleQueue,
  upsert,
  type Cache,
  type CacheKind,
  type CacheRows,
  type EditContext,
  type EditIntent,
  type Outcome,
  type Pending,
  type Queue,
  type RejectedEdit,
  type Replica,
} from "./replica";

/**
 * How far a scope can be trusted:
 *
 * - `connecting`: rows are the ones last stored, or none.
 * - `live`: rows match the server and follow it.
 * - `unavailable`: the server cannot be reached, or has no room for the scope. Read elsewhere.
 * - `denied`: the server says the person may not read the scope. Its stored rows are gone.
 */
export type ScopeStatus = "connecting" | "live" | "unavailable" | "denied";

/**
 * A scope's rows by id; translations (`rows`) and segment locks by key id. Unsent edits are on top.
 * A scope of one kind leaves the maps of the others empty.
 */
export type ScopeView = {
  status: ScopeStatus;
  pending: readonly Pending[];
  /** Goes up when a query or reply is deleted that is too old to be in the rows. */
  oldQueryDeletes: number;
} & { [K in CacheKind]: ReadonlyMap<string, CacheRows[K]> };
type Listener = (view: ScopeView) => void;

/** Someone else in a scope, once for each page they have open. */
export type ScopePeer = Pick<Peer, "userId" | "userName" | "keyId" | "editing">;
type PeersListener = (peers: readonly ScopePeer[]) => void;

/** The string this person is on. `editing` once they have typed in it. */
export type ScopeFocus = { scope: Scope; keyId: string; editing: boolean };
type Subscription = {
  id: string;
  scope: Scope;
  cache: Cache;
  snapshot: Cache;
  /** Whether a frame has brought the rows up to date on the open connection. */
  live: boolean;
  oldQueryDeletes: number;
  /** Set when the server refused the scope. Nothing is asked for it again. */
  refused?: "unavailable" | "denied";
  retries: number;
  retry?: ReturnType<typeof setTimeout>;
  listeners: Set<Listener>;
  /** The unsent edits its listeners were last shown. */
  published: readonly Pending[];
  peers: readonly ScopePeer[];
  peerListeners: Set<PeersListener>;
};
/** The person's own edits, in every scope. */
export type EditsState = {
  /** Kept in the browser, and not confirmed by the server yet. */
  pending: readonly Pending[];
  /** Refused by the server, with text the person has not dealt with yet. */
  rejected: readonly RejectedEdit[];
  /** `offline` once the server could not be reached twice in a row. */
  connection: "connecting" | "online" | "offline";
  /**
   * The server no longer takes this version of the app. `connection` is `offline`, and edits wait in
   * the browser until the app was updated.
   */
  isUpdateRequired?: boolean;
};
type Options = SessionOptions & {
  replica: Replica;
  /** Called before the scope's listeners see the outcome, as is `onApplied`. */
  onRejected: (edit: Pending, rejection: Rejected) => void;
  onApplied?: (edit: Pending, version: bigint) => void;
  onEdits?: (state: EditsState) => void;
  onError: (error: unknown) => void;
};

const MAX_BACKOFF = 30000;
const savedKey = (scope: Scope, keyId: string, version: bigint) =>
  JSON.stringify([editsKey(scope), keyId, String(version)]);
const HTTP_AFTER_FAILURES = 2;
const OFFLINE_AFTER_FAILURES = 2;
/** How long a connection has to last before the next failure starts from the shortest wait again. */
export const STABLE_AFTER_MS = 10_000;
/**
 * How often the focus is repeated while the page is in view. The server takes someone it has not
 * heard from for 8 seconds off the list, which is how a lost connection or a hidden page clears.
 */
export const FOCUS_INTERVAL_MS = 3000;
// How long to stay on HTTP polling before trying a WebSocket again.
const WEBSOCKET_RETRY = 5 * 60 * 1000;

// Between half of ms and all of it, so the clients of a server that restarts do not all return
// at the same moment.
function jitter(ms: number) {
  return ms / 2 + (Math.random() * ms) / 2;
}

const hasString = ({ kind, keyIds }: Scope, keyId: string) =>
  kind !== ScopeKind.FILE_STRINGS || keyIds.includes(keyId);

const isSamePending = (left: readonly Pending[], right: readonly Pending[]) =>
  left.length === right.length &&
  left.every(({ mutation }, index) => mutation.mutationId === right[index].mutation.mutationId);

export class HarmoniaClient {
  private subscriptions = new Map<string, Subscription>();
  private queue?: Queue;
  private sending?: string;
  /** Versions this page's edits replaced, by {@link savedKey}, with the ones they made. */
  private readonly saved = new Map<string, bigint>();
  /**
   * Waiting edits whose new row the feed has already deleted: the server saved it, the answer was
   * lost, and someone deleted it. The answer that comes again must not bring the row back.
   */
  private readonly deleted = new Set<string>();
  private connection?: Connection;
  private retry?: ReturnType<typeof setTimeout>;
  private upgrade?: ReturnType<typeof setTimeout>;
  private stable?: ReturnType<typeof setTimeout>;
  private failures = 0;
  /** Whether the server has answered on the open connection. */
  private reached = false;
  /** Leaving HTTP for a WebSocket. A failure then does not mean that the server is gone. */
  private upgrading = false;
  private closed = false;
  /** The server refused this version of the app. Only a new version can connect. */
  private outdated = false;
  private focus?: ScopeFocus;
  private focusTimer?: ReturnType<typeof setInterval>;
  private tail = Promise.resolve();

  constructor(private options: Options) {
    if (!options.owner.userId || !options.owner.organizationId)
      throw new Error("Missing Harmonia owner");
  }

  // Serialize edits and incoming frames so IndexedDB completion cannot reorder them.
  private serial<T>(work: () => Promise<T>) {
    const next = this.tail.then(work);
    this.tail = next.then(
      () => {},
      () => {},
    );
    return next;
  }

  async start() {
    await this.serial(async () => {
      if (this.closed || this.outdated || this.connection) return;
      clearTimeout(this.retry);
      this.queue = await this.options.replica.queue(this.options.owner);
      await this.syncScopes();
      if (this.closed) return;
      const http = this.failures >= HTTP_AFTER_FAILURES;
      const connection = new Connection(
        this.options,
        this.queue.clientId,
        (message) =>
          this.serial(async () => {
            if (this.connection === connection) await this.receive(connection, message);
          }),
        (error) => this.disconnect(connection, error),
      );
      this.connection = connection;
      void connection
        .open(http)
        .then(() => {
          if (!http || this.connection !== connection) return;
          this.upgrade = setTimeout(() => this.retryWebSocket(connection), jitter(WEBSOCKET_RETRY));
          this.connected(connection);
        })
        .catch((error) => this.disconnect(connection, error));
    });
  }

  private drop(connection: Connection) {
    this.connection = undefined;
    this.reached = false;
    clearTimeout(this.upgrade);
    clearTimeout(this.stable);
    clearInterval(this.focusTimer);
    connection.close();
    this.sending = undefined;
    for (const sub of this.subscriptions.values()) {
      clearTimeout(sub.retry);
      this.lost(sub);
    }
  }

  // Leave HTTP polling for a WebSocket. One more failure returns to HTTP. An edit that was being
  // sent goes again with the same mutation id, which the server applies once.
  private retryWebSocket(connection: Connection) {
    if (this.connection !== connection) return;
    this.drop(connection);
    this.upgrading = true;
    this.failures = HTTP_AFTER_FAILURES - 1;
    void this.start().catch(this.options.onError);
  }

  private disconnect(connection: Connection, error: unknown) {
    if (this.connection !== connection) return;
    if (error instanceof SessionMismatch) {
      this.close();
      this.options.onError(error);
      return;
    }
    this.drop(connection);
    const delay = jitter(Math.min(MAX_BACKOFF, 500 * 2 ** this.failures++));
    this.retry = setTimeout(() => void this.start().catch(this.options.onError), delay);
    for (const sub of this.subscriptions.values()) this.publish(sub);
    this.publishEdits();
    this.options.onError(error);
  }

  /**
   * Stops connecting, but stays open: what is written until the app is updated goes on the queue
   * behind the edits that already wait.
   */
  private requireUpdate(connection: Connection, error: ProtocolError) {
    this.outdated = true;
    this.upgrading = false;
    this.failures = HTTP_AFTER_FAILURES + 1;
    this.drop(connection);
    for (const sub of this.subscriptions.values()) this.publish(sub);
    this.publishEdits();
    this.options.onError(error);
  }

  /** Tries again at once, as when the browser says that the network is back. */
  wake() {
    if (this.closed || this.outdated || this.connection || !this.retry) return;
    this.failures = 0;
    this.upgrading = false;
    void this.start().catch(this.options.onError);
  }

  close() {
    if (this.closed) return;
    this.reached = false;
    this.upgrading = false;
    this.failures = Math.max(this.failures, OFFLINE_AFTER_FAILURES);
    // The edits stay in the replica, so say that they have not been sent.
    this.publishEdits();
    clearTimeout(this.retry);
    clearTimeout(this.upgrade);
    clearTimeout(this.stable);
    this.connection?.close();
    this.connection = undefined;
    clearInterval(this.focusTimer);
    for (const sub of this.subscriptions.values()) {
      clearTimeout(sub.retry);
      this.lost(sub);
      sub.refused ??= "unavailable";
      this.publish(sub);
    }
    this.closed = true;
    for (const { scope } of this.subscriptions.values())
      this.options.replica.release?.(this.options.owner, scope);
    this.subscriptions.clear();
    this.queue = undefined;
  }

  private async ensure(scope: Scope) {
    if (this.closed || scope.organizationId !== this.options.owner.organizationId)
      throw new Error("Inactive Harmonia scope");
    const key = scopeKey(scope);
    const current = this.subscriptions.get(key);
    if (current) return current;
    const cache = isStored(scope)
      ? await this.options.replica.load(this.options.owner, scope).catch((error) => {
          // Rows that cannot be read are read from the server.
          this.options.onError(error);
          return emptyCache();
        })
      : emptyCache();
    if (this.closed) {
      this.options.replica.release?.(this.options.owner, scope);
      throw new Error("Harmonia closed");
    }
    const sub: Subscription = {
      scope,
      cache,
      id: crypto.randomUUID(),
      listeners: new Set(),
      published: [],
      peers: [],
      peerListeners: new Set(),
      snapshot: emptyCache(),
      live: false,
      oldQueryDeletes: 0,
      retries: 0,
    };
    this.subscriptions.set(key, sub);
    if (this.connection?.ready) this.request(sub);
    return sub;
  }

  private request(sub: Subscription) {
    if (sub.refused) return;
    if (this.connection?.isHttp && needsWebSocket(sub.scope)) return;
    sub.snapshot = emptyCache();
    this.connection?.send({
      case: "subscribe",
      value: { subscriptionId: sub.id, scope: sub.scope, cursor: sub.cache.cursor },
    });
  }

  private connected(connection: Connection) {
    for (const sub of this.subscriptions.values()) this.request(sub);
    clearInterval(this.focusTimer);
    this.focusTimer = setInterval(() => this.repeatFocus(), FOCUS_INTERVAL_MS);
    if (this.connection === connection) this.flush();
  }

  /**
   * Tells the others in a scope which string this person is on, or that they left it. Kept, and
   * sent again, across reconnects.
   */
  setFocus(focus: ScopeFocus | null) {
    const previous = this.focus;
    this.focus = focus ?? undefined;
    if (previous && (!focus || scopeKey(previous.scope) !== scopeKey(focus.scope)))
      this.announce(this.subscriptions.get(scopeKey(previous.scope)));
    if (focus) this.announce(this.subscriptions.get(scopeKey(focus.scope)));
  }

  private isFocused(sub: Subscription) {
    return this.focus !== undefined && scopeKey(this.focus.scope) === scopeKey(sub.scope);
  }

  private announce(sub: Subscription | undefined) {
    if (!sub?.live || !this.connection?.ready) return;
    const focus = this.isFocused(sub) ? this.focus : undefined;
    this.connection.send({
      case: "presenceUpdate",
      value: {
        subscriptionId: sub.id,
        keyId: focus?.keyId ?? "",
        editing: focus?.editing ?? false,
      },
    });
  }

  /** One update speaks for the whole connection, so it goes to the scope with the focus. */
  private repeatFocus() {
    if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
    const live = [...this.subscriptions.values()].filter((sub) => sub.live);
    this.announce(live.find((sub) => this.isFocused(sub)) ?? live[0]);
  }

  private setPeers(sub: Subscription, peers: readonly ScopePeer[]) {
    if (!peers.length && !sub.peers.length) return;
    sub.peers = peers;
    for (const listener of sub.peerListeners) {
      try {
        listener(peers);
      } catch (error) {
        this.options.onError(error);
      }
    }
  }

  /** The scope no longer follows the server, so nobody is known to be in it. */
  private lost(sub: Subscription) {
    sub.live = false;
    this.setPeers(sub, []);
  }

  /** Asks for a scope again under a new id, since the server ended the old subscription. */
  private resubscribe(sub: Subscription) {
    this.connection?.send({ case: "unsubscribe", value: { subscriptionId: sub.id } });
    sub.id = crypto.randomUUID();
    this.request(sub);
  }

  private status(sub: Subscription): ScopeStatus {
    if (sub.refused) return sub.refused;
    if (sub.live) return "live";
    // The socket and then HTTP have both failed.
    return this.failures > HTTP_AFTER_FAILURES ? "unavailable" : "connecting";
  }

  /** The unsent edits to a scope's rows. The activity of a file has those of the whole file. */
  private pending(sub: Subscription) {
    const { scope, cache } = sub;
    const key = editsKey(scope);
    const edits = this.queue?.edits.filter((edit) => editsKey(edit.scope) === key) ?? [];
    if (scope.kind === ScopeKind.FILE_ACTIVITY) return edits;
    // A comment can be resolved before the server has it.
    const added = new Map(
      edits.flatMap(({ mutation: { intent } }) =>
        intent.case === "addComment" ? [[intent.value.commentId, intent.value] as const] : [],
      ),
    );
    const comments = { get: (id: string) => cache.comments.get(id) ?? added.get(id) };
    return edits.filter((edit) => holdsEdit(scope, { comments }, edit));
  }

  /**
   * Shows a change to the unsent edits: in the scope an edit was made in, and in every other whose
   * edits changed. Those come first, since the activity of a file has edits without their rows.
   */
  private publishEdited(edited: Subscription) {
    for (const sub of this.subscriptions.values())
      if (sub !== edited && !isSamePending(sub.published, this.pending(sub))) this.publish(sub);
    this.publish(edited);
  }

  private publish(sub: Subscription) {
    if (this.closed || !sub.listeners.size) return;
    const pending = this.pending(sub);
    sub.published = pending;
    const { cursor: _cursor, ...rows } = emptyCache();
    for (const kind of CACHE_KINDS)
      for (const [id, row] of sub.cache[kind]) (rows[kind] as Map<string, typeof row>).set(id, row);
    for (const edit of pending)
      if (holdsEdit(sub.scope, rows, edit)) overlay(rows, edit, this.options.owner);
    const view: ScopeView = {
      status: this.status(sub),
      ...rows,
      pending,
      oldQueryDeletes: sub.oldQueryDeletes,
    };
    for (const listener of sub.listeners) {
      try {
        listener(view);
      } catch (error) {
        this.options.onError(error);
      }
    }
  }

  private publishEdits() {
    if (!this.queue || !this.options.onEdits) return;
    const { edits, rejected = [] } = this.queue;
    this.options.onEdits({
      pending: edits,
      rejected,
      connection: this.reached
        ? "online"
        : this.failures >= OFFLINE_AFTER_FAILURES + (this.upgrading ? 1 : 0)
          ? "offline"
          : "connecting",
      isUpdateRequired: this.outdated,
    });
  }

  subscribe(scope: Scope, listener: Listener, onPeers?: PeersListener) {
    let active = true;
    const notify: Listener = (view) => {
      if (active) listener(view);
    };
    const notifyPeers: PeersListener = (peers) => {
      if (active) onPeers?.(peers);
    };
    void this.serial(async () => {
      if (!active) return;
      if (this.closed) {
        const { cursor: _none, ...rows } = emptyCache();
        notify({ status: "unavailable", ...rows, pending: [], oldQueryDeletes: 0 });
        return;
      }
      this.queue ??= await this.options.replica.queue(this.options.owner);
      const sub = await this.ensure(scope);
      sub.listeners.add(notify);
      sub.peerListeners.add(notifyPeers);
      this.publish(sub);
      if (sub.peers.length) notifyPeers(sub.peers);
    }).catch(this.options.onError);
    return () => {
      active = false;

      void this.serial(async () => {
        const sub = this.subscriptions.get(scopeKey(scope));
        sub?.listeners.delete(notify);
        sub?.peerListeners.delete(notifyPeers);
        this.prune();
      }).catch(this.options.onError);
    };
  }

  private prune() {
    // An edit is sent through the scope it was made in, so that one stays. Other parts of its file
    // can go.
    const unsent = new Set(this.queue?.edits.map((edit) => scopeKey(edit.scope)));
    for (const [key, sub] of this.subscriptions) {
      if (sub.listeners.size || unsent.has(key)) continue;
      clearTimeout(sub.retry);
      if (this.connection?.ready)
        this.connection.send({ case: "unsubscribe", value: { subscriptionId: sub.id } });
      this.subscriptions.delete(key);
      this.options.replica.release?.(this.options.owner, sub.scope);
    }
  }

  /** Follows the scope of the edit to send next, and lets go of scopes that nothing needs. */
  private async syncHead() {
    // Only the head can be sent. Do not open every offline file at once.
    const head = this.queue?.edits[0];
    if (head) await this.ensure(head.scope);
    this.prune();
  }

  private async syncScopes() {
    await this.syncHead();
    for (const sub of this.subscriptions.values()) this.publish(sub);
    this.publishEdits();
  }

  saveTranslation(scope: Scope, keyId: string, text: string, baseVersion: bigint) {
    const value = { keyId, text, locale: scope.locale };
    return this.edit(scope, { case: "saveTranslation", value }, { baseVersion });
  }

  /**
   * Whether an edit to a scope that is on screen should go through the queue: the scope follows the
   * server, or the device is offline and the scope was read before. Otherwise REST can still work.
   */
  canEdit(scope: Scope) {
    const sub = this.subscriptions.get(scopeKey(scope));
    if (!sub || sub.refused) return false;
    return sub.live || (!navigator.onLine && sub.cache.cursor !== "");
  }

  /**
   * Queues an edit and shows it in the scope's rows. Resolves with its id once the browser has
   * stored it, even offline. Pass the version the editor actually showed.
   */
  edit(scope: Scope, intent: EditIntent, context?: EditContext) {
    return this.serial(async () => {
      const sub = await this.ensure(scope);
      const edit = pendingEdit(scope, intent, context);
      // An earlier edit can be confirmed between the moment the person pressed Save and this one.
      if (intent.case === "saveTranslation" || intent.case === "setTranslationStatus") {
        const { mutation } = edit;
        const keyId = intent.value.keyId ?? "";
        let next: bigint | undefined;
        while ((next = this.saved.get(savedKey(scope, keyId, mutation.baseVersion))) !== undefined)
          mutation.baseVersion = next;
      }
      this.queue = await this.options.replica.enqueue(this.options.owner, edit);
      const head = this.queue.edits[0];
      if (head && !this.subscriptions.has(scopeKey(head.scope))) await this.ensure(head.scope);
      this.publishEdited(sub);
      this.publishEdits();
      this.flush();
      return edit.mutation.mutationId;
    });
  }

  /** Forgets refused edits the person has dealt with. */
  dismiss(mutationIds: readonly string[]) {
    return this.serial(async () => {
      if (this.closed) return;
      this.queue = await this.options.replica.dismiss(this.options.owner, mutationIds);
      this.publishEdits();
    });
  }

  private flush() {
    const edit = this.queue?.edits[0];
    if (!edit || this.sending || !this.connection?.ready) return;
    const sub = this.subscriptions.get(scopeKey(edit.scope));
    // The server checks each edit by itself, so one in a scope it refused is still sent: the
    // answer says why, and lets the edits behind it go.
    if (!sub || (!sub.cache.cursor && !sub.refused)) return;
    this.sending = edit.mutation.mutationId;
    this.connection.send({
      case: "push",
      value: { mutations: [{ ...edit.mutation, subscriptionId: sub.id }] },
    });
  }

  private async settle(id: string, outcome: Outcome) {
    const edit = this.queue?.edits[0];
    if (!edit || edit.mutation.mutationId !== id) return;
    const sub = this.subscriptions.get(scopeKey(edit.scope));
    if (!sub) return;
    const { owner } = this.options;
    const isDeleted = this.deleted.delete(id);
    const key = editsKey(edit.scope);
    for (const holder of this.subscriptions.values()) {
      if (holder.refused === "denied" || editsKey(holder.scope) !== key) continue;
      if (!holdsEdit(holder.scope, holder.cache, edit)) continue;
      if ("version" in outcome) {
        if (!isDeleted) overlay(holder.cache, edit, owner, outcome.version);
      } else {
        const current = outcome.rejection.current?.entity;
        // A save to several identical strings can be refused for one that this scope leaves out.
        if (current?.case === "translation" && hasString(holder.scope, current.value.keyId))
          upsert(holder.cache.rows, current.value);
      }
      await this.saveRows(holder);
    }
    this.queue = await this.dequeue(id, outcome);
    this.sending = undefined;
    const { intent, baseVersion } = edit.mutation;
    const changesTranslation =
      intent.case === "saveTranslation" || intent.case === "setTranslationStatus";
    if ("version" in outcome && changesTranslation && outcome.version > baseVersion)
      this.saved.set(savedKey(edit.scope, intent.value.keyId, baseVersion), outcome.version);
    if (!this.closed) {
      if ("version" in outcome) this.options.onApplied?.(edit, outcome.version);
      else this.options.onRejected(edit, outcome.rejection);
    }
    await this.syncHead();
    // The answer changes this scope. The queue is shared, so another tab can have changed others.
    this.publishEdited(sub);
    this.publishEdits();
    this.flush();
  }

  /**
   * Takes the confirmed or refused head off the queue. When the browser cannot store that, the edit
   * is done all the same. What is stored sends it again after a reload, and the server answers with
   * the receipt it kept.
   */
  private async dequeue(id: string, outcome: Outcome) {
    try {
      return await this.options.replica.settle(this.options.owner, id, outcome);
    } catch (error) {
      this.options.onError(error);
      const queue = structuredClone(this.queue);
      if (queue) settleQueue(queue, id, outcome);
      return queue;
    }
  }

  private find(subscriptionId: string) {
    if (!subscriptionId) return;
    for (const sub of this.subscriptions.values()) if (sub.id === subscriptionId) return sub;
  }

  private synced(sub: Subscription) {
    const wasLive = sub.live;
    sub.live = true;
    sub.retries = 0;
    if (!wasLive && this.isFocused(sub)) this.announce(sub);
  }

  /** An error about one scope leaves the others, and the connection, as they are. */
  private async refuse(sub: Subscription, error: ProtocolError) {
    this.lost(sub);
    this.options.onError(error);
    if (error.retryable) {
      const delay = Math.min(MAX_BACKOFF, 1000 * 2 ** sub.retries++);
      clearTimeout(sub.retry);
      sub.retry = setTimeout(() => this.resubscribe(sub), delay);
      this.publish(sub);
      return;
    }
    const denied = error.code === ErrorCode.PERMISSION_DENIED || error.code === ErrorCode.NOT_FOUND;
    sub.refused = denied ? "denied" : "unavailable";
    if (denied) {
      sub.cache = emptyCache();
      await this.options.replica.remove(this.options.owner, sub.scope).catch(this.options.onError);
    }
    this.publish(sub);
    this.flush();
  }

  private async receive(connection: Connection, { body }: ServerMessage) {
    // Over HTTP nothing else says that the server can be reached.
    if (!this.reached && body.case !== "error") {
      this.reached = true;
      this.upgrading = false;
      this.publishEdits();
    }
    switch (body.case) {
      case "welcome": {
        if (body.value.protocolVersion !== HARMONIA_PROTOCOL_VERSION)
          throw new Error("Unsupported Harmonia protocol");
        connection.authenticate(body.value.authenticated);
        connection.welcome(Number(body.value.heartbeatInterval?.seconds ?? 0) * 1000);
        clearTimeout(this.stable);
        this.stable = setTimeout(() => {
          this.failures = 0;
        }, STABLE_AFTER_MS);
        this.connected(connection);
        return;
      }
      case "authenticated":
        connection.authenticate(body.value);
        return;
      case "pong":
        connection.pong();
        return;
      case "error": {
        const failed = this.find(body.value.subscriptionId);
        if (failed) return this.refuse(failed, body.value);
        // The answer for a scope nothing reads any more.
        if (body.value.subscriptionId) return;
        if (body.value.retryable) throw body.value;
        if (body.value.code === ErrorCode.UPDATE_REQUIRED)
          return this.requireUpdate(connection, body.value);
        this.close();
        this.options.onError(body.value);
        return;
      }
      case "pushResult": {
        for (const result of body.value.results) {
          const outcome = result.outcome;
          if (outcome.case === "applied")
            await this.settle(result.mutationId, { version: outcome.value.version });
          if (outcome.case === "rejected")
            await this.settle(result.mutationId, { rejection: outcome.value });
        }
        return;
      }
      case "presence": {
        const { subscriptionId, peers } = body.value;
        const sub = this.find(subscriptionId);
        // The person's own other tabs are not someone else.
        if (sub)
          this.setPeers(
            sub,
            peers.filter((peer) => peer.userId !== this.options.owner.userId),
          );
        return;
      }
      case "snapshot":
      case "reset":
      case "delta":
        break;
      default:
        return;
    }
    const sub = this.find(body.value.subscriptionId);
    if (!sub) return;
    if (body.case === "snapshot") {
      for (const record of body.value.records) applyRecord(sub.snapshot, record);
      if (!body.value.complete) return;
      sub.cache = { ...sub.snapshot, cursor: body.value.cursor };
      sub.snapshot = emptyCache();
      this.synced(sub);
    } else if (body.case === "reset" || bringsTermsBack(sub.cache, body.value)) {
      // Keep showing the old rows until the new snapshot replaces them. The stored copy keeps its
      // own cursor, which leads here again if this page closes first.
      sub.cache = { ...sub.cache, cursor: "" };
      this.lost(sub);
      this.resubscribe(sub);
      this.publish(sub);
      return;
    } else {
      const wasLive = sub.live;
      this.synced(sub);
      if (body.value.cursor === sub.cache.cursor) {
        // The first frame after resuming can carry the cursor it resumed from.
        if (!wasLive) this.publish(sub);
        this.flush();
        return;
      }
      sub.oldQueryDeletes += deletesOfOldQueries(sub.cache, body.value);
      applyDelta(sub.cache, body.value);
      for (const edit of this.pending(sub))
        if (deletesAddedRow(body.value, edit)) this.deleted.add(edit.mutation.mutationId);
      const head = this.queue?.edits[0];
      if (head && editsKey(head.scope) === editsKey(sub.scope)) {
        const version = confirmedVersion(body.value, head.mutation);
        if (version !== undefined) return this.settle(head.mutation.mutationId, { version });
      }
    }
    await this.saveRows(sub);
    this.publish(sub);
    this.flush();
  }

  /**
   * Nothing is saved once closed: the person may have signed out, which drops the saved rows.
   *
   * A full disk is no reason to reconnect. The rows on screen are right, and the stored ones keep
   * the cursor they are from.
   */
  private async saveRows({ scope, cache }: Subscription) {
    if (this.closed || !isStored(scope)) return;
    await this.options.replica.store(this.options.owner, scope, cache).catch(this.options.onError);
  }
}
