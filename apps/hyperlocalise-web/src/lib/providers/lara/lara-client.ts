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

import { z } from "zod";

import type { LaraReasoningEffort } from "./lara-engines";
import { LaraError, type LaraErrorCode } from "./lara-error";

/*
 * Lara Translate over REST. The official Node SDK (1.20.0) signs requests the same way, but its
 * translate call can't be cancelled and it skips response lines it can't parse, so a broken answer
 * would look like a missing one. Locales, the request limit and error codes match
 * `internal/mt/lara.go`.
 */

const LARA_BASE_URL = "https://api.laratranslate.com";
const AUTH_PATH = "/v2/auth";
const TRANSLATE_PATH = "/v2/translate";
const LANGUAGES_PATH = "/v2/languages";
/** Lara's limit for a list of texts in one request. */
export const LARA_MAX_TEXTS_PER_REQUEST = 128;
const REQUEST_TIMEOUT_MS = 30_000;
/** Lara says Lara Think can take up to ten times as long. The same limit as `internal/mt/lara.go`. */
const REASONING_TIMEOUT_MS = 80_000;
/** Attempts at one request that is rate limited or fails for a passing reason. */
const MAX_ATTEMPTS = 4;
const FIRST_RETRY_DELAY_MS = 1_000;
const MAX_RETRY_DELAY_MS = 15_000;
/** Renews a token this long before it expires, so it can't expire on its way to Lara. */
const TOKEN_EXPIRY_MARGIN_MS = 30_000;
const LANGUAGES_TTL_MS = 60 * 60 * 1000;

export type LaraClientOptions = {
  accessKeyId: string;
  accessKeySecret: string;
  baseUrl?: string;
  timeoutMs?: number;
  /** Waits between attempts. Tests pass one that returns at once. */
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
};

const authResponseSchema = z.object({ token: z.string().min(1) });
const languagesResponseSchema = z.array(z.string().min(1)).min(1);
const translateResponseSchema = z.object({
  translation: z.array(z.string()),
  warnings: z.object({ reasoning: z.object({ applied: z.boolean() }).nullish() }).nullish(),
});

export class LaraClient {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly sleep: (ms: number, signal?: AbortSignal) => Promise<void>;
  private token: Promise<string> | null = null;
  private languageList: { codes: Promise<string[]>; expiresAt: number } | null = null;

  constructor(private readonly options: LaraClientOptions) {
    this.baseUrl = (options.baseUrl ?? LARA_BASE_URL).replace(/\/+$/, "");
    this.timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;
    this.sleep = options.sleep ?? abortableSleep;
  }

  /**
   * Translates texts in order. Every request is sent without a trace and with the account's
   * memories and glossaries off: all workspaces share the managed account, and Lara applies every
   * memory in it to a request that names none.
   *
   * With `reasoningEffort` it uses Lara Think, and throws when Lara could not reason: Lara then
   * answers with a standard translation and only a warning.
   */
  async translate(input: {
    texts: string[];
    source: string;
    target: string;
    reasoningEffort?: LaraReasoningEffort | null;
    signal?: AbortSignal;
  }): Promise<string[]> {
    const { reasoningEffort } = input;
    const timeoutMs = reasoningEffort
      ? (this.options.timeoutMs ?? REASONING_TIMEOUT_MS)
      : this.timeoutMs;
    const translations: string[] = [];
    for (let start = 0; start < input.texts.length; start += LARA_MAX_TEXTS_PER_REQUEST) {
      const texts = input.texts.slice(start, start + LARA_MAX_TEXTS_PER_REQUEST);
      const body = await this.request(
        "POST",
        TRANSLATE_PATH,
        {
          q: texts,
          source: input.source,
          target: input.target,
          strict_languages: false,
          adapt_to: [],
          glossaries: [],
          timeout: timeoutMs,
          // The effort is always sent: Lara's own default is high, its most expensive.
          ...(reasoningEffort ? { reasoning: true, effort: reasoningEffort } : {}),
        },
        { "X-No-Trace": "true" },
        input.signal,
        timeoutMs,
      );
      const parsed = translateResponseSchema.safeParse(body);
      if (!parsed.success || parsed.data.translation.length !== texts.length) {
        throw new LaraError("mt_upstream_error", "Lara did not return one translation per text");
      }
      if (reasoningEffort && parsed.data.warnings?.reasoning?.applied === false) {
        throw new LaraError("mt_upstream_error", "Lara Think returned a standard translation");
      }
      translations.push(...parsed.data.translation);
    }
    return translations;
  }

  /** The language codes Lara translates, such as `fr-FR`, kept for an hour. */
  async languages(): Promise<string[]> {
    if (!this.languageList || this.languageList.expiresAt <= Date.now()) {
      const codes = this.request("GET", LANGUAGES_PATH).then((body) => {
        const parsed = languagesResponseSchema.safeParse(body);
        if (!parsed.success) {
          throw new LaraError("mt_upstream_error", "Lara returned no language list");
        }
        return parsed.data;
      });
      const entry = { codes, expiresAt: Date.now() + LANGUAGES_TTL_MS };
      this.languageList = entry;
      codes.catch(() => {
        if (this.languageList === entry) this.languageList = null;
      });
    }
    return this.languageList.codes;
  }

  private async request(
    method: "GET" | "POST",
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
    signal?: AbortSignal,
    timeoutMs?: number,
  ): Promise<unknown> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await this.requestOnce(method, path, body, headers, signal, timeoutMs);
      } catch (error) {
        signal?.throwIfAborted();
        if (attempt >= MAX_ATTEMPTS || !isPassingFailure(error)) throw error;
        await this.sleep(retryDelayMs(attempt, error.retryAfterMs), signal);
      }
    }
  }

  /** One attempt, signed in. A subclass uses it for calls that cost too much to repeat unasked. */
  protected async requestOnce(
    method: "GET" | "POST",
    path: string,
    body: unknown,
    headers: Record<string, string>,
    signal?: AbortSignal,
    timeoutMs?: number,
  ): Promise<unknown> {
    const send = async (token: string) =>
      this.send(
        method,
        path,
        {
          Authorization: `Bearer ${token}`,
          "X-Lara-Date": new Date().toUTCString(),
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
          ...headers,
        },
        body === undefined ? undefined : JSON.stringify(body),
        signal,
        timeoutMs,
      );
    const token = await this.accessToken();
    try {
      return await send(token);
    } catch (error) {
      // Lara can end a token early. A second refusal is about the key itself.
      if (!(error instanceof LaraError) || error.statusCode !== 401) throw error;
      return send(await this.accessToken(token));
    }
  }

  /** A token for our access key, shared by concurrent calls. `refused` is one Lara turned down. */
  private async accessToken(refused?: string): Promise<string> {
    const current = this.token;
    if (current) {
      const token = await current;
      if (token !== refused && !expiresSoon(token)) return token;
    }
    // Another call may have started a new sign-in while this one waited.
    if (!this.token || this.token === current) {
      const next = this.authenticate();
      this.token = next;
      next.catch(() => {
        if (this.token === next) this.token = null;
      });
    }
    return this.token;
  }

  private async authenticate(): Promise<string> {
    const body = JSON.stringify({ id: this.options.accessKeyId });
    const contentType = "application/json";
    const contentMd5 = createHash("md5").update(body).digest("base64");
    const date = new Date().toUTCString();
    const signature = createHmac("sha256", this.options.accessKeySecret)
      .update(["POST", AUTH_PATH, contentMd5, contentType, date].join("\n"))
      .digest("base64");
    const answer = await this.send(
      "POST",
      AUTH_PATH,
      {
        Authorization: `Lara:${signature}`,
        "Content-MD5": contentMd5,
        "Content-Type": contentType,
        "X-Lara-Date": date,
      },
      body,
    );
    const parsed = authResponseSchema.safeParse(answer);
    if (!parsed.success) throw new LaraError("mt_upstream_error", "Lara returned no access token");
    return parsed.data.token;
  }

  private async send(
    method: "GET" | "POST",
    path: string,
    headers: Record<string, string>,
    body?: string,
    signal?: AbortSignal,
    timeoutMs = this.timeoutMs,
  ): Promise<unknown> {
    const timeout = AbortSignal.timeout(timeoutMs);
    let status: number;
    let retryAfter: string | null;
    let text: string;
    try {
      const response = await fetch(`${this.baseUrl}${path}`, {
        method,
        headers,
        ...(body === undefined ? {} : { body }),
        redirect: "error",
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
      status = response.status;
      retryAfter = response.headers.get("retry-after");
      text = await response.text();
    } catch {
      signal?.throwIfAborted();
      if (timeout.aborted) throw new LaraError("mt_timeout", "Lara took too long to answer");
      throw new LaraError("mt_upstream_unavailable", "could not reach Lara");
    }
    if (status < 200 || status >= 300) throw httpError(status, retryAfter);
    return lastAnswer(text);
  }
}

/**
 * Lara streams a translation as JSON lines, each replacing the one before. A line can be wrapped
 * as `{ status, data }`, and its status can report a failure after the response began with 200.
 */
function lastAnswer(text: string): unknown {
  let answer: unknown;
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      throw new LaraError("mt_upstream_error", "Lara returned an unreadable answer");
    }
    answer = parsed;
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) continue;
    const { status, data } = parsed as { status?: unknown; data?: unknown };
    if (typeof status === "number" && (status < 200 || status >= 300)) {
      throw httpError(status, null);
    }
    answer = data ?? parsed;
  }
  return answer;
}

function httpError(statusCode: number, retryAfter: string | null): LaraError {
  const code: LaraErrorCode =
    statusCode === 401 || statusCode === 403
      ? "mt_auth_failed"
      : statusCode === 429
        ? "mt_rate_limited"
        : statusCode === 408 || statusCode === 504
          ? "mt_timeout"
          : statusCode >= 500
            ? "mt_upstream_unavailable"
            : "mt_upstream_error";
  const seconds = retryAfter?.trim() ? Number(retryAfter) : Number.NaN;
  return new LaraError(code, `Lara answered with status ${statusCode}`, {
    statusCode,
    ...(seconds >= 0 ? { retryAfterMs: seconds * 1000 } : {}),
  });
}

function isPassingFailure(error: unknown): error is LaraError {
  return (
    error instanceof LaraError &&
    (error.code === "mt_rate_limited" || error.code === "mt_upstream_unavailable")
  );
}

/** Doubles with each attempt, with jitter so calls that were limited together don't return together. */
function retryDelayMs(attempt: number, retryAfterMs = 0): number {
  const backoff = FIRST_RETRY_DELAY_MS * 2 ** (attempt - 1) * (0.5 + Math.random());
  return Math.min(MAX_RETRY_DELAY_MS, Math.max(retryAfterMs, backoff));
}

function abortableSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/** Whether a JWT is at its end. One we can't read is used until Lara refuses it. */
function expiresSoon(token: string): boolean {
  try {
    const payload: unknown = JSON.parse(
      Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8"),
    );
    const { exp } = payload as { exp?: unknown };
    return typeof exp === "number" && exp * 1000 <= Date.now() + TOKEN_EXPIRY_MARGIN_MS;
  } catch {
    return false;
  }
}
