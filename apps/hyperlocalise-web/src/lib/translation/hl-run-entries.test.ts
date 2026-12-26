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
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vite-plus/test";

import {
  hlRunWrittenEntries,
  hlRunWrittenEntriesOfSource,
  parseHlRunEntries,
  type HlRunEntries,
} from "@/lib/translation/hl-run-entries";

// The CLI's golden test writes exactly this file (apps/cli/cmd/run_test.go), so the reader and
// the writer cannot drift apart.
const goldenPath = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../../../../tests/hl-run/entries-v1.json",
);

function document(entries: HlRunEntries["files"][number]["entries"], locale = "fr"): HlRunEntries {
  return {
    schemaVersion: 1,
    files: [{ source: "en/page.html", target: `${locale}/page.html`, locale, entries }],
  };
}

describe("parseHlRunEntries", () => {
  it("reads the document the CLI writes", () => {
    const parsed = parseHlRunEntries(readFileSync(goldenPath, "utf8"));
    expect(parsed).not.toBeNull();
    expect(parsed?.files[0]?.entries.map((entry) => entry.status)).toEqual([
      "translated",
      "reused",
      "copied",
      "failed",
      "pending",
      "skipped",
      "failed",
    ]);
    expect(parsed?.files[0]?.entries[6]?.error?.reason).toBe("model_rate_limited");
    expect(parsed?.files[0]?.entries[0]?.value).toContain("\x1eHLHTPH_0420179F52CD_0\x1f");
    expect(parsed?.files[0]?.entries[3]?.error).toEqual({
      code: "render_fallback",
      message: "the file was written with the source text",
    });
    expect(parsed?.unusedPrefills).toEqual([
      { keys: ["html.old"] },
      { locale: "fr", keys: ["html.p.3"] },
    ]);
    expect(parsed?.rejectedPrefills).toEqual([{ locale: "fr", keys: ["html.body.p"] }]);
  });

  it("ignores fields added later within the same schema version", () => {
    const raw = JSON.stringify({
      schemaVersion: 1,
      generatedBy: "a later CLI",
      files: [
        {
          source: "a",
          target: "b",
          locale: "fr",
          extra: true,
          entries: [{ key: "k", status: "translated", value: "v", origin: "tm" }],
        },
      ],
    });
    expect(parseHlRunEntries(raw)?.files[0]?.entries[0]?.key).toBe("k");
  });

  it.each([
    ["empty", ""],
    ["not JSON", "{"],
    ["another schema version", JSON.stringify({ schemaVersion: 2, files: [] })],
    [
      "an unknown status",
      JSON.stringify({
        schemaVersion: 1,
        files: [{ source: "a", target: "b", locale: "fr", entries: [{ key: "k", status: "x" }] }],
      }),
    ],
  ])("returns null for %s", (_label, raw) => {
    expect(parseHlRunEntries(raw)).toBeNull();
  });
});

describe("hlRunWrittenEntries", () => {
  it("lists translated, reused and copied keys as written", () => {
    const written = hlRunWrittenEntries(
      document([
        { key: "html.body.p", status: "translated", value: "Bonjour" },
        { key: "html.body.img.alt", status: "translated", value: "App Store" },
        { key: "html.body.p.2", status: "reused", value: "Télécharger" },
        { key: "html.body.p.3", status: "copied", value: "2026" },
        { key: "html.body.p.4", status: "failed", error: { code: "render_fallback" } },
        { key: "html.body.p.5", status: "failed", error: { code: "validation_failed" } },
        { key: "html.body.p.6", status: "pending" },
        { key: "html.body.p.7", status: "skipped" },
      ]),
    );
    expect(written.writtenKeysByLocale).toEqual({
      fr: ["html.body.p", "html.body.img.alt", "html.body.p.2", "html.body.p.3"],
    });
    expect(written.summary).toEqual({
      statusCounts: { translated: 2, reused: 1, copied: 1, failed: 2, pending: 1, skipped: 1 },
      errorCodeCounts: { render_fallback: 1, validation_failed: 1 },
      unusedPrefillCount: 0,
      rejectedPrefillCount: 0,
    });
  });

  it("says why each failed key has no translation", () => {
    const failed = (key: string, code: string, reason?: string) => ({
      key,
      status: "failed" as const,
      error: { code, reason },
    });
    const written = hlRunWrittenEntries(
      document([
        failed("a", "translation_failed", "content_filtered"),
        failed("b", "translation_failed"),
        failed("c", "translation_failed", "a reason from a later CLI"),
        failed("d", "validation_failed"),
        failed("e", "write_failed", "excel_target_column_missing"),
        failed("f#srx.0", "translation_failed", "model_timeout"),
        failed("f#srx.1", "not_written"),
        { key: "g", status: "translated", value: "G" },
      ]),
    );
    expect(written.failureCausesByLocale).toEqual({
      fr: {
        a: "content_filtered",
        b: "model_error",
        c: "model_error",
        d: "validation_failed",
        e: "output_assembly_failed",
        f: "model_timeout",
      },
    });
    expect(written.targetColumnMissingLocales).toEqual(["fr"]);
  });

  it("keeps locales apart", () => {
    const written = hlRunWrittenEntries({
      schemaVersion: 1,
      files: [
        ...document([{ key: "a", status: "translated", value: "A" }], "fr").files,
        ...document([{ key: "a", status: "failed", error: { code: "translation_failed" } }], "de")
          .files,
      ],
    });
    expect(written.writtenKeysByLocale).toEqual({ fr: ["a"], de: [] });
  });

  it("counts a sentence-split string as written only when every span is", () => {
    const written = hlRunWrittenEntries(
      document([
        { key: "p#srx.0", status: "translated", value: "Un." },
        { key: "p#srx.1", status: "translated", value: "Deux." },
        { key: "q#srx.0", status: "translated", value: "Trois." },
        { key: "q#srx.1", status: "failed", error: { code: "validation_failed" } },
        { key: "r#srx.0", status: "reused", value: "Quatre." },
      ]),
    );
    expect(written.writtenKeysByLocale).toEqual({ fr: ["p", "r"] });
  });

  it("counts prefills the CLI did not apply", () => {
    const written = hlRunWrittenEntries({
      ...document([]),
      unusedPrefills: [{ keys: ["a", "b"] }, { locale: "fr", keys: ["c"] }],
      rejectedPrefills: [{ locale: "fr", keys: ["d"] }],
    });
    expect(written.summary.unusedPrefillCount).toBe(3);
    expect(written.summary.rejectedPrefillCount).toBe(1);
  });
});

describe("readSandboxHlRunWrittenEntries", () => {
  it("reads written keys from the sandbox file", async () => {
    const { readSandboxHlRunWrittenEntries } = await import("@/lib/translation/hl-run-entries");
    const golden = readFileSync(goldenPath);
    const result = await readSandboxHlRunWrittenEntries("sbx", "/tmp/e.json", async () => golden);
    expect(result).toMatchObject({
      ok: true,
      written: {
        writtenKeysByLocale: { fr: ["html.body.p", "html.body.p.2", "html.body.p.3"] },
        summary: { unusedPrefillCount: 2, rejectedPrefillCount: 1 },
      },
    });
  });

  it("reports a missing file", async () => {
    const { readSandboxHlRunWrittenEntries } = await import("@/lib/translation/hl-run-entries");
    const result = await readSandboxHlRunWrittenEntries("sbx", "/tmp/e.json", async () => {
      throw new Error("failed to read translated file: /tmp/e.json");
    });
    expect(result).toEqual({ ok: false, reason: "missing" });
  });

  it("reports a file it cannot read as entries", async () => {
    const { readSandboxHlRunWrittenEntries } = await import("@/lib/translation/hl-run-entries");
    const result = await readSandboxHlRunWrittenEntries("sbx", "/tmp/e.json", async () => "{");
    expect(result).toEqual({ ok: false, reason: "unreadable" });
  });
});

describe("strings sent to the engine", () => {
  it("leaves out reused, copied and failed strings, and keeps files apart", () => {
    const run = document([
      { key: "sent", status: "translated", value: "Envoyé" },
      { key: "memory", status: "reused", value: "Mémoire" },
      { key: "number", status: "copied", value: "2026" },
      { key: "broken", status: "failed", error: { code: "validation_failed" } },
      { key: "split#srx.0", status: "translated", value: "Un." },
      { key: "split#srx.1", status: "translated", value: "Deux." },
    ]);
    run.files.push({
      source: "en/other.html",
      target: "fr/other.html",
      locale: "fr",
      entries: [{ key: "memory", status: "translated", value: "Autre" }],
    });

    expect(hlRunWrittenEntriesOfSource(run, "en/page.html").translatedKeysByLocale).toEqual({
      fr: ["sent", "split"],
    });
    expect(hlRunWrittenEntriesOfSource(run, "en/other.html").translatedKeysByLocale).toEqual({
      fr: ["memory"],
    });
  });
});
