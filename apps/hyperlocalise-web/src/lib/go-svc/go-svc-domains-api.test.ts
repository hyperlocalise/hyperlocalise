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

import { GoSvcDomainsApi } from "./go-svc-domains-api";
import { GoSvcRequest } from "./go-svc-request";

describe("go-svc domains api: rank tracking", () => {
  it("sends more keywords than go-svc takes at once in several requests", async () => {
    const sent: string[][] = [];
    const fetch = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const { keywords } = JSON.parse(init?.body as string) as { keywords: { keyword: string }[] };
      sent.push(keywords.map(({ keyword }) => keyword));
      return Response.json({ ranks: [] });
    });
    const api = new GoSvcDomainsApi(
      new GoSvcRequest({
        baseUrl: "https://api.example.com",
        getAccessToken: () => "token",
        fetch,
      }),
    );
    const keywords = Array.from({ length: 45 }, (_, index) => `keyword ${index}`);

    await api.trackRanks("acme", "domain-1", {
      marketId: "france-fr",
      keywords: keywords.map((keyword) => ({ keyword })),
    });

    expect(sent.map((batch) => batch.length)).toEqual([20, 20, 5]);
    expect(sent.flat()).toEqual(keywords);
  });
});
