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

import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { isErr, isOk } from "@/lib/primitives/result/results";

// oxlint-disable-next-line no-control-regex
const HTML_PLACEHOLDER = /\x1eHLHTPH_[0-9A-F]{12}_\d+\x1f/g;
const extractMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/go-svc/go-svc-server-client", () => ({
  createGoSvcServerClient: () => ({ translationFile: { extract: extractMock } }),
}));

import { extractHtmlIngestEntries } from "./html-ingest-entries";
import { normalizeImportSettings } from "./source-file-import-settings-schema";
import { normalizeSegmentationSettings } from "./source-file-segmentation-schema";
import {
  buildTextTranslationAsSource,
  readTextSourceTexts,
} from "./translation-as-source-text-file";

beforeEach(() => {
  extractMock.mockReset();
});

describe("buildTextTranslationAsSource", () => {
  it("writes JSON translations in place, keeping key paths, comments and other fields", () => {
    const template = Buffer.from(
      [
        "{",
        "  // shown on the home page",
        '  "home": { "title": "欢迎", "items": ["一", "二"] },',
        '  "cta": { "text": "注册 {count} 个席位", "maxLength": 30, "note": "按钮" }',
        "}",
        "",
      ].join("\n"),
    );

    const built = buildTextTranslationAsSource({
      sourcePath: "locales/en-US.jsonc",
      template,
      translations: {
        "home.title": "Welcome",
        "home.items[0]": "One",
        "home.items[1]": "Two",
        "cta.text": "Sign up for {count} seats",
      },
    });

    expect(isOk(built)).toBe(true);
    if (isErr(built)) return;
    expect(built.value.contentType).toBe("application/json");
    expect(built.value.content.toString("utf8")).toBe(
      [
        "{",
        "  // shown on the home page",
        '  "home": { "title": "Welcome", "items": ["One", "Two"] },',
        '  "cta": { "text": "Sign up for {count} seats", "maxLength": 30, "note": "按钮" }',
        "}",
        "",
      ].join("\n"),
    );
  });

  it("writes a FormatJS catalog's message by its id and keeps its description", () => {
    const built = buildTextTranslationAsSource({
      sourcePath: "lang/en.json",
      template: Buffer.from('{"greeting":{"defaultMessage":"你好","description":"Header"}}'),
      translations: { greeting: "Hello" },
    });

    expect(isOk(built) && built.value.content.toString("utf8")).toBe(
      '{"greeting":{"defaultMessage":"Hello","description":"Header"}}',
    );
  });

  it("writes HTML translations so the file reads back with the same keys", () => {
    const html = "<html><body><h1>欢迎</h1><p>请<a href='/x'>登录</a>继续。</p></body></html>";
    const sourceEntries = extractHtmlIngestEntries(html);
    // Sentence keys carry inline tags as placeholders; a translation must keep them.
    const english = Object.fromEntries(
      Object.entries(sourceEntries).map(([key, value], index) => [
        key,
        `English ${index}${(value.match(HTML_PLACEHOLDER) ?? []).join("")}`,
      ]),
    );

    const built = buildTextTranslationAsSource({
      sourcePath: "site/en/index.html",
      template: Buffer.from(html),
      translations: english,
    });

    expect(isOk(built)).toBe(true);
    if (isErr(built)) return;
    expect(built.value.contentType).toBe("text/html");
    expect(extractHtmlIngestEntries(built.value.content.toString("utf8"))).toEqual(english);
  });

  it("refuses split and joined segments, other formats and unreadable JSON", () => {
    const cannotWrite = { code: "file_cannot_be_written" };
    const refused = (
      sourcePath: string,
      template: string,
      translations: Record<string, string>,
    ) => {
      const built = buildTextTranslationAsSource({
        sourcePath,
        template: Buffer.from(template),
        translations,
      });
      return isErr(built) ? built.error : null;
    };

    expect(
      refused("en.json", '{"a":"一。二。"}', { "a#srx.0": "One.", "a#srx.1": "Two." }),
    ).toEqual(cannotWrite);
    expect(
      refused("en.html", "<p>一</p><p>二</p>", { "html.p#join.html.p[1]": "One, two" }),
    ).toEqual(cannotWrite);
    expect(refused("en.yaml", "a: 一", { a: "One" })).toEqual(cannotWrite);
    expect(refused("en.json", '{"a":', { a: "One" })).toEqual(cannotWrite);
  });
});

describe("readTextSourceTexts", () => {
  it("reads through go-svc with the destination's segmentation and keys as ingest does", async () => {
    extractMock.mockResolvedValue({
      "home.title": "Welcome",
      cta: { text: "Sign up", maxLength: 20 },
    });

    const read = await readTextSourceTexts({
      sourcePath: "locales/en-US.json",
      content: Buffer.from('{"home":{"title":"Welcome"},"cta":"Sign up"}'),
      importSettings: undefined,
      segmentation: normalizeSegmentationSettings({ enabled: true, template: "default" }),
    });

    expect(isOk(read) && read.value).toEqual({ "home.title": "Welcome", cta: "Sign up" });
    expect(extractMock).toHaveBeenCalledWith(
      expect.objectContaining({
        request: { sourcePath: "locales/en-US.json", srx: "default" },
      }),
      expect.anything(),
    );
  });

  it("sends custom segmentation rules inline and applies JSON import settings", async () => {
    // go-svc applies the JSON filters, so it answers with the included strings only.
    extractMock.mockResolvedValue({ "items.title": { text: "Title", context: "Ignored" } });
    const settings = normalizeImportSettings({
      json: { keyPaths: [], excludeKeyPaths: [], contextFields: ["note"] },
    } as never);

    const read = await readTextSourceTexts({
      sourcePath: "en.json",
      content: Buffer.from('{"items":{"title":"Title","note":"Ignored"}}'),
      importSettings: settings,
      segmentation: normalizeSegmentationSettings({
        enabled: true,
        template: "custom",
        customSrxXml: "<srx/>",
      }),
    });

    expect(extractMock).toHaveBeenCalledWith(
      expect.objectContaining({
        request: {
          sourcePath: "en.json",
          srxXml: "<srx/>",
          importSettings: expect.objectContaining({
            json: expect.objectContaining({ contextFields: ["note"] }),
          }),
        },
      }),
      expect.anything(),
    );
    expect(isOk(read) && read.value).toEqual({ "items.title": "Title" });
  });

  it("reports a file go-svc cannot read apart from go-svc not answering", async () => {
    const read = () =>
      readTextSourceTexts({
        sourcePath: "en.json",
        content: Buffer.from("{"),
        importSettings: undefined,
        segmentation: normalizeSegmentationSettings(null),
      });

    extractMock.mockRejectedValue(
      new GoSvcClientError({ code: "extract_failed", message: "unreadable", status: 422 }),
    );
    const unreadable = await read();
    expect(isErr(unreadable) && unreadable.error).toEqual({ code: "read_failed" });

    extractMock.mockRejectedValue(
      new GoSvcClientError({ code: "network_error", message: "Unable to reach go-svc" }),
    );
    const unreachable = await read();
    expect(isErr(unreachable) && unreachable.error).toEqual({ code: "reader_unavailable" });
  });
});
