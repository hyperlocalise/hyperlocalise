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
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vite-plus/test";

import { getFileStorageAdapter } from "./get-file-storage-adapter";

describe("getFileStorageAdapter", () => {
  it("uses in-memory storage in tests", async () => {
    const adapter = getFileStorageAdapter();
    const result = await adapter.put({
      key: "glossary-backup.xlsx",
      body: Buffer.from("backup"),
      contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });

    expect(result.url).toBe("https://blob.example/glossary-backup.xlsx");
    const stored = await adapter.get({ keyOrUrl: "glossary-backup.xlsx" });
    expect(stored).not.toBeNull();
  });
});

describe("web app dependencies", () => {
  it("does not reach object storage from the web app", () => {
    const root = path.join(process.cwd(), "src");
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const file = path.join(dir, name);
        if (statSync(file).isDirectory()) {
          walk(file);
        } else if (
          /\.(ts|tsx)$/.test(name) &&
          /from "@vercel\/blob/.test(readFileSync(file, "utf8"))
        ) {
          offenders.push(file.slice(root.length + 1));
        }
      }
    };
    walk(root);

    expect(offenders).toEqual([]);
  });
});
