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
import { create, fromBinary, toBinary, type MessageInitShape } from "@bufbuild/protobuf";
import { decodeServerMessage, HARMONIA_PROTOCOL_VERSION } from "./codec";
import { ClientKind, HelloSchema } from "./gen/harmonia/v1/connect_pb";
import { ClientMessageSchema, type ServerMessage } from "./gen/harmonia/v1/envelope_pb";
import {
  PullRequestSchema,
  PullResponseSchema,
  PushRequestSchema,
  PushResponseSchema,
} from "./gen/harmonia/v1/http_pb";
import type { Authenticated } from "./gen/harmonia/v1/auth_pb";
import type { Owner } from "./replica";

export type SessionOptions = {
  owner: Owner;
  baseUrl: string;
  version: string;
  kind?: ClientKind;
  // Return the identity associated with this token, including on HTTP fallback.
  session: (refresh: boolean) => Promise<Owner & { token: string }>;
};
type Body = NonNullable<MessageInitShape<typeof ClientMessageSchema>["body"]>;
const TIMEOUT = 15000;
const POLL_INTERVAL = 2000;

export class SessionMismatch extends Error {}

export class Connection {
  private socket?: WebSocket;
  private readonly abort = new AbortController();
  private deadline?: ReturnType<typeof setTimeout>;
  private heartbeat?: ReturnType<typeof setInterval>;
  private renewal?: ReturnType<typeof setTimeout>;
  private requestId = BigInt(0);
  private readonly endpoint: string;
  private readonly polls = new Map<string, ReturnType<typeof setTimeout> | undefined>();
  ready = false;
  /** Whether it polls over HTTP because WebSockets do not get through. */
  isHttp = false;

  constructor(
    private options: SessionOptions,
    private clientId: string,
    private receive: (message: ServerMessage) => Promise<void>,
    private failed: (error: unknown) => void,
  ) {
    this.endpoint = new URL("/v1/harmonia", options.baseUrl).href;
  }

  private async hello(refresh = false) {
    const { userId, organizationId, token } = await this.options.session(refresh);
    const owner = this.options.owner;
    if (!token) throw new Error("Missing Harmonia token");
    if (userId !== owner.userId || organizationId !== owner.organizationId)
      throw new SessionMismatch("Harmonia session mismatch");
    this.abort.signal.throwIfAborted();
    return create(HelloSchema, {
      protocolVersion: HARMONIA_PROTOCOL_VERSION,
      client: {
        clientId: this.clientId,
        kind: this.options.kind ?? ClientKind.WEB,
        version: this.options.version,
      },
      sessionToken: token,
    });
  }

  private watchdog(ms: number) {
    clearTimeout(this.deadline);
    this.deadline = setTimeout(() => this.failed(new Error("Harmonia connection timed out")), ms);
  }

  async open(http: boolean) {
    this.isHttp = http;
    if (http) {
      await this.hello();
      this.ready = true;
      return;
    }
    const socket = new WebSocket(this.endpoint.replace(/^http/, "ws") + "/connect");
    this.socket = socket;
    socket.binaryType = "arraybuffer";
    this.watchdog(TIMEOUT);
    socket.onopen = () => {
      void this.hello()
        .then((value) => this.send({ case: "hello", value }))
        .catch(this.failed);
    };
    socket.onclose = () => this.failed(new Error("Harmonia disconnected"));
    socket.onerror = () => this.failed(new Error("Harmonia socket error"));
    socket.onmessage = (event) => {
      try {
        const message = decodeServerMessage(
          typeof event.data === "string" ? event.data : new Uint8Array(event.data),
        );
        void this.receive(message).catch(this.failed);
      } catch (error) {
        this.failed(error);
      }
    };
  }

  authenticate(auth?: Authenticated) {
    if (!auth || auth.userId !== this.options.owner.userId)
      throw new SessionMismatch("Unexpected Harmonia user");
    clearTimeout(this.renewal);
    if (auth.expiresAt) {
      const remaining = Number(auth.expiresAt.seconds) * 1000 - Date.now();
      const delay = Math.max(1000, remaining - Math.min(30000, remaining / 2));
      this.renewal = setTimeout(() => {
        void this.hello(true)
          .then(({ sessionToken }) => this.send({ case: "authenticate", value: { sessionToken } }))
          .catch(this.failed);
      }, delay);
    }
  }

  welcome(interval: number) {
    this.ready = true;
    clearTimeout(this.deadline);
    this.heartbeat = setInterval(() => {
      if (!this.deadline) this.watchdog(TIMEOUT);
      this.send({ case: "ping", value: { nonce: this.requestId } });
    }, interval || TIMEOUT);
    this.deadline = undefined;
  }

  pong() {
    clearTimeout(this.deadline);
    this.deadline = undefined;
  }

  send(body: Body) {
    if (this.abort.signal.aborted) return;
    if (this.socket) {
      const message = create(ClientMessageSchema, { requestId: ++this.requestId, body });
      try {
        this.socket.send(new Uint8Array(toBinary(ClientMessageSchema, message)));
      } catch (error) {
        this.failed(error);
      }
    } else if (body.case === "subscribe" || body.case === "push") {
      if (body.case === "subscribe") this.polls.set(body.value.subscriptionId ?? "", undefined);
      void this.post(body).catch(this.failed);
    } else if (body.case === "unsubscribe") {
      const id = body.value.subscriptionId ?? "";
      clearTimeout(this.polls.get(id));
      this.polls.delete(id);
    }
  }

  private async post(body: Extract<Body, { case: "subscribe" | "push" }>) {
    const hello = await this.hello();
    const pull = body.case === "subscribe";
    const bytes = pull
      ? toBinary(PullRequestSchema, create(PullRequestSchema, { hello, subscribe: body.value }))
      : toBinary(PushRequestSchema, create(PushRequestSchema, { hello, push: body.value }));
    const response = await fetch(this.endpoint + (pull ? "/pull" : "/push"), {
      method: "POST",
      credentials: "omit",
      redirect: "error",
      headers: { "Content-Type": "application/x-protobuf" },
      body: new Uint8Array(bytes),
      signal: AbortSignal.any([this.abort.signal, AbortSignal.timeout(30000)]),
    });
    const data = new Uint8Array(await response.arrayBuffer());
    // The gateway also returns protobuf errors on non-2xx responses.
    if (pull) {
      const { messages } = fromBinary(PullResponseSchema, data);
      if (!response.ok && !messages.length) throw new Error("Harmonia pull failed");
      for (const message of messages) await this.receive(message);
      const subscribe = body.value;
      const id = subscribe.subscriptionId ?? "";
      if (
        this.abort.signal.aborted ||
        !this.polls.has(id) ||
        messages.some((m) => m.body.case === "reset" || m.body.case === "error")
      )
        return;
      for (const { body: frame } of messages) {
        if (frame.case === "delta" || frame.case === "snapshot")
          subscribe.cursor = frame.value.cursor;
      }
      this.polls.set(
        id,
        setTimeout(() => this.send(body), POLL_INTERVAL),
      );
    } else {
      const { message } = fromBinary(PushResponseSchema, data);
      if (!message) throw new Error("Missing Harmonia push response");
      await this.receive(message);
    }
  }

  close() {
    this.abort.abort();
    clearInterval(this.heartbeat);
    clearTimeout(this.deadline);
    clearTimeout(this.renewal);
    for (const timer of this.polls.values()) clearTimeout(timer);
    if (this.socket) {
      this.socket.onclose = null;
      this.socket.onerror = null;
      this.socket.close();
    }
  }
}
