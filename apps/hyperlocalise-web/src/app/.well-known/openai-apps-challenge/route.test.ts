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
import { afterEach, describe, expect, it } from "vite-plus/test";

import { env } from "../../../lib/env";

import { GET } from "./route";

const originalToken = env.OPENAI_APPS_CHALLENGE_TOKEN;

function setToken(value: string | undefined) {
  Object.defineProperty(env, "OPENAI_APPS_CHALLENGE_TOKEN", { configurable: true, value });
}

describe("OpenAI domain challenge", () => {
  afterEach(() => setToken(originalToken));

  it("returns only the token as plain text", async () => {
    setToken("challenge-token");

    const response = GET();

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/plain");
    expect(await response.text()).toBe("challenge-token");
  });

  it("returns 404 when no token is set", () => {
    setToken(undefined);

    expect(GET().status).toBe(404);
  });
});
