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
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import type { OwnKeyMachineTranslationProvider } from "@/lib/providers/shared/model-preferences";

import { deeplBaseUrl, OwnKeyEngineClient } from "./own-key-engine-client";

type Answer = { status?: number; body?: unknown; headers?: Record<string, string> };

let server: Server;
let requests: { request: IncomingMessage; body: unknown }[];
let answers: Answer[];
const sleep = vi.fn(async () => undefined);

function client(provider: OwnKeyMachineTranslationProvider) {
  const { port } = server.address() as AddressInfo;
  return new OwnKeyEngineClient({
    provider,
    apiKey: "secret",
    baseUrl: `http://127.0.0.1:${port}`,
    sleep,
  });
}

beforeEach(async () => {
  requests = [];
  answers = [];
  sleep.mockClear();
  server = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    const text = Buffer.concat(chunks).toString("utf8");
    requests.push({ request, body: text ? JSON.parse(text) : null });
    // The last answer repeats.
    const answer = answers.length > 1 ? answers.shift()! : answers[0]!;
    response.writeHead(answer.status ?? 200, {
      "content-type": "application/json",
      ...answer.headers,
    });
    response.end(JSON.stringify(answer.body ?? {}));
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
});
afterEach(() => new Promise((done) => server.close(done)));

const text = { text: "Hello & <b>bye</b>", source: "EN", target: "FR" };

describe("OwnKeyEngineClient", () => {
  it("translates with DeepL", async () => {
    answers = [{ body: { translations: [{ text: "Bonjour" }] } }];
    await expect(client("deepl").translate(text)).resolves.toBe("Bonjour");
    const [{ request, body }] = requests as [(typeof requests)[number]];
    expect([request.method, request.url]).toEqual(["POST", "/v2/translate"]);
    expect(request.headers.authorization).toBe("DeepL-Auth-Key secret");
    expect(body).toEqual({ text: [text.text], source_lang: "EN", target_lang: "FR" });
  });

  it("translates with Google as plain text, with the key out of the address", async () => {
    answers = [{ body: { data: { translations: [{ translatedText: "Bonjour" }] } } }];
    await expect(client("google_translate").translate(text)).resolves.toBe("Bonjour");
    const [{ request, body }] = requests as [(typeof requests)[number]];
    expect(request.url).toBe("/language/translate/v2");
    expect(request.headers["x-goog-api-key"]).toBe("secret");
    expect(body).toEqual({ q: [text.text], source: "EN", target: "FR", format: "text" });
  });

  it.each([
    ["deepl", 403, {}, "mt_auth_failed"],
    ["deepl", 456, {}, "mt_quota_exceeded"],
    [
      "google_translate",
      400,
      { error: { errors: [{ reason: "badRequest" }], details: [{ reason: "API_KEY_INVALID" }] } },
      "mt_auth_failed",
    ],
    [
      "google_translate",
      403,
      { error: { errors: [{ reason: "dailyLimitExceeded" }] } },
      "mt_quota_exceeded",
    ],
  ] as const)("asks %s once when it answers %d %j", async (provider, status, body, code) => {
    answers = [{ status, body }];
    await expect(client(provider).translate(text)).rejects.toMatchObject({ code });
    expect(requests).toHaveLength(1);
  });

  it("asks DeepL for a text's language by having it translated", async () => {
    answers = [{ body: { translations: [{ detected_source_language: "PT", text: "Bye" }] } }];
    await expect(client("deepl").detectLanguage("Tchau")).resolves.toBe("pt");
    expect(requests[0]!.request.url).toBe("/v2/translate");
    expect(requests[0]!.body).toEqual({ text: ["Tchau"], target_lang: "EN-US" });
  });

  it.each([
    ["zh-CN", "zh-CN"],
    ["und", null],
  ])("asks Google for a text's language, which answers %s", async (language, expected) => {
    answers = [{ body: { data: { detections: [[{ language, confidence: 1 }]] } } }];
    await expect(client("google_translate").detectLanguage("再见")).resolves.toBe(expected);
    expect(requests[0]!.request.url).toBe("/language/translate/v2/detect");
    expect(requests[0]!.body).toEqual({ q: ["再见"] });
  });

  it("waits as long as DeepL asks when it is busy, then tries again", async () => {
    answers = [
      { status: 429, headers: { "retry-after": "2" } },
      { status: 529 },
      { body: { translations: [{ text: "Bonjour" }] } },
    ];
    await expect(client("deepl").translate(text)).resolves.toBe("Bonjour");
    expect(sleep).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenNthCalledWith(1, 2_000);
  });

  it("gives up after four busy answers", async () => {
    answers = [{ status: 429 }];
    await expect(client("deepl").translate(text)).rejects.toMatchObject({
      code: "mt_rate_limited",
    });
    expect(requests).toHaveLength(4);
  });

  it("reads each side's languages once an hour, and checks a key every time", async () => {
    answers = [
      {
        body: [
          { lang: "en", usable_as_source: true, usable_as_target: false },
          { lang: "en-US", usable_as_source: false, usable_as_target: true },
        ],
      },
    ];
    const list = { sources: ["en"], targets: ["en-US"] };
    await expect(client("deepl").languages()).resolves.toEqual(list);
    await expect(client("deepl").languages()).resolves.toEqual(list);
    expect(requests).toHaveLength(1);
    expect(requests[0]!.request.url).toBe("/v3/languages?resource=translate_text");

    answers = [{ status: 403 }];
    await expect(client("deepl").checkKey()).rejects.toMatchObject({ code: "mt_auth_failed" });
  });

  it("refuses an answer it can't read", async () => {
    answers = [{ body: { translations: [] } }];
    await expect(client("deepl").translate(text)).rejects.toMatchObject({
      code: "mt_upstream_error",
    });
  });
});

it("sends keys of DeepL's free plan to its own address", () => {
  expect(deeplBaseUrl("abc:fx")).toBe("https://api-free.deepl.com");
  expect(deeplBaseUrl("abc")).toBe("https://api.deepl.com");
});
