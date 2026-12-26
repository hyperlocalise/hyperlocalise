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

import {
  excelTargetColumnMissingLocales,
  redactedCliErrorTail,
  rejectedKeyProvider,
} from "./file-translation-cli-output";

const MISSING_COLUMN_OUTPUT = [
  "planning 2 tasks",
  'error: write fr-FR: xlsx: sheet "Pricing Q3" has no column for "fr-FR": map one in the import settings',
  'error: write de-DE: xlsx: sheet "Pricing Q3" has no column for "de-DE": map one in the import settings',
  'error: write fr-FR: xlsx: sheet "Other" has no column for "fr-FR": map one in the import settings',
].join("\n");

describe("excelTargetColumnMissingLocales", () => {
  it("reads each locale the CLI found no column for once", () => {
    expect(excelTargetColumnMissingLocales(MISSING_COLUMN_OUTPUT)).toEqual(["fr-FR", "de-DE"]);
  });

  it("is empty for other failures", () => {
    expect(excelTargetColumnMissingLocales("error: placeholder parity mismatch")).toEqual([]);
  });
});

describe("rejectedKeyProvider", () => {
  const failure = (provider: string, reason: string) =>
    `failure target=/app/fr.json key=welcome reason=translation failed after 1 attempts: translate with provider "${provider}": ${provider} generate text: OpenAI API error: ${reason}`;

  it.each(["openai", "anthropic", "gemini", "groq", "mistral"])("names %s", (provider) => {
    const output = failure(provider, "401 Unauthorized: Incorrect API key provided.");
    expect(rejectedKeyProvider(`planning tasks\n${output}\n`)).toBe(provider);
  });

  it("knows Gemini's own answer to an invalid key", () => {
    const reason = "400 Bad Request: API key not valid. Please pass a valid API key.";
    expect(rejectedKeyProvider(failure("gemini", reason))).toBe("gemini");
  });

  it.each(["deepl", "google_translate"])("names the machine translation engine %s", (provider) => {
    const output = (code: string) =>
      `mt batch translation failed for profile "${provider}" (en-US -> fr-FR): ${code}: refused`;
    expect(rejectedKeyProvider(output("mt_auth_failed"))).toBe(provider);
    expect(rejectedKeyProvider(output("mt_rate_limited"))).toBeNull();
  });

  it("knows Google's own answer to an invalid key, which older CLIs call a bad request", () => {
    const output = (reason: string) =>
      `mt batch translation failed for profile "google_translate" (en-US -> fr-FR): mt_upstream_error: Google Cloud Translation error (400): ${reason}`;
    expect(rejectedKeyProvider(output("API key not valid. Please pass a valid API key."))).toBe(
      "google_translate",
    );
    expect(rejectedKeyProvider(output("Bad language pair"))).toBeNull();
  });

  it("is null for the managed gateway and for other failures", () => {
    expect(rejectedKeyProvider(failure("ai_gateway", "401 Unauthorized"))).toBeNull();
    expect(rejectedKeyProvider(failure("openai", "429 Too Many Requests"))).toBeNull();
    expect(
      rejectedKeyProvider(`${failure("openai", "500 Internal Server Error")}\nAPI error: 401`),
    ).toBeNull();
  });
});

describe("redactedCliErrorTail", () => {
  it("keeps the last error lines with quoted text redacted", () => {
    const tail = redactedCliErrorTail(MISSING_COLUMN_OUTPUT);
    expect(tail).toHaveLength(3);
    expect(tail[0]).toBe(
      'error: write fr-FR: xlsx: sheet "…" has no column for "…": map one in the import settings',
    );
    expect(tail.join("\n")).not.toContain("Pricing");
  });

  it("keeps at most five lines", () => {
    const output = Array.from({ length: 8 }, (_, i) => `error: task ${i} failed`).join("\n");
    expect(redactedCliErrorTail(output)).toEqual([
      "error: task 3 failed",
      "error: task 4 failed",
      "error: task 5 failed",
      "error: task 6 failed",
      "error: task 7 failed",
    ]);
  });
});
