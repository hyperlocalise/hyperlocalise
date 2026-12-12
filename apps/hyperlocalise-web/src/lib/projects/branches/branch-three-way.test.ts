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

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vite-plus/test";

import {
  decideBranchValue,
  type BranchBase,
  type BranchSide,
  type BranchValueDecision,
} from "./branch-three-way";

// The same cases run against DecideBranchValue in Go, so the two can't drift.
const casesPath = fileURLToPath(
  new URL(
    "../../../../../../internal/nativeproject/testdata/branch-three-way-cases.json",
    import.meta.url,
  ),
);
const cases = JSON.parse(readFileSync(casesPath, "utf8")) as Array<{
  name: string;
  base: BranchBase;
  from: BranchSide;
  to: BranchSide;
  expect: BranchValueDecision;
}>;

describe("decideBranchValue", () => {
  it("has the shared cases", () => {
    expect(cases.length).toBeGreaterThan(0);
  });

  it.each(cases.map((entry) => [entry.name, entry] as const))("%s", (_name, entry) => {
    expect(decideBranchValue(entry.base, entry.from, entry.to)).toBe(entry.expect);
  });
});
