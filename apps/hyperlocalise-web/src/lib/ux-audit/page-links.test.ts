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
import { describe, expect, it } from "vite-plus/test";

import { chooseUxAuditPages } from "./page-links";

const site = "https://www.shop.example/";
const link = (url: string, text = "") => ({ url, text });
const choose = (links: ReturnType<typeof link>[], limit = 5) =>
  chooseUxAuditPages({ siteUrl: site, homeUrl: `${site}ja`, links, limit });

describe("chooseUxAuditPages", () => {
  it("opens one page of each kind before any other page", () => {
    expect(
      choose([
        link(`${site}about`),
        link(`${site}pricing`),
        link(`${site}pricing/teams`),
        link(`${site}c/1`, "商品"),
        link(`${site}register`),
        link(`${site}support`),
      ]),
    ).toEqual([
      { url: `${site}pricing`, page: "pricing" },
      { url: `${site}register`, page: "sign_up" },
      { url: `${site}c/1`, page: "product" },
      { url: `${site}support`, page: "help" },
      { url: `${site}about`, page: "other" },
    ]);
  });

  it("stays on the site, and away from what needs an account or an order", () => {
    expect(
      choose([
        link("https://other.example/pricing"),
        link("mailto:hello@shop.example"),
        link(`${site}login`),
        link(`${site}checkout`),
        link(`${site}cart`),
        link(`${site}prices.pdf`),
        link("not a url"),
        link("https://help.shop.example/start"),
      ]),
    ).toEqual([{ url: "https://help.shop.example/start", page: "help" }]);
  });

  it("opens an address once, and the first page not again", () => {
    expect(
      choose([link(`${site}ja/`), link(site), link(`${site}about#team`), link(`${site}about/`)]),
    ).toEqual([{ url: `${site}about`, page: "other" }]);
  });

  it("opens no more than the limit", () => {
    expect(choose([link(`${site}a`), link(`${site}b`), link(`${site}c`)], 2)).toHaveLength(2);
  });
});
