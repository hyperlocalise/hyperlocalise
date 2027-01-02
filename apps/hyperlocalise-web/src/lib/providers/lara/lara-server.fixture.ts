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
import { createHash, createHmac } from "node:crypto";
import { createServer, type IncomingHttpHeaders, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export type LaraTranslateBody = {
  q: string[];
  source: string;
  target: string;
  strict_languages: boolean;
  adapt_to?: string[];
  glossaries?: string[];
  reasoning?: boolean;
  effort?: string;
  timeout: number;
};

const KEY = { accessKeyId: "key-id", accessKeySecret: "key-secret" };

function jwt(name: string, expiresInSeconds: number) {
  const payload = { name, exp: Math.floor(Date.now() / 1000) + expiresInSeconds };
  return `header.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.signature`;
}

/**
 * A stand-in for Lara's API: it checks the access key's signature as the official SDK makes it, and
 * streams translations as JSON lines. By default a text comes back as `text [target]`.
 */
export async function startLaraServer() {
  const state = {
    /** Lara refuses the access key. */
    refuseKey: false,
    tokenLifetimeSeconds: 3600,
    signIns: 0,
    languageReads: 0,
    languages: ["en-US", "de-DE", "fr-FR", "ja-JP", "zh-CN", "zh-TW"],
    requests: [] as Array<{ body: LaraTranslateBody; headers: IncomingHttpHeaders }>,
    /** Answers a translate request itself; return false for the default answer. */
    translate: (_body: LaraTranslateBody, _response: ServerResponse): boolean => false,
    /** Answers a call to any other path; undefined goes on to the translate answer. */
    answerPath: (_url: URL, _body: unknown): unknown => undefined,
    /** Ends every token given out so far, as Lara can before it expires. */
    endTokens: () => tokens.clear(),
  };
  const tokens = new Set<string>();

  const server = createServer(async (request, response) => {
    let raw = "";
    for await (const chunk of request) raw += chunk;
    const answer = (status: number, body: unknown) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    if (request.url === "/v2/auth") {
      state.signIns += 1;
      const md5 = createHash("md5").update(raw).digest("base64");
      const signature = createHmac("sha256", KEY.accessKeySecret)
        .update(
          `POST\n/v2/auth\n${md5}\napplication/json\n${String(request.headers["x-lara-date"])}`,
        )
        .digest("base64");
      const known =
        !state.refuseKey &&
        request.headers.authorization === `Lara:${signature}` &&
        request.headers["content-md5"] === md5 &&
        raw === JSON.stringify({ id: KEY.accessKeyId });
      if (!known) return answer(401, { type: "AuthenticationError", message: "bad key" });
      const token = jwt(`token-${state.signIns}`, state.tokenLifetimeSeconds);
      tokens.add(token);
      return answer(200, { token });
    }
    if (!tokens.has(request.headers.authorization?.replace("Bearer ", "") ?? "")) {
      return answer(401, { type: "AuthenticationError", message: "token ended" });
    }
    if (request.url === "/v2/languages") {
      state.languageReads += 1;
      return answer(200, state.languages);
    }
    const other = state.answerPath(new URL(request.url ?? "/", "http://lara"), JSON.parse(raw));
    if (other !== undefined) return answer(200, other);
    const body = JSON.parse(raw) as LaraTranslateBody;
    state.requests.push({ body, headers: request.headers });
    if (state.translate(body, response)) return;
    writeTranslations(
      response,
      body.q.map((text) => `${text} [${body.target}]`),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));

  return Object.assign(state, {
    options: { ...KEY, baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}` },
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  });
}

/** Streams an unfinished answer, then the final one, as Lara does. */
export function writeTranslations(response: ServerResponse, translation: string[]) {
  response.writeHead(200, { "content-type": "application/x-ndjson" });
  response.write(`${JSON.stringify({ content_type: "text/plain", translation: [] })}\n`);
  response.end(`${JSON.stringify({ content_type: "text/plain", translation })}\n`);
}

/** What Lara Think sends when it could not reason: a standard translation with a warning. */
export function writeReasoningFallback(response: ServerResponse, translation: string[]): true {
  response.writeHead(200, { "content-type": "application/x-ndjson" });
  const reasoning = { applied: false, error: { status_code: 503, message: "busy" } };
  response.end(
    `${JSON.stringify({ content_type: "text/plain", translation, warnings: { reasoning } })}\n`,
  );
  return true;
}

export function writeLaraError(
  response: ServerResponse,
  status: number,
  headers: Record<string, string> = {},
): true {
  response.writeHead(status, { "content-type": "application/json", ...headers });
  response.end(JSON.stringify({ type: "Error", message: "quotes the secret source text" }));
  return true;
}
