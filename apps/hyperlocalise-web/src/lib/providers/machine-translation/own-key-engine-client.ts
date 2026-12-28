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
import { z } from "zod";

import type { OwnKeyMachineTranslationProvider } from "@/lib/providers/shared/model-preferences";

import {
  MachineTranslationError,
  type MachineTranslationErrorCode,
} from "./machine-translation-error";
import type { EngineLanguages } from "./own-key-engine-languages";

/*
 * DeepL and Google Cloud Translation (Basic) with a workspace's own key. The addresses, request
 * fields and error codes match `internal/mt/deepl.go` and `internal/mt/google.go`.
 */

const DEEPL_PRO_BASE_URL = "https://api.deepl.com";
const DEEPL_FREE_BASE_URL = "https://api-free.deepl.com";
const GOOGLE_BASE_URL = "https://translation.googleapis.com";
/** DeepL's answer when the plan's characters, or a limit set on the key, are used up. */
const DEEPL_QUOTA_EXCEEDED_STATUS = 456;
/** DeepL's second way to say that there were too many requests. */
const DEEPL_BUSY_STATUS = 529;
const REQUEST_TIMEOUT_MS = 30_000;
/** Attempts at one request that is rate limited or fails for a passing reason. */
const MAX_ATTEMPTS = 4;
const FIRST_RETRY_DELAY_MS = 1_000;
const MAX_RETRY_DELAY_MS = 15_000;
const LANGUAGES_TTL_MS = 60 * 60 * 1000;

/** DeepL gives the keys of its free plan this ending and serves them from another address. */
export function deeplBaseUrl(apiKey: string): string {
  return apiKey.trim().endsWith(":fx") ? DEEPL_FREE_BASE_URL : DEEPL_PRO_BASE_URL;
}

const deeplTranslationsSchema = z.object({
  translations: z.array(z.object({ text: z.string() })).length(1),
});
const deeplDetectionSchema = z.object({
  translations: z.array(z.object({ detected_source_language: z.string().min(1) })).length(1),
});
const deeplLanguagesSchema = z
  .array(
    z.object({
      lang: z.string().min(1),
      usable_as_source: z.boolean(),
      usable_as_target: z.boolean(),
    }),
  )
  .min(1);
const googleTranslationsSchema = z.object({
  data: z.object({ translations: z.array(z.object({ translatedText: z.string() })).length(1) }),
});
const googleDetectionsSchema = z.object({
  data: z.object({
    detections: z.array(z.array(z.object({ language: z.string().min(1) })).min(1)).length(1),
  }),
});
const googleLanguagesSchema = z.object({
  data: z.object({ languages: z.array(z.object({ language: z.string().min(1) })).min(1) }),
});
const googleErrorSchema = z.object({
  error: z.object({ errors: z.array(z.object({ reason: z.string() })).min(1) }),
});

/** Google's reasons for a refused request that say more than its status does. */
const GOOGLE_REASON_CODES: Record<string, MachineTranslationErrorCode> = {
  badRequest: "mt_upstream_error",
  keyInvalid: "mt_auth_failed",
  dailyLimitExceeded: "mt_quota_exceeded",
  rateLimitExceeded: "mt_rate_limited",
  userRateLimitExceeded: "mt_rate_limited",
};
/** Google Cloud's newer APIs answer a bad key with 400 and this in the body, without a reason. */
const GOOGLE_BAD_KEY_MARKER = "API_KEY_INVALID";

/** Google's answer for a text whose language it can't tell. */
const GOOGLE_UNKNOWN_LANGUAGE = "und";

type OwnKeyEngineClientOptions = {
  provider: OwnKeyMachineTranslationProvider;
  apiKey: string;
  baseUrl?: string;
  timeoutMs?: number;
  /** Waits between attempts. Tests pass one that returns at once. */
  sleep?: (ms: number) => Promise<void>;
};

/** An engine's languages are the same for every key, so all workspaces share the list. */
const languageLists = new Map<string, { list: EngineLanguages; expiresAt: number }>();

export class OwnKeyEngineClient {
  readonly provider: OwnKeyMachineTranslationProvider;
  private readonly baseUrl: string;

  constructor(private readonly options: OwnKeyEngineClientOptions) {
    this.provider = options.provider;
    this.baseUrl =
      options.baseUrl ??
      (options.provider === "deepl" ? deeplBaseUrl(options.apiKey) : GOOGLE_BASE_URL);
  }

  async translate(input: { text: string; source: string; target: string }): Promise<string> {
    if (this.provider === "deepl") {
      const body = await this.request("POST", "/v2/translate", {
        text: [input.text],
        source_lang: input.source,
        target_lang: input.target,
      });
      return this.parse(deeplTranslationsSchema, body).translations[0]!.text;
    }
    const body = await this.request("POST", "/language/translate/v2", {
      q: [input.text],
      source: input.source,
      target: input.target,
      format: "text",
    });
    return this.parse(googleTranslationsSchema, body).data.translations[0]!.translatedText;
  }

  /**
   * The language of a text as a locale, or null when the engine can't tell. DeepL has no call for
   * it, but names the language of a text that it translates. Both bill the text's characters.
   */
  async detectLanguage(text: string): Promise<string | null> {
    if (this.provider === "deepl") {
      const body = await this.request("POST", "/v2/translate", {
        text: [text],
        target_lang: "EN-US",
      });
      const [detected] = this.parse(deeplDetectionSchema, body).translations;
      return detected!.detected_source_language.toLowerCase();
    }
    const body = await this.request("POST", "/language/translate/v2/detect", { q: [text] });
    const { language } = this.parse(googleDetectionsSchema, body).data.detections[0]![0]!;
    return language === GOOGLE_UNKNOWN_LANGUAGE ? null : language;
  }

  /** The languages the engine translates, kept for an hour. */
  async languages(): Promise<EngineLanguages> {
    const kept = languageLists.get(this.baseUrl);
    if (kept && kept.expiresAt > Date.now()) return kept.list;
    return this.readLanguages();
  }

  /** Throws when the engine refuses the key. It translates nothing, so the check is free. */
  async checkKey(): Promise<void> {
    await this.readLanguages();
  }

  private async readLanguages(): Promise<EngineLanguages> {
    let list: EngineLanguages;
    if (this.provider === "deepl") {
      const body = await this.request("GET", "/v3/languages?resource=translate_text");
      const languages = this.parse(deeplLanguagesSchema, body);
      list = {
        sources: languages.filter((item) => item.usable_as_source).map((item) => item.lang),
        targets: languages.filter((item) => item.usable_as_target).map((item) => item.lang),
      };
    } else {
      const body = await this.request("GET", "/language/translate/v2/languages");
      const codes = this.parse(googleLanguagesSchema, body).data.languages.map(
        (item) => item.language,
      );
      list = { sources: codes, targets: codes };
    }
    languageLists.set(this.baseUrl, { list, expiresAt: Date.now() + LANGUAGES_TTL_MS });
    return list;
  }

  private parse<T>(schema: z.ZodType<T>, body: unknown): T {
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      throw new MachineTranslationError("mt_upstream_error", "the engine's answer was not usable");
    }
    return parsed.data;
  }

  private async request(method: "GET" | "POST", path: string, body?: unknown): Promise<unknown> {
    const sleep = this.options.sleep ?? ((ms) => new Promise((done) => setTimeout(done, ms)));
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await this.send(method, path, body);
      } catch (error) {
        if (attempt >= MAX_ATTEMPTS || !isPassingFailure(error)) throw error;
        await sleep(retryDelayMs(attempt, error.retryAfterMs));
      }
    }
  }

  private async send(method: "GET" | "POST", path: string, body: unknown): Promise<unknown> {
    const timeout = AbortSignal.timeout(this.options.timeoutMs ?? REQUEST_TIMEOUT_MS);
    let response: Response;
    let text: string;
    try {
      response = await fetch(`${this.baseUrl}${path}`, {
        method,
        headers: {
          // Never in the address, where logs could keep it.
          ...(this.provider === "deepl"
            ? { Authorization: `DeepL-Auth-Key ${this.options.apiKey}` }
            : { "X-Goog-Api-Key": this.options.apiKey }),
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        redirect: "error",
        signal: timeout,
      });
      text = await response.text();
    } catch {
      throw timeout.aborted
        ? new MachineTranslationError("mt_timeout", "the engine took too long to answer")
        : new MachineTranslationError("mt_upstream_unavailable", "could not reach the engine");
    }
    if (!response.ok) {
      const seconds = Number(response.headers.get("retry-after") ?? Number.NaN);
      throw new MachineTranslationError(
        this.errorCode(response.status, text),
        `the engine answered with status ${response.status}`,
        {
          statusCode: response.status,
          ...(seconds >= 0 ? { retryAfterMs: seconds * 1000 } : {}),
        },
      );
    }
    return parseJson(text);
  }

  private errorCode(status: number, text: string): MachineTranslationErrorCode {
    if (this.provider === "google_translate") {
      if (text.includes(GOOGLE_BAD_KEY_MARKER)) return "mt_auth_failed";
      const parsed = googleErrorSchema.safeParse(parseJson(text));
      const code = parsed.success && GOOGLE_REASON_CODES[parsed.data.error.errors[0]!.reason];
      if (code) return code;
    } else {
      if (status === DEEPL_QUOTA_EXCEEDED_STATUS) return "mt_quota_exceeded";
      if (status === DEEPL_BUSY_STATUS) return "mt_rate_limited";
    }
    if (status === 401 || status === 403) return "mt_auth_failed";
    if (status === 429) return "mt_rate_limited";
    if (status === 408) return "mt_timeout";
    return status >= 500 ? "mt_upstream_unavailable" : "mt_upstream_error";
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function isPassingFailure(error: unknown): error is MachineTranslationError {
  return (
    error instanceof MachineTranslationError &&
    (error.code === "mt_rate_limited" || error.code === "mt_upstream_unavailable")
  );
}

/** Doubles with each attempt, with jitter so calls limited together don't return together. */
function retryDelayMs(attempt: number, retryAfterMs = 0): number {
  const backoff = FIRST_RETRY_DELAY_MS * 2 ** (attempt - 1) * (0.5 + Math.random());
  return Math.min(MAX_RETRY_DELAY_MS, Math.max(retryAfterMs, backoff));
}
