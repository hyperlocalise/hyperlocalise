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
import { fromBinary } from "@bufbuild/protobuf";
import type { Page, WebSocketRoute } from "playwright";

import { ClientMessageSchema } from "@/lib/harmonia/gen/harmonia/v1/envelope_pb";
import type { Scope } from "@/lib/harmonia/gen/harmonia/v1/subscribe_pb";

/**
 * Stands between a page and the gateway, so that a step can cut the connection or lose the
 * server's answers. Going offline alone does not close a socket that is already open.
 */
export async function controlConnection(page: Page) {
  const sockets = new Set<WebSocketRoute>();
  const followed: Scope[] = [];
  /** By subscription id, on the newest connection. */
  let following = new Map<string, Scope>();
  let isDown = false;
  let losesAnswers = false;
  await page.routeWebSocket(/\/v1\/harmonia\/connect/, (socket) => {
    if (isDown) {
      void socket.close();
      return;
    }
    const server = socket.connectToServer();
    sockets.add(socket);
    const scopes = new Map<string, Scope>();
    following = scopes;
    socket.onMessage((message) => {
      if (typeof message !== "string") {
        const { body } = fromBinary(ClientMessageSchema, new Uint8Array(message));
        if (body.case === "subscribe" && body.value.scope) {
          followed.push(body.value.scope);
          scopes.set(body.value.subscriptionId, body.value.scope);
        }
        if (body.case === "unsubscribe") scopes.delete(body.value.subscriptionId);
      }
      server.send(message);
    });
    server.onMessage((message) => {
      if (!losesAnswers) socket.send(message);
    });
  });
  const drop = async () => {
    const open = [...sockets];
    sockets.clear();
    await Promise.all(open.map((socket) => socket.close()));
  };
  return {
    /** Everything the page has asked to follow so far, once for each time it asked. */
    followed: followed as readonly Scope[],
    /** What the page follows now. */
    following: () => [...following.values()],
    async down() {
      isDown = true;
      await page.context().setOffline(true);
      await drop();
    },
    async up() {
      isDown = false;
      await page.context().setOffline(false);
    },
    loseAnswers() {
      losesAnswers = true;
    },
    async reconnect() {
      losesAnswers = false;
      await drop();
    },
  };
}
