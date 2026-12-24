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
import type { Page, WebSocketRoute } from "playwright";

/**
 * Stands between a page and the gateway, so that a step can cut the connection or lose the
 * server's answers. Going offline alone does not close a socket that is already open.
 */
export async function controlConnection(page: Page) {
  const sockets = new Set<WebSocketRoute>();
  let isDown = false;
  let losesAnswers = false;
  await page.routeWebSocket(/\/v1\/harmonia\/connect/, (socket) => {
    if (isDown) {
      void socket.close();
      return;
    }
    const server = socket.connectToServer();
    sockets.add(socket);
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
