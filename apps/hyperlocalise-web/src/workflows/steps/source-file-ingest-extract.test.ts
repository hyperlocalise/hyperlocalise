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

const { extractSandboxEntriesMock } = vi.hoisted(() => ({ extractSandboxEntriesMock: vi.fn() }));

vi.mock("@/lib/translation/sandbox", () => ({ extractSandboxEntries: extractSandboxEntriesMock }));

import { extractSourceIngestEntriesStep } from "./source-file-ingest";

describe("extractSourceIngestEntriesStep", () => {
  beforeEach(() => {
    extractSandboxEntriesMock.mockReset();
  });

  it("reads the file through its import filters", async () => {
    extractSandboxEntriesMock.mockResolvedValue({ ok: true, entries: { "a.content": "Hi" } });

    await expect(
      extractSourceIngestEntriesStep("sandbox", "records.json", {
        importSettingsPath: ".hl-import-settings.json",
      }),
    ).resolves.toEqual({ "a.content": "Hi" });
    expect(extractSandboxEntriesMock).toHaveBeenCalledOnce();
    expect(extractSandboxEntriesMock).toHaveBeenCalledWith(
      "sandbox",
      "records.json",
      expect.objectContaining({ importSettingsPath: ".hl-import-settings.json" }),
    );
  });

  it("keeps the unfiltered reading when the filters read nothing", async () => {
    extractSandboxEntriesMock
      .mockResolvedValueOnce({ ok: true, entries: {} })
      .mockResolvedValueOnce({ ok: true, entries: { "a.content": "Hi", "a.note": "Note" } });

    await expect(
      extractSourceIngestEntriesStep("sandbox", "records.json", {
        importSettingsPath: ".hl-import-settings.json",
      }),
    ).resolves.toEqual({ "a.content": "Hi", "a.note": "Note" });
    expect(extractSandboxEntriesMock).toHaveBeenLastCalledWith(
      "sandbox",
      "records.json",
      expect.objectContaining({ importSettingsPath: undefined }),
    );
  });
});
