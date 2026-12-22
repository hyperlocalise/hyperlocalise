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
import type { Translation } from "./gen/harmonia/v1/entities_pb";
import type { Rejected } from "./gen/harmonia/v1/mutation_pb";
import type { Scope } from "./gen/harmonia/v1/subscribe_pb";
import {
  applyDelta,
  confirmedVersion,
  overlay,
  saveIntent,
  scopeKey,
  upsert,
  type Cache,
  type Pending,
  type Queue,
  type Replica,
} from "./replica";

export type TranslationView = {
  rows: ReadonlyMap<string, Translation>;
  pending: readonly Pending[];
};
type Listener = (view: TranslationView) => void;
type Subscription = {
  id: string;
  scope: Scope;
  cache: Cache;
  snapshot: Map<string, Translation>;
  listeners: Set<Listener>;
};
type Options = SessionOptions & {
  replica: Replica;
  onRejected: (edit: Pending, rejection: Rejected) => void;
  onError: (error: unknown) => void;
};

const MAX_BACKOFF = 30000;
const HTTP_AFTER_FAILURES = 2;
// How long to stay on HTTP polling before trying a WebSocket again.
const WEBSOCKET_RETRY = 5 * 60 * 1000;

// Between half of ms and all of it, so the clients of a server that restarts do not all return
// at the same moment.
function jitter(ms: number) {
  return ms / 2 + (Math.random() * ms) / 2;
}

export class HarmoniaClient {
  private subscriptions = new Map<string, Subscription>();
  private queue?: Queue;
  private sending?: string;
  private connection?: Connection;
  private retry?: ReturnType<typeof setTimeout>;
  private upgrade?: ReturnType<typeof setTimeout>;
  private failures = 0;
  private closed = false;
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
      if (this.closed || this.connection) return;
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
    clearTimeout(this.upgrade);
    connection.close();
    this.sending = undefined;
  }

  // Leave HTTP polling for a WebSocket. One more failure returns to HTTP. An edit that was being
  // sent goes again with the same mutation id, which the server applies once.
  private retryWebSocket(connection: Connection) {
    if (this.connection !== connection) return;
    this.drop(connection);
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
    this.options.onError(error);
  }

  close() {
    this.closed = true;
    clearTimeout(this.retry);
    clearTimeout(this.upgrade);
    this.connection?.close();
    this.connection = undefined;
    this.subscriptions.clear();
    this.queue = undefined;
  }

  private async ensure(scope: Scope) {
    if (this.closed || scope.organizationId !== this.options.owner.organizationId)
      throw new Error("Inactive Harmonia scope");
    const key = scopeKey(scope);
    const current = this.subscriptions.get(key);
    if (current) return current;
    const cache = await this.options.replica.load(this.options.owner, scope);
    if (this.closed) throw new Error("Harmonia closed");
    const sub: Subscription = {
      scope,
      cache,
      id: crypto.randomUUID(),
      listeners: new Set(),
      snapshot: new Map(),
    };
    this.subscriptions.set(key, sub);
    if (this.connection?.ready) this.request(sub);
    return sub;
  }

  private request(sub: Subscription) {
    sub.snapshot.clear();
    this.connection?.send({
      case: "subscribe",
      value: { subscriptionId: sub.id, scope: sub.scope, cursor: sub.cache.cursor },
    });
  }

  private connected(connection: Connection) {
    for (const sub of this.subscriptions.values()) this.request(sub);
    if (this.connection === connection) this.flush();
  }

  private pending(sub: Subscription) {
    return this.queue?.edits.filter((edit) => scopeKey(edit.scope) === scopeKey(sub.scope)) ?? [];
  }

  private publish(sub: Subscription) {
    if (this.closed || !sub.listeners.size) return;
    const pending = this.pending(sub);
    const rows = new Map(sub.cache.rows);
    for (const edit of pending) overlay(rows, edit.mutation);
    for (const listener of sub.listeners) {
      try {
        listener({ rows, pending });
      } catch (error) {
        this.options.onError(error);
      }
    }
  }

  subscribe(scope: Scope, listener: Listener) {
    let active = true;
    const notify: Listener = (view) => {
      if (active) listener(view);
    };
    void this.serial(async () => {
      if (!active || this.closed) return;
      this.queue ??= await this.options.replica.queue(this.options.owner);
      const sub = await this.ensure(scope);
      sub.listeners.add(notify);
      this.publish(sub);
    }).catch(this.options.onError);
    return () => {
      active = false;

      void this.serial(async () => {
        this.subscriptions.get(scopeKey(scope))?.listeners.delete(notify);
        this.prune();
      }).catch(this.options.onError);
    };
  }

  private prune() {
    for (const [key, sub] of this.subscriptions) {
      if (sub.listeners.size || this.pending(sub).length) continue;
      if (this.connection?.ready)
        this.connection.send({ case: "unsubscribe", value: { subscriptionId: sub.id } });
      this.subscriptions.delete(key);
    }
  }

  private async syncScopes() {
    // Only the head can be sent. Do not open every offline file at once.
    const head = this.queue?.edits[0];
    if (head) await this.ensure(head.scope);
    this.prune();
    for (const sub of this.subscriptions.values()) this.publish(sub);
  }

  // Resolves once durable, even offline. Keep the version the editor actually saw.
  saveTranslation(scope: Scope, keyId: string, text: string, baseVersion: bigint) {
    return this.serial(async () => {
      const sub = await this.ensure(scope);
      const edit = saveIntent(scope, keyId, text, baseVersion);
      this.queue = await this.options.replica.enqueue(this.options.owner, edit);
      const head = this.queue.edits[0];
      if (head && !this.subscriptions.has(scopeKey(head.scope))) await this.ensure(head.scope);
      this.publish(sub);
      this.flush();
      return edit.mutation.mutationId;
    });
  }

  private flush() {
    const edit = this.queue?.edits[0];
    if (!edit || this.sending || !this.connection?.ready) return;
    const sub = this.subscriptions.get(scopeKey(edit.scope));
    if (!sub?.cache.cursor) return;
    this.sending = edit.mutation.mutationId;
    this.connection.send({
      case: "push",
      value: { mutations: [{ ...edit.mutation, subscriptionId: sub.id }] },
    });
  }

  private async settle(id: string, version?: bigint, rejection?: Rejected) {
    const edit = this.queue?.edits[0];
    if (!edit || edit.mutation.mutationId !== id) return;
    const sub = this.subscriptions.get(scopeKey(edit.scope));
    if (!sub) return;
    const current = rejection?.current?.entity;
    if (current?.case === "translation") upsert(sub.cache.rows, current.value);
    if (version !== undefined) overlay(sub.cache.rows, edit.mutation, version);
    const { owner, replica } = this.options;
    await replica.store(owner, sub.scope, sub.cache);
    this.queue = await replica.settle(owner, id, version);
    this.sending = undefined;
    if (rejection && !this.closed) this.options.onRejected(edit, rejection);
    await this.syncScopes();
    this.flush();
  }

  private async receive(connection: Connection, { body }: ServerMessage) {
    switch (body.case) {
      case "welcome": {
        if (body.value.protocolVersion !== HARMONIA_PROTOCOL_VERSION)
          throw new Error("Unsupported Harmonia protocol");
        connection.authenticate(body.value.authenticated);
        connection.welcome(Number(body.value.heartbeatInterval?.seconds ?? 0) * 1000);
        this.failures = 0;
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
        if (body.value.retryable) throw body.value;
        this.close();
        this.options.onError(body.value);
        return;
      }
      case "pushResult": {
        for (const result of body.value.results) {
          const outcome = result.outcome;
          if (outcome.case === "applied")
            await this.settle(result.mutationId, outcome.value.version);
          if (outcome.case === "rejected")
            await this.settle(result.mutationId, undefined, outcome.value);
        }
        return;
      }
      case "snapshot":
      case "reset":
      case "delta":
        break;
      default:
        return;
    }
    const sub = Array.from(this.subscriptions.values()).find(
      (item) => item.id === body.value.subscriptionId,
    );
    if (!sub) return;
    if (body.case === "snapshot") {
      for (const { entity } of body.value.records) {
        if (entity.case === "translation") upsert(sub.snapshot, entity.value);
      }
      if (!body.value.complete) return;
      sub.cache = { rows: sub.snapshot, cursor: body.value.cursor };
      sub.snapshot = new Map();
    } else if (body.case === "reset") {
      sub.cache = { cursor: "", rows: new Map() };
      connection.send({ case: "unsubscribe", value: { subscriptionId: sub.id } });
      sub.id = crypto.randomUUID();
      this.request(sub);
    } else {
      if (body.value.cursor === sub.cache.cursor) return;
      applyDelta(sub.cache, body.value);
      const head = this.queue?.edits[0];
      if (head && scopeKey(head.scope) === scopeKey(sub.scope)) {
        const version = confirmedVersion(body.value, head.mutation);
        if (version !== undefined) return this.settle(head.mutation.mutationId, version);
      }
    }
    await this.options.replica.store(this.options.owner, sub.scope, sub.cache);
    this.publish(sub);
    this.flush();
  }
}
