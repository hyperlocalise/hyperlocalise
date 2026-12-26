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

import { readReferenceFile } from "./reference-file-content";

afterEach(() => vi.restoreAllMocks());

describe("readReferenceFile", () => {
  it("gives a file the type its name says, whatever its uploader sent", async () => {
    const createObjectURL = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:brief");

    const content = await readReferenceFile(
      "brief.pdf",
      new Blob(["<script>"], { type: "text/html" }),
    );

    expect(content).toMatchObject({ url: "blob:brief" });
    expect((createObjectURL.mock.calls[0][0] as Blob).type).toBe("application/pdf");
  });

  it("reads UTF-8 and the UTF-16 that Excel saves", async () => {
    const utf16 = new Uint8Array([0xff, 0xfe, 0x54, 0x00, 0x69, 0x00, 0xbf, 0x1e]);
    await expect(readReferenceFile("terms.txt", new Blob([utf16]))).resolves.toMatchObject({
      text: "Ti\u1ebf",
    });
    await expect(readReferenceFile("terms.txt", new Blob(["Tiếng"]))).resolves.toMatchObject({
      text: "Tiếng",
      isCut: false,
    });
  });

  it("cuts very long text", async () => {
    const content = await readReferenceFile("log.txt", new Blob(["a".repeat(200_001)]));
    expect(content).toMatchObject({ isCut: true, text: "a".repeat(200_000) });
  });
});
