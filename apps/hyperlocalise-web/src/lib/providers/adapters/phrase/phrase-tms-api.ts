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
 * Phrase TMS (Memsource) API client for job and resource sync.
 */

import { normalizeProviderBaseUrl } from "@/lib/providers/shared/provider-url-safety";

export const PHRASE_TMS_DEFAULT_BASE_URL = "https://cloud.memsource.com/web";

export function resolvePhraseTmsBaseUrl(input: { baseUrl?: string | null }): string {
  const explicitBaseUrl = input.baseUrl?.trim();
  if (!explicitBaseUrl) {
    return PHRASE_TMS_DEFAULT_BASE_URL;
  }

  const normalized = normalizeProviderBaseUrl(explicitBaseUrl, PHRASE_TMS_DEFAULT_BASE_URL);
  if (!normalized) return PHRASE_TMS_DEFAULT_BASE_URL;

  try {
    const parsed = new URL(normalized);
    const hostname = parsed.hostname.toLowerCase();
    const isMemsourceHost = hostname === "memsource.com" || hostname.endsWith(".memsource.com");

    if (isMemsourceHost) {
      return normalized;
    }
  } catch {
    // Invalid URL: fall back to default base URL.
  }

  return PHRASE_TMS_DEFAULT_BASE_URL;
}

export interface PhraseTmsApiClientOptions {
  token: string;
  baseUrl?: string | null;
  fetchFn?: typeof fetch;
}

export interface PhraseTmsAuthenticatedUser {
  uid: string;
  username: string;
  email: string | null;
  fullName: string | null;
}

export class PhraseTmsApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly responseBody: unknown,
  ) {
    super(message);
    this.name = "PhraseTmsApiError";
  }
}

export class PhraseTmsApiClient {
  private readonly token: string;
  private readonly baseUrl: string;
  private readonly fetchFn: typeof fetch;

  constructor(options: PhraseTmsApiClientOptions) {
    this.token = options.token;
    this.baseUrl = resolvePhraseTmsBaseUrl({ baseUrl: options.baseUrl });
    this.fetchFn = options.fetchFn ?? fetch;
  }

  get resolvedBaseUrl() {
    return this.baseUrl;
  }

  async getAuthenticatedUser(): Promise<PhraseTmsAuthenticatedUser> {
    const response = await this.get<PhraseTmsWhoAmIApiRecord>("/api2/v1/auth/whoAmI");
    const user = response.user;
    const uid = user?.uid ?? user?.id;
    if (!uid) {
      throw new PhraseTmsApiError("Phrase TMS whoAmI response did not include a user uid", 500, {
        user,
      });
    }

    const firstName = user?.firstName?.trim() ?? "";
    const lastName = user?.lastName?.trim() ?? "";
    const fullName = [firstName, lastName].filter(Boolean).join(" ") || null;

    return {
      uid,
      username: user?.userName ?? user?.email ?? uid,
      email: user?.email ?? null,
      fullName,
    };
  }

  private authHeaders(): Record<string, string> {
    return {
      Authorization: phraseTmsAuthorizationHeader(this.token),
      Accept: "application/json",
      "User-Agent": "Hyperlocalise TMS connector",
    };
  }

  private async get<T>(path: string): Promise<T> {
    return this.request<T>(path, {
      method: "GET",
      headers: this.authHeaders(),
    });
  }

  private async request<T>(path: string, init: RequestInit): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    const response = await this.fetchFn(url, { ...init, redirect: "error" });

    if (!response.ok) {
      let body: unknown;
      try {
        body = await response.json();
      } catch {
        body = await response.text().catch(() => null);
      }

      throw new PhraseTmsApiError(
        `Phrase TMS API returned HTTP ${response.status} for ${path}`,
        response.status,
        body,
      );
    }

    return response.json() as Promise<T>;
  }
}

export function phraseTmsAuthorizationHeader(token: string): string {
  const trimmed = token.trim();
  const lower = trimmed.toLowerCase();
  if (lower.startsWith("apitoken ") || lower.startsWith("bearer ")) {
    return trimmed;
  }
  return `ApiToken ${trimmed}`;
}

type PhraseTmsWhoAmIApiRecord = {
  user?: {
    id?: string | null;
    uid?: string | null;
    userName?: string | null;
    email?: string | null;
    firstName?: string | null;
    lastName?: string | null;
  } | null;
};
