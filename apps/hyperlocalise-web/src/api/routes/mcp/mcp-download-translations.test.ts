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
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { err, ok } from "@/lib/primitives/result/results";

const { loadDownload } = vi.hoisted(() => ({ loadDownload: vi.fn() }));

vi.mock("@/lib/projects/files/project-translation-file-download", () => ({
  loadProjectTranslationFileDownload: loadDownload,
}));

import { downloadMcpTranslations } from "./mcp-download-translations";
import { mcpDownloadTranslationsInputSchema } from "./mcp-download-translations.schema";

const INPUT = {
  organizationId: "org_1",
  projectId: "project_1",
  sourcePath: "docs/guide.md",
  locale: "fr-FR",
};

function file(
  content: string | Uint8Array | ReadableStream,
  contentType: string,
  headers: Record<string, string> = {},
) {
  return ok({
    content: typeof content === "string" ? new TextEncoder().encode(content) : content,
    contentType,
    filename: "guide-fr-FR.md",
    sandbox: false,
    headers,
  });
}

describe("downloadMcpTranslations", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("returns Markdown as text", async () => {
    loadDownload.mockResolvedValue(file("# Bonjour\n", "text/markdown; charset=utf-8"));

    expect(await downloadMcpTranslations(INPUT)).toEqual({
      ok: true,
      value: {
        filename: "guide-fr-FR.md",
        contentType: "text/markdown; charset=utf-8",
        locale: "fr-FR",
        sourcePath: "docs/guide.md",
        contentEncoding: "utf8",
        content: "# Bonjour\n",
        totalLength: 10,
        nextOffset: null,
        contentHash: expect.stringMatching(/^[0-9a-f]{64}$/),
      },
    });
  });

  it("returns the file as the app writes it, in the source file's structure", async () => {
    const written = '{"greeting":{"defaultMessage":"Bonjour"}}';
    loadDownload.mockResolvedValue(file(written, "application/octet-stream"));

    const result = await downloadMcpTranslations({
      ...INPUT,
      sourcePath: "lang/en-US.json",
      approvedOnly: true,
      skipUntranslatedStrings: true,
    });

    expect(result).toMatchObject({ value: { contentEncoding: "utf8", content: written } });
    expect(loadDownload).toHaveBeenCalledWith({
      ...INPUT,
      sourcePath: "lang/en-US.json",
      approvedOnly: true,
      skipUntranslatedStrings: true,
    });
  });

  it("reads a large file in parts that add up to it", async () => {
    const whole = "Größe 😀 fin";
    loadDownload.mockImplementation(async () => file(whole, "text/markdown"));

    const parts: string[] = [];
    let offset: number | null = 0;
    let contentHash: string | undefined;
    while (offset !== null) {
      const result = await downloadMcpTranslations({ ...INPUT, offset, limit: 7, contentHash });
      if (!result.ok) throw new Error(result.error);
      expect(result.value.totalLength).toBe(whole.length);
      // An emoji cut in two would not survive as JSON text.
      expect(result.value.content.isWellFormed()).toBe(true);
      parts.push(result.value.content);
      offset = result.value.nextOffset;
      contentHash = result.value.contentHash;
    }
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.join("")).toBe(whole);

    expect(await downloadMcpTranslations({ ...INPUT, offset: 500 })).toMatchObject({
      value: { content: "", nextOffset: null },
    });
  });

  it("refuses the next part of a file that changed", async () => {
    loadDownload.mockResolvedValueOnce(file("Bonjour, monde", "text/markdown"));
    const first = await downloadMcpTranslations({ ...INPUT, limit: 7 });
    if (!first.ok) throw new Error(first.error);
    loadDownload.mockResolvedValueOnce(file("Salut, monde", "text/markdown"));

    expect(
      await downloadMcpTranslations({
        ...INPUT,
        limit: 7,
        offset: first.value.nextOffset!,
        contentHash: first.value.contentHash,
      }),
    ).toMatchObject({ ok: false, error: "file_changed" });
  });

  it("takes an offset only with the hash of the earlier part", () => {
    const input = { projectId: "project_1", sourcePath: "docs/guide.md", locale: "fr-FR" };
    const accepts = (part: object) =>
      mcpDownloadTranslationsInputSchema.safeParse({ ...input, ...part }).success;

    expect(accepts({})).toBe(true);
    expect(accepts({ offset: 5 })).toBe(false);
    expect(accepts({ offset: 5, contentHash: "abc" })).toBe(true);
  });

  it("does not return a large file whole unless asked", async () => {
    loadDownload.mockResolvedValue(file("a".repeat(250_000), "text/markdown"));

    expect(await downloadMcpTranslations(INPUT)).toMatchObject({
      value: { totalLength: 250_000, nextOffset: 100_000 },
    });
  });

  it("returns a CSV as text when the browser called it an Excel file", async () => {
    loadDownload.mockResolvedValue(file("key,text\n", "application/vnd.ms-excel"));

    expect(await downloadMcpTranslations({ ...INPUT, sourcePath: "strings.csv" })).toMatchObject({
      value: { contentEncoding: "utf8", content: "key,text\n" },
    });
  });

  it.each([
    [
      "a PDF whose bytes are text",
      new TextEncoder().encode("%PDF-1.4"),
      "application/pdf",
      "a.pdf",
    ],
    [
      "bytes that are not text",
      new Uint8Array([0xff, 0xfe, 0x00]),
      "application/octet-stream",
      "a.md",
    ],
  ])("returns %s as base64", async (_name, content, contentType, sourcePath) => {
    loadDownload.mockResolvedValue(file(content, contentType));

    expect(await downloadMcpTranslations({ ...INPUT, sourcePath })).toMatchObject({
      value: { contentEncoding: "base64", content: Buffer.from(content).toString("base64") },
    });
  });

  it("lists the PDF blocks that did not fit", async () => {
    loadDownload.mockResolvedValue(
      file("%PDF-1.4", "application/pdf", {
        "X-Hyperlocalise-Overflow-Keys": "page-1#3,page-2#1",
      }),
    );

    expect(await downloadMcpTranslations(INPUT)).toMatchObject({
      value: { overflowKeys: ["page-1#3", "page-2#1"] },
    });
  });

  it("refuses a picture without reading it", async () => {
    const stream = new Blob(["png"]).stream();
    const cancel = vi.spyOn(stream, "cancel");
    loadDownload.mockResolvedValue(file(stream, "image/png"));

    expect(await downloadMcpTranslations(INPUT)).toMatchObject({
      ok: false,
      error: "unsupported_binary_download",
    });
    expect(cancel).toHaveBeenCalledOnce();
  });

  it.each([
    [{ code: "source_file_not_found" }, "source_file_not_found"],
    [{ code: "file_variant_not_found" }, "translations_not_found"],
    [{ code: "translation_file_unavailable" }, "translation_file_unavailable"],
    [{ code: "pdf_script_unsupported", message: "Script" }, "pdf_script_unsupported"],
    [
      { code: "export_failed", errorCode: "office_export_failed", message: "Failed" },
      "office_export_failed",
    ],
  ])("names the failure %j", async (failure, error) => {
    loadDownload.mockResolvedValue(err(failure));
    expect(await downloadMcpTranslations(INPUT)).toMatchObject({
      ok: false,
      error,
      message: expect.any(String),
    });
  });
});
