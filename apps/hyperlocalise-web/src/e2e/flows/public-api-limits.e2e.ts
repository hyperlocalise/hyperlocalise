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
 *
 * Reaches the limits of the public API that `docs/platform/help/limits.mdx` promises: a budget of
 * requests a minute for each key, and the size of an uploaded file. A script that runs into one must
 * learn from the answer what to do.
 */
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { countProjectContent } from "../helpers/project-template-fixture";
import { createApiKey, publicApiRequest } from "../helpers/public-api";

const TEST_TIMEOUT_MS = 300_000;
const REQUESTS_A_MINUTE = 1_200;
/** How many requests are on their way at once. The budget must be used up within its minute. */
const AT_ONCE = 40;
const MAX_FILE_BYTES = 25 * 1024 * 1024;

const limitHeaders = (response: Response) => ({
  limit: Number(response.headers.get("x-ratelimit-limit")),
  remaining: Number(response.headers.get("x-ratelimit-remaining")),
  reset: Number(response.headers.get("x-ratelimit-reset")),
});

async function signInWithKeys() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const { secret } = await createApiKey(page, identity);
  const { secret: otherSecret } = await createApiKey(page, identity);
  return { identity, secret, otherSecret };
}

/** Calls a cheap route and reads the answer to its end, so its connection can be used again. */
async function callOnce(secret: string) {
  const response = await publicApiRequest(secret, "/v1/me");
  const body = (await response.json()) as { error?: string };
  return { response, body, ...limitHeaders(response) };
}

describe("public API limits", () => {
  useE2eBrowser();

  // @journey dev.key.limit
  it(
    "stops a key after 1,200 requests in a minute, says when to go on, and spares other keys",
    async () => {
      const { secret, otherSecret } = await signInWithKeys();

      const first = await callOnce(secret);
      expect(first.response.status).toBe(200);
      expect(first).toMatchObject({ limit: REQUESTS_A_MINUTE, remaining: REQUESTS_A_MINUTE - 1 });
      expect(first.reset).toBeGreaterThan(0);
      expect(first.reset).toBeLessThanOrEqual(60);

      const remaining: number[] = [];
      let left = REQUESTS_A_MINUTE - 1;
      await Promise.all(
        Array.from({ length: AT_ONCE }, async () => {
          while (left > 0) {
            left -= 1;
            const call = await callOnce(secret);
            expect(call.response.status).toBe(200);
            remaining.push(call.remaining);
          }
        }),
      );
      // Each request took one from the budget, however many came at once.
      expect(remaining.toSorted((a, b) => a - b)).toEqual(
        Array.from({ length: REQUESTS_A_MINUTE - 1 }, (_, index) => index),
      );

      const stopped = await callOnce(secret);
      expect(stopped.response.status).toBe(429);
      expect(stopped.body.error).toBe("rate_limited");
      expect(stopped).toMatchObject({ limit: REQUESTS_A_MINUTE, remaining: 0 });
      const retryAfter = Number(stopped.response.headers.get("retry-after"));
      expect(retryAfter).toBe(stopped.reset);
      expect(retryAfter).toBeGreaterThan(0);
      expect(retryAfter).toBeLessThanOrEqual(60);

      // The same person's other key has a budget of its own.
      const other = await callOnce(otherSecret);
      expect(other.response.status).toBe(200);
      expect(other.remaining).toBe(REQUESTS_A_MINUTE - 1);

      await new Promise((resolve) => setTimeout(resolve, retryAfter * 1_000));
      const again = await callOnce(secret);
      expect(again.response.status).toBe(200);
      expect(again.remaining).toBe(REQUESTS_A_MINUTE - 1);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.key.limit
  it(
    "refuses a file over 25 MB with a clear error, and stores nothing",
    async () => {
      const { identity, secret } = await signInWithKeys();
      const { projectId } = await provisionNativeProjectFixture(identity, "Limits E2E");
      const form = new FormData();
      form.set("projectId", projectId);
      form.set("sourcePath", "locales/huge.json");
      const value = "a".repeat(MAX_FILE_BYTES);
      form.set(
        "file",
        new Blob([JSON.stringify({ value })], { type: "application/json" }),
        "huge.json",
      );
      const response = await publicApiRequest(secret, "/v1/files", { method: "POST", body: form });
      expect(response.status).toBe(413);
      expect(await response.json()).toMatchObject({
        error: "file_upload_too_large",
        message: "The file must be 25 MiB or smaller",
      });
      expect(await countProjectContent(projectId)).toEqual({ files: 0, strings: 0, jobs: 0 });
      expect(await db.$count(schema.storedFiles, eq(schema.storedFiles.projectId, projectId))).toBe(
        0,
      );
    },
    TEST_TIMEOUT_MS,
  );
});
