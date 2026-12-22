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
import { env } from "../../../lib/env";

export const dynamic = "force-dynamic";

/** Proves to OpenAI that we own this domain. The body must be the token and nothing else. */
export function GET() {
  const token = env.OPENAI_APPS_CHALLENGE_TOKEN;
  if (!token) {
    return new Response("Not found", { status: 404 });
  }

  return new Response(token, {
    headers: { "cache-control": "no-store", "content-type": "text/plain; charset=utf-8" },
  });
}
