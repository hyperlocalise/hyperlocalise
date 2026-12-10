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
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vite-plus/test";

import { extractTarFiles, extractTarGzFiles } from "./gitlab-egress";

function tarEntry(name: string, content: Buffer): Buffer {
  const header = Buffer.alloc(512);
  header.write(name, 0, "utf8");
  header.write(content.length.toString(8).padStart(11, "0"), 124, "utf8");
  header[156] = "0".charCodeAt(0);
  const padding = Buffer.alloc((512 - (content.length % 512)) % 512);
  return Buffer.concat([header, content, padding]);
}

describe("gitlab egress", () => {
  it("extracts regular files and rejects escapes", () => {
    const tar = Buffer.concat([
      tarEntry("a.txt", Buffer.from("hello")),
      tarEntry("sub/b.txt", Buffer.from("world")),
    ]);
    const files = extractTarFiles(tar);
    expect(files.map((file) => file.path).sort()).toEqual(["a.txt", "sub/b.txt"]);
    expect(() => extractTarFiles(tarEntry("../escape.txt", Buffer.from("x")))).toThrow();
    expect(() => extractTarFiles(tarEntry("/abs.txt", Buffer.from("x")))).toThrow();
  });

  it("round-trips through gzip", () => {
    const tar = Buffer.concat([tarEntry("a.txt", Buffer.from("hello"))]);
    const files = extractTarGzFiles(gzipSync(tar));
    expect(files).toHaveLength(1);
  });
});
