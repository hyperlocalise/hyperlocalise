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
import { describe, expect, it, vi } from "vite-plus/test";

import { isErr, isOk } from "@/lib/primitives/result/results";

import { ZendeskHelpCenterClient } from "./client";

type Reply = { status?: number; body?: unknown; headers?: Record<string, string>; text?: string };

const TOKEN_URL = "https://acme.zendesk.com/oauth/tokens";
const API = "https://acme-help.zendesk.com/api/v2/help_center";

/** A client whose sign-in always works, unless `replies` has one for it. */
function createClient(replies: Record<string, Reply[]>) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  let tokens = 0;
  const fetchImpl = vi.fn(async (input: string, init: RequestInit = {}) => {
    const url = decodeURIComponent(input);
    calls.push({ url, init });
    const reply =
      replies[url]?.shift() ??
      (url === TOKEN_URL ? { body: { access_token: `token-${(tokens += 1)}` } } : undefined);
    if (!reply) {
      throw new Error(`No reply for ${url}`);
    }
    return new Response(reply.text ?? JSON.stringify(reply.body ?? {}), {
      status: reply.status ?? 200,
      headers: reply.headers,
    });
  });
  const sleep = vi.fn(async () => undefined);
  const client = new ZendeskHelpCenterClient({
    subdomain: "acme",
    helpCenterSubdomain: "acme-help",
    clientId: "hyperlocalise",
    clientSecret: "secret",
    fetchImpl: fetchImpl as unknown as typeof fetch,
    sleep,
  });
  const callsTo = (url: string) => calls.filter((call) => call.url === url);
  return { client, calls, callsTo, sleep };
}

const LOCALES_URL = `${API}/locales`;
const localesBody = { locales: ["en-us", "fr", 7], default_locale: "en-us" };

describe("ZendeskHelpCenterClient", () => {
  it("signs in at the account once, and reads from the brand's help center", async () => {
    const { client, calls, callsTo } = createClient({
      [LOCALES_URL]: [{ body: localesBody }, { body: localesBody }],
    });
    const [first] = await Promise.all([client.getLocales(), client.getLocales()]);
    expect(isOk(first) && first.value).toEqual({
      locales: ["en-us", "fr"],
      defaultLocale: "en-us",
    });
    expect(callsTo(TOKEN_URL)).toHaveLength(1);
    expect(JSON.parse(callsTo(TOKEN_URL)[0]!.init.body as string)).toEqual({
      grant_type: "client_credentials",
      client_id: "hyperlocalise",
      client_secret: "secret",
      scope: "hc:read hc:write",
    });
    expect(callsTo(LOCALES_URL)[0]!.init.headers).toMatchObject({
      Authorization: "Bearer token-1",
    });
    expect(calls.every((call) => call.init.redirect === "manual")).toBe(true);
  });

  it("signs in again once when the token has expired", async () => {
    const { client, callsTo } = createClient({
      [LOCALES_URL]: [{ status: 401 }, { body: localesBody }],
    });
    expect(isOk(await client.getLocales())).toBe(true);
    expect(callsTo(LOCALES_URL).map((call) => call.init.headers)).toMatchObject([
      { Authorization: "Bearer token-1" },
      { Authorization: "Bearer token-2" },
    ]);

    const refused = createClient({ [LOCALES_URL]: [{ status: 401 }, { status: 401 }] });
    const result = await refused.client.getLocales();
    expect(isErr(result) && result.error.code).toBe("zendesk_invalid_credentials");
  });

  it.each([
    [{ status: 400, body: { error: "invalid_client" } }, "zendesk_invalid_credentials"],
    [{ status: 401, body: { error: "invalid_client" } }, "zendesk_invalid_credentials"],
    [
      { status: 302, headers: { location: "https://www.zendesk.com" } },
      "zendesk_account_not_found",
    ],
    [{ status: 200, body: {} }, "zendesk_request_failed"],
    [{ status: 200, text: "<html>" }, "zendesk_request_failed"],
  ])("says why it cannot sign in (%#)", async (reply, code) => {
    const { client } = createClient({ [TOKEN_URL]: [reply] });
    const result = await client.getLocales();
    expect(isErr(result) && result.error.code).toBe(code);
  });

  it("passes on Zendesk's words when it refuses a call", async () => {
    const { client } = createClient({
      [LOCALES_URL]: [
        { status: 403, body: { error: { title: "Forbidden", message: "No access" } } },
      ],
    });
    const result = await client.getLocales();
    expect(isErr(result) && result.error).toMatchObject({
      code: "zendesk_access_denied",
      status: 403,
      message: "No access",
    });
  });

  it("waits as long as Zendesk asks, and gives up when that is too long", async () => {
    const { client, sleep } = createClient({
      [LOCALES_URL]: [
        { status: 429, headers: { "retry-after": "3" } },
        { status: 429 },
        { body: localesBody },
      ],
    });
    expect(isOk(await client.getLocales())).toBe(true);
    expect(sleep.mock.calls.map(([ms]: unknown[]) => ms)).toEqual([3000, 2000]);

    const slow = createClient({
      [LOCALES_URL]: [{ status: 429, headers: { "retry-after": "3600" } }],
    });
    const result = await slow.client.getLocales();
    expect(isErr(result) && result.error.status).toBe(429);
    expect(slow.sleep).not.toHaveBeenCalled();
  });

  it("follows the pages of a section's articles", async () => {
    const url = `${API}/sections/9/articles?include=translations&page[size]=30`;
    const { client } = createClient({
      [url]: [
        {
          body: {
            articles: [
              {
                id: 1,
                title: "Refunds",
                source_locale: "en-us",
                section_id: 9,
                draft: true,
                translations: [{ locale: "fr", title: "Remboursements", body: null, draft: false }],
              },
              { title: "No id" },
            ],
            meta: { has_more: true, after_cursor: "abc" },
          },
        },
      ],
      [`${url}&page[after]=abc`]: [
        { body: { articles: [{ id: 2, title: "Delivery" }], meta: { has_more: false } } },
      ],
    });
    const result = await client.listAllItems({ kind: "article", sectionId: "9" });
    expect(isOk(result) && result.value).toEqual([
      {
        kind: "article",
        id: "1",
        sourceLocale: "en-us",
        parentId: "9",
        parentSectionId: null,
        title: "Refunds",
        draft: true,
        translations: [
          { locale: "fr", title: "Remboursements", body: "", draft: false, outdated: false },
        ],
      },
      expect.objectContaining({ id: "2", title: "Delivery", translations: null }),
    ]);
  });

  it("adds a language with POST and replaces one with PUT", async () => {
    const translation = { locale: "fr", title: "T", body: "B", draft: true, outdated: false };
    const path = `${API}/articles/1/translations`;
    const { client, callsTo } = createClient({
      [path]: [{ status: 201, body: { translation: { ...translation, body: "cleaned" } } }],
      [`${path}/fr`]: [{ body: {} }],
    });
    const save = (exists: boolean) =>
      client.saveTranslation({ kind: "article", itemId: "1", exists, translation });
    const added = await save(false);
    const replaced = await save(true);
    expect(isOk(added) && added.value.body).toBe("cleaned");
    expect(isOk(replaced) && replaced.value).toEqual(translation);
    expect(callsTo(path)[0]!.init.method).toBe("POST");
    expect(callsTo(`${path}/fr`)[0]!.init.method).toBe("PUT");
    expect(JSON.parse(callsTo(path)[0]!.init.body as string)).toEqual({ translation });
  });
});
