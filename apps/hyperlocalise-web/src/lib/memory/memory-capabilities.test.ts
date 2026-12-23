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
  isMemorySearchableForExecution,
  isMemoryWritableForExecution,
} from "./memory-capabilities";

describe("execution helpers", () => {
  it("only treats active native memories as writable for background jobs", () => {
    expect(isMemoryWritableForExecution({ source: "native", status: "active" })).toBe(true);
    expect(isMemoryWritableForExecution({ source: "native", status: "archived" })).toBe(false);
    expect(isMemoryWritableForExecution({ source: "external_tms", status: "active" })).toBe(false);
  });

  it("allows searchable execution for active synced external memories with TM match", () => {
    expect(
      isMemorySearchableForExecution({
        source: "external_tms",
        status: "active",
        capabilityMode: "synced_import",
        externalProviderKind: "phrase",
      }),
    ).toBe(true);
    expect(
      isMemorySearchableForExecution({
        source: "external_tms",
        status: "active",
        capabilityMode: "reference_only",
        externalProviderKind: "phrase",
      }),
    ).toBe(false);
    expect(
      isMemorySearchableForExecution({
        source: "native",
        status: "draft",
        capabilityMode: null,
        externalProviderKind: null,
      }),
    ).toBe(false);
  });
});
