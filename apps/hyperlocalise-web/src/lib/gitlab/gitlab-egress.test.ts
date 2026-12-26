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

import {
  GITLAB_EGRESS_GIT_MAX_BYTES,
  GITLAB_EGRESS_GIT_MAX_FILES,
  GITLAB_EGRESS_MAX_BYTES,
  extractTarFiles,
  extractTarGzFiles,
} from "./gitlab-egress";

function tarEntry(name: string, content: Buffer, typeflag = "0", mode = 0o644): Buffer {
  const header = Buffer.alloc(512);
  header.write(name, 0, "utf8");
  header.write(mode.toString(8).padStart(7, "0"), 100, "utf8");
  header.write(content.length.toString(8).padStart(11, "0"), 124, "utf8");
  header[156] = typeflag.charCodeAt(0);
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

  it("applies PAX path records to the next entry", () => {
    const path = "locales/日本語/messages.json";
    // Each record is "<length> key=value\n", where <length> counts its own digits too.
    const record = (key: string, value: string) => {
      const bodyBytes = Buffer.byteLength(` ${key}=${value}\n`);
      let length = bodyBytes + String(bodyBytes).length;
      length = bodyBytes + String(length).length;
      return Buffer.from(`${length} ${key}=${value}\n`);
    };
    const pax = Buffer.concat([record("mtime", "1700000000"), record("path", path)]);
    const tar = Buffer.concat([
      tarEntry("PaxHeaders.0/messages.json", pax, "x"),
      tarEntry("locales/???/messages.json", Buffer.from("{}")),
      tarEntry("after.txt", Buffer.from("x")),
    ]);

    expect(extractTarFiles(tar).map((file) => file.path)).toEqual([path, "after.txt"]);
  });

  it("applies GNU long names to the next entry", () => {
    const longPath = `${"segment/".repeat(20)}messages.json`;
    const tar = Buffer.concat([
      tarEntry("././@LongLink", Buffer.from(`${longPath}\0`), "L"),
      tarEntry(longPath.slice(0, 99), Buffer.from("{}")),
    ]);

    expect(extractTarFiles(tar).map((file) => file.path)).toEqual([longPath]);
  });

  it("keeps executable bits and the git directory", () => {
    const tar = Buffer.concat([
      tarEntry("build.sh", Buffer.from("#!/bin/sh"), "0", 0o755),
      tarEntry(".git/HEAD", Buffer.from("ref: refs/heads/main\n")),
    ]);

    expect(extractTarFiles(tar).map(({ path, mode }) => ({ path, mode }))).toEqual([
      { path: "build.sh", mode: 0o755 },
      { path: ".git/HEAD", mode: 0o644 },
    ]);
  });

  it("counts the git directory apart from the repository's own files", () => {
    // Together these pass the 50 MiB file budget; each fits its own budget.
    const tar = Buffer.concat([
      tarEntry(".git/objects/pack/pack-1.pack", Buffer.alloc(GITLAB_EGRESS_GIT_MAX_BYTES - 1)),
      tarEntry("assets/data.bin", Buffer.alloc(GITLAB_EGRESS_MAX_BYTES - 1)),
    ]);

    expect(extractTarFiles(tar).map((file) => file.path)).toEqual([
      ".git/objects/pack/pack-1.pack",
      "assets/data.bin",
    ]);
  });

  it("rejects git history over its own byte limit", () => {
    const tar = tarEntry(
      ".git/objects/pack/pack-1.pack",
      Buffer.alloc(GITLAB_EGRESS_GIT_MAX_BYTES + 1),
    );

    expect(() => extractTarFiles(tar)).toThrow("gitlab repository history is too large");
  });

  it("rejects repository files over the byte limit", () => {
    const tar = tarEntry("assets/data.bin", Buffer.alloc(GITLAB_EGRESS_MAX_BYTES + 1));

    expect(() => extractTarFiles(tar)).toThrow("gitlab repository is too large");
  });

  it("rejects git history over its own file limit", () => {
    const tar = Buffer.concat(
      Array.from({ length: GITLAB_EGRESS_GIT_MAX_FILES + 1 }, (_, index) =>
        tarEntry(`.git/refs/r${index}`, Buffer.from("x")),
      ),
    );

    expect(() => extractTarFiles(tar)).toThrow("gitlab repository history has too many files");
  });

  it("does not count .github or .gitignore as git history", () => {
    const tar = Buffer.concat([
      tarEntry(".github/workflows/ci.yml", Buffer.alloc(GITLAB_EGRESS_GIT_MAX_BYTES + 1)),
      tarEntry(".gitignore", Buffer.from("node_modules")),
    ]);

    expect(extractTarFiles(tar)).toHaveLength(2);
  });

  it("round-trips through gzip", () => {
    const tar = Buffer.concat([tarEntry("a.txt", Buffer.from("hello"))]);
    const files = extractTarGzFiles(gzipSync(tar));
    expect(files).toHaveLength(1);
  });
});
