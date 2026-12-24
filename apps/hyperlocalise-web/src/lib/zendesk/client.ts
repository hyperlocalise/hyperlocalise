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
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";

import {
  ZENDESK_ARTICLES_PAGE_SIZE,
  ZENDESK_LIST_PAGE_SIZE,
  ZENDESK_MAX_RATE_LIMIT_RETRIES,
  ZENDESK_MAX_RATE_LIMIT_WAIT_SECONDS,
  ZENDESK_OAUTH_SCOPE,
  ZENDESK_RATE_LIMIT_BASE_DELAY_MS,
  type ZendeskItemKind,
} from "./constants";
import type {
  ZendeskClientError,
  ZendeskClientErrorCode,
  ZendeskItem,
  ZendeskLocales,
  ZendeskPage,
  ZendeskTranslation,
} from "./types";
import { zendeskBaseUrl } from "./zendesk-subdomain";

const COLLECTIONS: Record<ZendeskItemKind, string> = {
  article: "articles",
  section: "sections",
  category: "categories",
};

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function records(value: unknown): JsonRecord[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

function readText(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function readId(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return typeof value === "string" && value ? value : null;
}

function parseTranslation(raw: JsonRecord): ZendeskTranslation {
  return {
    locale: readText(raw.locale),
    title: readText(raw.title),
    body: readText(raw.body),
    draft: raw.draft === true,
    outdated: raw.outdated === true,
  };
}

function parseItem(kind: ZendeskItemKind, raw: JsonRecord): ZendeskItem | null {
  const id = readId(raw.id);
  if (!id) {
    return null;
  }
  return {
    kind,
    id,
    sourceLocale: readText(raw.source_locale),
    parentId: readId(kind === "article" ? raw.section_id : raw.category_id),
    parentSectionId: readId(raw.parent_section_id),
    title: readText(raw.title) || readText(raw.name),
    draft: raw.draft === true,
    translations: Array.isArray(raw.translations)
      ? records(raw.translations).map(parseTranslation)
      : null,
  };
}

function nextCursor(body: JsonRecord): string | null {
  const meta = isRecord(body.meta) ? body.meta : {};
  return meta.has_more === true && typeof meta.after_cursor === "string" ? meta.after_cursor : null;
}

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(signal.reason);
      },
      { once: true },
    );
  });
}

/** How long to wait after a 429, or null when Zendesk asks for longer than a run should hold on. */
function retryAfterMs(header: string | null, attempt: number): number | null {
  const seconds = header ? Number.parseFloat(header) : Number.NaN;
  if (Number.isFinite(seconds) && seconds >= 0) {
    return seconds > ZENDESK_MAX_RATE_LIMIT_WAIT_SECONDS ? null : seconds * 1000;
  }
  return ZENDESK_RATE_LIMIT_BASE_DELAY_MS * 2 ** attempt;
}

function errorCodeFor(status: number): ZendeskClientErrorCode {
  // A subdomain nobody uses is redirected to Zendesk's website.
  if (status >= 300 && status < 400) {
    return "zendesk_account_not_found";
  }
  if (status === 401) {
    return "zendesk_invalid_credentials";
  }
  return status === 403 ? "zendesk_access_denied" : "zendesk_request_failed";
}

function readErrorMessage(body: unknown, fallback: string): string {
  if (isRecord(body)) {
    for (const value of [body.error_description, body.description, body.message, body.error]) {
      if (typeof value === "string" && value.trim()) {
        return value;
      }
      if (isRecord(value) && typeof value.message === "string" && value.message.trim()) {
        return value.message;
      }
    }
  }
  return fallback;
}

type FetchOutcome = { status: number; body: unknown };

/**
 * Help Center API client. Signs in with the customer's own OAuth client (client credentials grant),
 * since Zendesk is switching API tokens off.
 */
export class ZendeskHelpCenterClient {
  private accessToken: Promise<Result<string, ZendeskClientError>> | null = null;
  private readonly fetchImpl: typeof fetch;
  private readonly sleep: (ms: number, signal?: AbortSignal) => Promise<void>;

  constructor(
    private readonly input: {
      subdomain: string;
      helpCenterSubdomain: string;
      clientId: string;
      clientSecret: string;
      signal?: AbortSignal;
      fetchImpl?: typeof fetch;
      sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
    },
  ) {
    this.fetchImpl = input.fetchImpl ?? fetch;
    this.sleep = input.sleep ?? delay;
  }

  private async send(
    url: string,
    init: RequestInit,
    operation: string,
  ): Promise<Result<FetchOutcome, ZendeskClientError>> {
    for (let attempt = 0; ; attempt += 1) {
      let response: Response;
      let text: string;
      try {
        response = await this.fetchImpl(url, {
          ...init,
          // Never follow a redirect: it would leave the account's own host.
          redirect: "manual",
          signal: this.input.signal,
        });
        text = await response.text();
      } catch (error) {
        return err({
          code: "zendesk_request_failed",
          status: 0,
          message: error instanceof Error ? error.message : "Network request failed",
          operation,
        });
      }

      if (response.status === 429 && attempt < ZENDESK_MAX_RATE_LIMIT_RETRIES) {
        const wait = retryAfterMs(response.headers.get("retry-after"), attempt);
        if (wait !== null) {
          await this.sleep(wait, this.input.signal);
          continue;
        }
      }

      let body: unknown = null;
      let readable = true;
      try {
        body = JSON.parse(text);
      } catch {
        readable = false;
      }
      if (!response.ok) {
        return err({
          code: errorCodeFor(response.status),
          status: response.status,
          message: readErrorMessage(body, response.statusText || "Zendesk request failed"),
          operation,
        });
      }
      if (!readable) {
        return err({
          code: "zendesk_request_failed",
          status: response.status,
          message: "Zendesk returned a response that is not JSON.",
          operation,
        });
      }
      return ok({ status: response.status, body });
    }
  }

  private async requestAccessToken(): Promise<Result<string, ZendeskClientError>> {
    const operation = "signIn";
    const result = await this.send(
      `${zendeskBaseUrl(this.input.subdomain)}/oauth/tokens`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          grant_type: "client_credentials",
          client_id: this.input.clientId,
          client_secret: this.input.clientSecret,
          scope: ZENDESK_OAUTH_SCOPE,
        }),
      },
      operation,
    );
    if (isErr(result)) {
      // OAuth answers a wrong client with 400 or 401, depending on what is wrong with it.
      return result.error.status === 400
        ? err({ ...result.error, code: "zendesk_invalid_credentials" })
        : result;
    }
    const token = isRecord(result.value.body) ? readText(result.value.body.access_token) : "";
    return token
      ? ok(token)
      : err({
          code: "zendesk_request_failed",
          status: result.value.status,
          message: "Zendesk returned no access token.",
          operation,
        });
  }

  private async request(input: {
    path: string;
    operation: string;
    method?: string;
    query?: Record<string, string | number | undefined>;
    body?: unknown;
  }): Promise<Result<JsonRecord, ZendeskClientError>> {
    const url = new URL(
      `${zendeskBaseUrl(this.input.helpCenterSubdomain)}/api/v2/help_center${input.path}`,
    );
    for (const [key, value] of Object.entries(input.query ?? {})) {
      if (value !== undefined) {
        url.searchParams.set(key, String(value));
      }
    }

    for (let attempt = 0; ; attempt += 1) {
      const pendingToken = (this.accessToken ??= this.requestAccessToken());
      const token = await pendingToken;
      if (isErr(token)) {
        return token;
      }
      const result = await this.send(
        url.toString(),
        {
          method: input.method ?? "GET",
          headers: {
            Authorization: `Bearer ${token.value}`,
            Accept: "application/json",
            ...(input.body === undefined ? {} : { "Content-Type": "application/json" }),
          },
          body: input.body === undefined ? undefined : JSON.stringify(input.body),
        },
        input.operation,
      );
      if (isErr(result)) {
        // Tokens last 30 minutes, which a long run can outlive.
        if (result.error.status === 401 && attempt === 0) {
          if (this.accessToken === pendingToken) {
            this.accessToken = null;
          }
          continue;
        }
        return result;
      }
      return ok(isRecord(result.value.body) ? result.value.body : {});
    }
  }

  async getLocales(): Promise<Result<ZendeskLocales, ZendeskClientError>> {
    const result = await this.request({ path: "/locales", operation: "getLocales" });
    if (isErr(result)) {
      return result;
    }
    const { locales, default_locale: defaultLocale } = result.value;
    return ok({
      locales: Array.isArray(locales)
        ? locales.filter((locale): locale is string => typeof locale === "string")
        : [],
      defaultLocale: readText(defaultLocale),
    });
  }

  /** One page of a kind of item, with the text in every language where Zendesk includes it. */
  async listItems(input: {
    kind: ZendeskItemKind;
    /** Only the articles of this section. */
    sectionId?: string;
    cursor?: string | null;
    includeTranslations?: boolean;
  }): Promise<Result<ZendeskPage, ZendeskClientError>> {
    const collection = COLLECTIONS[input.kind];
    const parent = input.sectionId ? `/sections/${encodeURIComponent(input.sectionId)}` : "";
    const result = await this.request({
      path: `${parent}/${collection}`,
      operation: "listItems",
      query: {
        include: input.includeTranslations === false ? undefined : "translations",
        "page[size]":
          input.kind === "article" ? ZENDESK_ARTICLES_PAGE_SIZE : ZENDESK_LIST_PAGE_SIZE,
        "page[after]": input.cursor ?? undefined,
      },
    });
    if (isErr(result)) {
      return result;
    }
    return ok({
      items: records(result.value[collection])
        .map((raw) => parseItem(input.kind, raw))
        .filter((item): item is ZendeskItem => item !== null),
      nextCursor: nextCursor(result.value),
    });
  }

  async listAllItems(
    input: Parameters<ZendeskHelpCenterClient["listItems"]>[0],
  ): Promise<Result<ZendeskItem[], ZendeskClientError>> {
    const items: ZendeskItem[] = [];
    let cursor: string | null = null;
    do {
      const page = await this.listItems({ ...input, cursor });
      if (isErr(page)) {
        return page;
      }
      items.push(...page.value.items);
      cursor = page.value.nextCursor;
    } while (cursor);
    return ok(items);
  }

  private translationsPath(kind: ZendeskItemKind, itemId: string) {
    return `/${COLLECTIONS[kind]}/${encodeURIComponent(itemId)}/translations`;
  }

  async listTranslations(
    kind: ZendeskItemKind,
    itemId: string,
  ): Promise<Result<ZendeskTranslation[], ZendeskClientError>> {
    const translations: ZendeskTranslation[] = [];
    let cursor: string | null = null;
    do {
      const result = await this.request({
        path: this.translationsPath(kind, itemId),
        operation: "listTranslations",
        query: { "page[size]": ZENDESK_LIST_PAGE_SIZE, "page[after]": cursor ?? undefined },
      });
      if (isErr(result)) {
        return result;
      }
      translations.push(...records(result.value.translations).map(parseTranslation));
      cursor = nextCursor(result.value);
    } while (cursor);
    return ok(translations);
  }

  /** Adds or replaces one language's text, and returns it as Zendesk stored it. */
  async saveTranslation(input: {
    kind: ZendeskItemKind;
    itemId: string;
    exists: boolean;
    translation: ZendeskTranslation;
  }): Promise<Result<ZendeskTranslation, ZendeskClientError>> {
    const path = this.translationsPath(input.kind, input.itemId);
    const { locale } = input.translation;
    const result = await this.request({
      path: input.exists ? `${path}/${encodeURIComponent(locale)}` : path,
      method: input.exists ? "PUT" : "POST",
      operation: "saveTranslation",
      body: { translation: input.translation },
    });
    if (isErr(result)) {
      return result;
    }
    return ok(
      isRecord(result.value.translation)
        ? parseTranslation(result.value.translation)
        : input.translation,
    );
  }
}
