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
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

const mockEnv = vi.hoisted(() => ({ CRON_SECRET: "cron-secret" as string | undefined }));

vi.mock("@/lib/env", () => ({ env: mockEnv }));

import { isCronSecretConfigured, readProvidedCronSecret, verifyCronRequest } from "./cron-auth";

function cronRequest(headers: Record<string, string> = {}) {
  return new Request("http://localhost/api/cron/example", { headers });
}

describe("cron auth", () => {
  afterEach(() => {
    mockEnv.CRON_SECRET = "cron-secret";
  });

  it.each([
    ["a matching bearer token", { authorization: "Bearer cron-secret" }],
    ["a bearer token with surrounding whitespace", { authorization: "Bearer  cron-secret " }],
    ["a matching x-cron-secret header", { "x-cron-secret": "cron-secret" }],
  ])("accepts %s", (_label, headers) => {
    expect(verifyCronRequest(cronRequest(headers))).toEqual({ ok: true });
  });

  it.each([
    ["no secret", {}, { hasAuthorizationHeader: false, hasCronSecretHeader: false }],
    [
      "a wrong bearer token",
      { authorization: "Bearer wrong-secret" },
      { hasAuthorizationHeader: true, hasCronSecretHeader: false },
    ],
    [
      "a secret that only shares a prefix",
      { authorization: "Bearer cron-secret-extra" },
      { hasAuthorizationHeader: true, hasCronSecretHeader: false },
    ],
    [
      "a non-bearer authorization scheme",
      { authorization: "Basic cron-secret" },
      { hasAuthorizationHeader: true, hasCronSecretHeader: false },
    ],
    [
      "an empty bearer token",
      { authorization: "Bearer " },
      { hasAuthorizationHeader: true, hasCronSecretHeader: false },
    ],
    [
      "a wrong x-cron-secret header",
      { "x-cron-secret": "wrong-secret" },
      { hasAuthorizationHeader: false, hasCronSecretHeader: true },
    ],
    [
      "a wrong bearer token even when x-cron-secret matches",
      { authorization: "Bearer wrong-secret", "x-cron-secret": "cron-secret" },
      { hasAuthorizationHeader: true, hasCronSecretHeader: true },
    ],
  ])("rejects %s as unauthorized", (_label, headers, headerFlags) => {
    expect(verifyCronRequest(cronRequest(headers))).toEqual({
      ok: false,
      reason: "unauthorized",
      ...headerFlags,
    });
  });

  it("reports misconfiguration when CRON_SECRET is not set, even for a plausible secret", () => {
    mockEnv.CRON_SECRET = undefined;

    expect(isCronSecretConfigured()).toBe(false);
    expect(verifyCronRequest(cronRequest({ authorization: "Bearer cron-secret" }))).toEqual({
      ok: false,
      reason: "misconfigured",
    });
  });

  it("reads the bearer token before the x-cron-secret header", () => {
    expect(
      readProvidedCronSecret(
        cronRequest({ authorization: "Bearer from-bearer", "x-cron-secret": "from-header" }),
      ),
    ).toBe("from-bearer");
    expect(readProvidedCronSecret(cronRequest({ "x-cron-secret": " from-header " }))).toBe(
      "from-header",
    );
    expect(readProvidedCronSecret(cronRequest())).toBeNull();
  });
});
