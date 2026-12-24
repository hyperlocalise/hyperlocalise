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
/**
 * Loaded before the web app in the Docker e2e stack (`NODE_OPTIONS` in docker-compose.e2e.yml).
 * On Vercel, a package can ask for the request that is being answered. BotID needs that to say
 * whether a visitor is a bot, and fails without it. This gives it the same from Node's own server.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { Server } from "node:http";

const requests = new AsyncLocalStorage();

globalThis[Symbol.for("@vercel/request-context")] = { get: () => requests.getStore() ?? {} };

const emit = Server.prototype.emit;
Server.prototype.emit = function emitWithRequestContext(event, ...args) {
  if (event !== "request") {
    return emit.call(this, event, ...args);
  }
  const [request] = args;
  const context = {
    // BotID signs in to Vercel with this token. The stand-in does not check it.
    headers: { ...request.headers, "x-vercel-oidc-token": "e2e" },
    url: new URL(request.url, `http://${request.headers.host ?? "localhost"}`).href,
    // BotID can set a cookie with this. The stand-in never asks for one.
    mutateResponseHeadersBeforeFlush: () => {},
  };
  return requests.run(context, () => emit.call(this, event, ...args));
};
