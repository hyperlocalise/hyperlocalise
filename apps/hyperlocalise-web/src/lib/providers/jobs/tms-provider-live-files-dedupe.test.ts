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
  dedupeLiveFilesBySourcePath,
  type LiveFileSourcePathRecord,
} from "./tms-provider-live-file-dedupe";

function liveFile(input: {
  sourcePath: string;
  resourceType: "file" | "key";
  externalResourceId: string;
  revision?: string | null;
}): LiveFileSourcePathRecord {
  return {
    sourcePath: input.sourcePath,
    provider: {
      resourceType: input.resourceType,
      externalResourceId: input.externalResourceId,
      revision: input.revision ?? null,
    },
  };
}

describe("dedupeLiveFilesBySourcePath", () => {
  it("keeps one file per source path", () => {
    const files = dedupeLiveFilesBySourcePath([
      liveFile({
        sourcePath: "service/specialty/en/long-term-care-clinician.md",
        resourceType: "file",
        externalResourceId: "upload-1",
      }),
      liveFile({
        sourcePath: "service/specialty/en/long-term-care-clinician.md",
        resourceType: "file",
        externalResourceId: "upload-2",
        revision: "2026-05-02T00:00:00Z",
      }),
    ]);

    expect(files).toHaveLength(1);
    expect(files[0]?.provider?.externalResourceId).toBe("upload-2");
  });

  it("prefers file resources over key resources for the same path", () => {
    const files = dedupeLiveFilesBySourcePath([
      liveFile({
        sourcePath: "locales/en-US/home.json",
        resourceType: "key",
        externalResourceId: "key-1",
      }),
      liveFile({
        sourcePath: "locales/en-US/home.json",
        resourceType: "file",
        externalResourceId: "upload-1",
      }),
    ]);

    expect(files).toHaveLength(1);
    expect(files[0]?.provider?.resourceType).toBe("file");
    expect(files[0]?.provider?.externalResourceId).toBe("upload-1");
  });

  it("leaves out the strings of a listed file, and keeps strings without one", () => {
    const files = dedupeLiveFilesBySourcePath([
      liveFile({ sourcePath: "web/app.json", resourceType: "file", externalResourceId: "f1" }),
      liveFile({
        sourcePath: "web/app.json/keys/h1",
        resourceType: "key",
        externalResourceId: "k1",
      }),
      liveFile({ sourcePath: "keys/cart.pay", resourceType: "key", externalResourceId: "k2" }),
    ]);

    expect(files.map((file) => file.sourcePath)).toEqual(["web/app.json", "keys/cart.pay"]);
  });
});
