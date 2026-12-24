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

import { type HubspotSdk, withApiRequestRetries } from "./client";
import {
  HUBSPOT_RECONNECT_MESSAGE,
  isHubspotNotFound,
  readableHubspotError,
} from "./client-errors";

const apiException = (code: number, body: unknown) =>
  Object.assign(new Error(`HTTP-Code: ${code}\nHeaders: {}`), { code, body });

describe("readableHubspotError", () => {
  it("asks to reconnect when HubSpot refuses the connection", () => {
    for (const error of [apiException(401, {}), new Error("hubspot_email_clone_failed:401")]) {
      expect(readableHubspotError(error)).toMatchObject({ message: HUBSPOT_RECONNECT_MESSAGE });
    }
  });

  it("keeps HubSpot's reason, and errors that are not an answer", () => {
    expect(readableHubspotError(apiException(400, { message: "Invalid language" }))).toMatchObject({
      message: "HubSpot answered with status 400: Invalid language",
    });
    const missing = new Error("hubspot_blog_language_missing");
    expect(readableHubspotError(missing)).toBe(missing);
  });

  it("still tells that something is gone", () => {
    expect(isHubspotNotFound(readableHubspotError(apiException(404, {})))).toBe(true);
    expect(isHubspotNotFound(new Error("hubspot_form_request_failed:404"))).toBe(true);
    expect(isHubspotNotFound(apiException(500, {}))).toBe(false);
  });
});

describe("withApiRequestRetries", () => {
  const requestWith = async (method: string, statuses: number[]) => {
    const apiRequest = vi.fn(async () => {
      const status = statuses[Math.min(apiRequest.mock.calls.length, statuses.length) - 1]!;
      return { ok: status < 400, status, text: async () => "" };
    });
    const sdk = withApiRequestRetries({ apiRequest } as unknown as HubspotSdk, 0);
    const { status } = await sdk.apiRequest!({ method, path: "/" });
    return { status, calls: apiRequest.mock.calls.length };
  };

  it("tries again while HubSpot is busy, three times in all", async () => {
    expect(await requestWith("POST", [429, 200])).toEqual({ status: 200, calls: 2 });
    expect(await requestWith("GET", [500, 502, 200])).toEqual({ status: 200, calls: 3 });
    expect(await requestWith("GET", [429])).toEqual({ status: 429, calls: 3 });
  });

  it("does not repeat a POST that may have worked", async () => {
    expect(await requestWith("POST", [500, 200])).toEqual({ status: 500, calls: 1 });
  });
});
