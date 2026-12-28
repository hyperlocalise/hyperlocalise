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

const translationFile = vi.hoisted(() => ({ read: vi.fn(), extract: vi.fn(), render: vi.fn() }));
vi.mock("@/lib/go-svc/go-svc-server-client", () => ({
  createGoSvcServerClient: () => ({ translationFile }),
}));

import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";

import {
  bilingualDocumentAsXliff,
  readBilingualDocument,
  renderBilingualDocument,
} from "./bilingual-document";

beforeEach(() => vi.resetAllMocks());

describe("readBilingualDocument", () => {
  it("tells which Trados file to use when this one is not segmented", async () => {
    translationFile.read.mockRejectedValue(
      new GoSvcClientError({ code: "file_not_segmented", message: "", status: 422 }),
    );
    await expect(
      readBilingualDocument({ filename: "a.sdlxliff", content: new Uint8Array() }),
    ).rejects.toThrow(/parser error: it is not split into segments/);
  });

  it("does not blame the file when go-svc is down", async () => {
    const error = new GoSvcClientError({ code: "network", message: "down", status: null });
    translationFile.read.mockRejectedValue(error);
    await expect(
      readBilingualDocument({ filename: "a.sdlxliff", content: new Uint8Array() }),
    ).rejects.toBe(error);
  });
});

describe("bilingualDocumentAsXliff", () => {
  it("keeps keys and inline tags", () => {
    const xliff = bilingualDocumentAsXliff({
      sourceTexts: { 'a"&#segment=1': 'Only <x id="6"></x> &amp; left' },
      sourceLocale: "en",
    });
    expect(xliff).toContain(
      '<trans-unit id="a&quot;&amp;#segment=1"><source>Only <x id="6"></x> &amp; left</source></trans-unit>',
    );
    expect(xliff).toContain('source-language="en"');
  });
});

describe("renderBilingualDocument", () => {
  it("leaves out strings the job did not translate", async () => {
    translationFile.extract.mockResolvedValue({ a: "Un.", b: "Two." });
    translationFile.render.mockResolvedValue({ blob: new Blob(["done"]), warningCount: 0 });

    const content = await renderBilingualDocument({
      filename: "menu.sdlxliff",
      template: new Uint8Array(),
      translatedXliff: new Uint8Array(),
      sourceTexts: { a: "One.", b: "Two." },
      sourceLocale: "en",
      targetLocale: "fr",
      approvedKeys: ["a"],
    });

    expect(new TextDecoder().decode(content)).toBe("done");
    expect(translationFile.render.mock.calls[0]![0].request).toMatchObject({
      sourcePath: "menu.sdlxliff",
      values: { a: "Un." },
      approvedKeys: ["a"],
    });
  });
});
