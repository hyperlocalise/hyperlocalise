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
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { LaraClient, type LaraClientOptions } from "./lara-client";
import {
  startLaraServer,
  writeLaraError,
  writeTranslations,
  writeReasoningFallback,
} from "./lara-server.fixture";

let server: Awaited<ReturnType<typeof startLaraServer>>;
const sleep = vi.fn(async (_ms: number) => undefined);

function client(options: Partial<LaraClientOptions> = {}) {
  return new LaraClient({ ...server.options, sleep, ...options });
}
const french = { source: "en-US", target: "fr-FR" };

beforeEach(async () => {
  sleep.mockClear();
  server = await startLaraServer();
});
afterEach(() => server.close());

describe("LaraClient", () => {
  it("translates without a trace and with memories and glossaries off", async () => {
    const texts = ["Hello", "World"];
    await expect(client().translate({ texts, ...french })).resolves.toEqual([
      "Hello [fr-FR]",
      "World [fr-FR]",
    ]);
    expect(server.requests).toHaveLength(1);
    expect(server.requests[0]!.headers["x-no-trace"]).toBe("true");
    expect(server.requests[0]!.body).toMatchObject({
      q: texts,
      source: "en-US",
      target: "fr-FR",
      strict_languages: false,
      adapt_to: [],
      glossaries: [],
    });
  });

  it("asks for reasoning, with its effort and more time, only for Lara Think", async () => {
    const lara = new LaraClient(server.options);
    const request = { texts: ["a"], source: "en-US", target: "fr-FR" };
    await lara.translate(request);
    await lara.translate({ ...request, reasoningEffort: "low" });

    const [standard, think] = server.requests.map(({ body }) => body);
    expect(standard).not.toHaveProperty("reasoning");
    expect(standard).not.toHaveProperty("effort");
    expect(think).toMatchObject({ reasoning: true, effort: "low", adapt_to: [], glossaries: [] });
    expect(think!.timeout).toBeGreaterThan(standard!.timeout);
  });

  it("refuses the standard translation Lara sends when it could not reason", async () => {
    server.translate = (body, response) => writeReasoningFallback(response, body.q);
    const lara = new LaraClient(server.options);
    await expect(
      lara.translate({ texts: ["a"], source: "en-US", target: "fr-FR", reasoningEffort: "low" }),
    ).rejects.toMatchObject({ code: "mt_upstream_error" });
    expect(server.requests).toHaveLength(1);
  });

  it("sends at most 128 texts per request and keeps their order", async () => {
    const texts = Array.from({ length: 130 }, (_, index) => `text ${index}`);
    const translations = await client().translate({ texts, ...french });
    expect(translations).toEqual(texts.map((text) => `${text} [fr-FR]`));
    expect(server.requests.map(({ body }) => body.q.length)).toEqual([128, 2]);
  });

  it("signs in once for concurrent calls, and again before the token expires", async () => {
    const lara = client();
    await Promise.all(["a", "b", "c"].map((text) => lara.translate({ texts: [text], ...french })));
    expect(server.signIns).toBe(1);

    server.tokenLifetimeSeconds = 5;
    const shortLived = client();
    await shortLived.translate({ texts: ["a"], ...french });
    await shortLived.translate({ texts: ["b"], ...french });
    expect(server.signIns).toBe(3);
  });

  it("signs in again when Lara ends a token early", async () => {
    const lara = client();
    await lara.translate({ texts: ["a"], ...french });
    server.endTokens();
    await expect(
      Promise.all(["b", "c"].map((text) => lara.translate({ texts: [text], ...french }))),
    ).resolves.toEqual([["b [fr-FR]"], ["c [fr-FR]"]]);
    expect(server.signIns).toBe(2);
  });

  it("reports a refused key at once, and recovers when the key works again", async () => {
    server.refuseKey = true;
    const lara = client();
    await expect(lara.translate({ texts: ["a"], ...french })).rejects.toMatchObject({
      code: "mt_auth_failed",
      statusCode: 401,
    });
    expect(server.signIns).toBe(1);
    server.refuseKey = false;
    await expect(lara.translate({ texts: ["a"], ...french })).resolves.toEqual(["a [fr-FR]"]);
  });

  it("waits as long as Lara asks when rate limited, then tries again", async () => {
    server.translate = (_body, response) =>
      server.requests.length === 1 && writeLaraError(response, 429, { "retry-after": "7" });
    await expect(client().translate({ texts: ["a"], ...french })).resolves.toEqual(["a [fr-FR]"]);
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([7000]);
  });

  it("gives up on a rate limit after four attempts, without Lara's message", async () => {
    server.translate = (_body, response) => writeLaraError(response, 429);
    const error = await client()
      .translate({ texts: ["a"], ...french })
      .catch((reason: unknown) => reason);
    expect(error).toMatchObject({ code: "mt_rate_limited", statusCode: 429 });
    expect(String(error)).not.toContain("secret source text");
    expect(server.requests).toHaveLength(4);
  });

  it("does not repeat a request Lara rejects", async () => {
    server.translate = (_body, response) => writeLaraError(response, 400);
    await expect(client().translate({ texts: ["a"], ...french })).rejects.toMatchObject({
      code: "mt_upstream_error",
      statusCode: 400,
    });
    expect(server.requests).toHaveLength(1);
  });

  it("reads a failure reported inside a stream that began with 200", async () => {
    server.translate = (_body, response) => {
      response.writeHead(200, { "content-type": "application/x-ndjson" });
      response.end(`${JSON.stringify({ status: 503, data: { type: "Unavailable" } })}\n`);
      return true;
    };
    await expect(client().translate({ texts: ["a"], ...french })).rejects.toMatchObject({
      code: "mt_upstream_unavailable",
      statusCode: 503,
    });
  });

  it("refuses an answer with a translation missing", async () => {
    server.translate = (_body, response) => {
      writeTranslations(response, ["only one"]);
      return true;
    };
    await expect(client().translate({ texts: ["a", "b"], ...french })).rejects.toMatchObject({
      code: "mt_upstream_error",
    });
  });

  it("times out once, and stops when the caller cancels", async () => {
    server.translate = () => true;
    await expect(
      client({ timeoutMs: 50 }).translate({ texts: ["a"], ...french }),
    ).rejects.toMatchObject({ code: "mt_timeout" });
    expect(server.requests).toHaveLength(1);

    const controller = new AbortController();
    const call = client().translate({ texts: ["a"], ...french, signal: controller.signal });
    await vi.waitFor(() => expect(server.requests).toHaveLength(2));
    controller.abort(new Error("cancelled"));
    await expect(call).rejects.toThrow("cancelled");
  });

  it("reports an unreachable Lara", async () => {
    const lara = client({ baseUrl: "http://127.0.0.1:1" });
    await expect(lara.translate({ texts: ["a"], ...french })).rejects.toMatchObject({
      code: "mt_upstream_unavailable",
    });
    expect(sleep).toHaveBeenCalledTimes(3);
  });

  it("reads the language list once", async () => {
    const lara = client();
    await expect(Promise.all([lara.languages(), lara.languages()])).resolves.toEqual([
      server.languages,
      server.languages,
    ]);
    expect(server.languageReads).toBe(1);
  });
});
