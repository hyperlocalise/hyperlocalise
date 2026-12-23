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
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vite-plus/test";

/**
 * Job change events are recorded by `insertJobs` and `updateJobs`, in the same transaction as the
 * write. A job written any other way changes without telling outbound webhooks or Job changed
 * workflows, so this test fails on every other write to `jobs` in the app's source.
 */
const SRC_ROOT = path.resolve(import.meta.dirname, "../..");
const ALLOWED = new Set([
  path.join("lib", "job-change-events", "job-writes.ts"),
  // Test-only stand-in for job-writes.ts, for unit tests with a fake database.
  path.join("test", "mocks", "job-writes-passthrough.ts"),
]);
const SKIPPED_SUFFIXES = [".test.ts", ".test.tsx", ".fixture.ts", ".stories.tsx", ".d.ts"];
const DIRECT_WRITE_PATTERNS = [
  /\.(?:update|insert)\(\s*(?:schema\.)?jobs\s*\)/,
  /\b(?:UPDATE|INSERT\s+INTO)\s+"?jobs"?\s/i,
];

function listSourceFiles(dir: string, go = false): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!["node_modules", ".git", "vendor", "dist", ".next"].includes(entry.name))
        results.push(...listSourceFiles(fullPath, go));
    } else if (
      (go
        ? entry.name.endsWith(".go") && !entry.name.endsWith("_test.go")
        : /\.(?:ts|tsx)$/.test(entry.name)) &&
      !SKIPPED_SUFFIXES.some((suffix) => entry.name.endsWith(suffix))
    ) {
      results.push(fullPath);
    }
  }
  return results;
}

describe("job writes", () => {
  it("advances versions in every Go SQL job writer, including the shared worker writer", () => {
    const root = path.resolve(SRC_ROOT, "../../..");
    const files = ["internal", "apps"].flatMap((dir) =>
      listSourceFiles(path.join(root, dir), true),
    );
    const offenders = files.flatMap((file) => {
      const literals =
        readFileSync(file, "utf8")
          .replace(/^\s*\/\/.*$/gm, "")
          .match(/`[^`]*`/g) ?? [];
      return literals.flatMap((literal) => {
        const write = /\bupdate\s+jobs\s+(?:j\s+)?set\s+/i.exec(literal);
        if (!write) return [];
        const assignments = literal.slice(write.index + write[0].length);
        return /^version\s*=\s*(?:j\.)?version\s*\+\s*1\s*,/i.test(assignments)
          ? []
          : [path.relative(root, file)];
      });
    });
    expect(offenders).toEqual([]);
  });
  it("go through insertJobs and updateJobs", () => {
    const offenders = listSourceFiles(SRC_ROOT).flatMap((file) => {
      const relative = path.relative(SRC_ROOT, file);
      if (ALLOWED.has(relative)) {
        return [];
      }
      return readFileSync(file, "utf8")
        .split("\n")
        .flatMap((line, index) =>
          DIRECT_WRITE_PATTERNS.some((pattern) => pattern.test(line))
            ? [`${relative}:${index + 1}: ${line.trim()}`]
            : [],
        );
    });

    expect(offenders).toEqual([]);
  });
});
