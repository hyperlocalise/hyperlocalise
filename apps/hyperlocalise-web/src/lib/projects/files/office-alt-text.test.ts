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

const extract = vi.hoisted(() => vi.fn());
vi.mock("@/lib/go-svc/go-svc-server-client", () => ({
  createGoSvcServerClient: () => ({ translationFile: { extract } }),
}));

import { readOfficeWithAltText } from "./office-alt-text";
import { defaultRepositorySourceFileImportSettings } from "./source-file-import-settings-schema";

const importSettings = {
  ...defaultRepositorySourceFileImportSettings(),
  office: { altText: true },
};
const read = () =>
  readOfficeWithAltText({
    content: new Uint8Array([1]),
    sourcePath: "decks/launch.pptx",
    importSettings,
  });

beforeEach(() => {
  extract.mockReset();
});

describe("readOfficeWithAltText", () => {
  it("reads the file with its import settings", async () => {
    const entries = { "ppt/slides/slide1.xml#alt:2": { text: "The team at the lake" } };
    extract.mockResolvedValue(entries);
    await expect(read()).resolves.toMatchObject(entries);
    expect(extract.mock.calls[0]![0].request).toEqual({
      sourcePath: "decks/launch.pptx",
      importSettings,
    });
  });

  it("says when the file cannot be read, and leaves other failures to a retry", async () => {
    const failure = (status: number) =>
      new GoSvcClientError({ code: "extract_failed", message: "no", status });
    extract.mockRejectedValueOnce(failure(422));
    await expect(read()).rejects.toThrow(/failed to extract entries.*not a valid Word/);
    const unavailable = failure(503);
    extract.mockRejectedValueOnce(unavailable);
    await expect(read()).rejects.toBe(unavailable);
  });
});
