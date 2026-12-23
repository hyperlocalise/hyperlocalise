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

import { createDefaultConfig } from "../catalog/node-catalog";
import { visualNodeConfigSchema } from "./definition-schema";

describe("AI translate configuration", () => {
  const base = createDefaultConfig("action.machine_translate");

  it("keeps the workspace default when no model is named", () => {
    expect(visualNodeConfigSchema.safeParse(base).success).toBe(true);
  });

  it("accepts Lara only with its managed source, and keeps the source", () => {
    const model = { source: "managed", provider: "lara", id: "lara" };
    expect(visualNodeConfigSchema.parse({ ...base, model })).toMatchObject({ model });
    expect(
      visualNodeConfigSchema.safeParse({ ...base, model: { provider: "lara", id: "lara" } })
        .success,
    ).toBe(false);
  });

  it("accepts a model the provider's catalogue lists, and no other", () => {
    expect(
      visualNodeConfigSchema.safeParse({
        ...base,
        model: { provider: "anthropic", id: "claude-sonnet-5" },
      }).success,
    ).toBe(true);
    expect(
      visualNodeConfigSchema.safeParse({
        ...base,
        model: { provider: "anthropic", id: "gpt-5" },
      }).success,
    ).toBe(false);
  });
});
