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
import type { Page, Route } from "playwright";

/**
 * Makes the page's requests to go-svc with this method and address fail, as they do when the
 * service has a problem, until `recover` is called. With `unreachable` they get no answer at all.
 * Call `stop` when the test ends.
 */
export async function failRequests(
  page: Page,
  method: "GET" | "POST" | "PATCH" | "DELETE",
  matches: (url: URL) => boolean,
  { unreachable = false }: { unreachable?: boolean } = {},
) {
  let failing = true;
  let failed = 0;
  const handler = async (route: Route) => {
    if (!failing || route.request().method() !== method) return route.fallback();
    failed += 1;
    if (unreachable) return route.abort("connectionrefused");
    await route.fulfill({
      status: 500,
      headers: { "access-control-allow-origin": "*" },
      // What go-svc sends for an unexpected failure.
      json: { error: "internal_error", message: "Internal server error" },
    });
  };
  await page.route(matches, handler);
  return {
    /** How many requests failed so far. */
    failed: () => failed,
    recover: () => {
      failing = false;
    },
    stop: () => page.unroute(matches, handler),
  };
}
