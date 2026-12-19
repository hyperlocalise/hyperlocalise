/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 */
import { describe, expect, it } from "vite-plus/test";

import { glossaryExportQuerySchema } from "./glossary-api.schema";

describe("glossaryExportQuerySchema", () => {
  it("coerces a single locales query value into an array", () => {
    expect(glossaryExportQuerySchema.parse({ locales: "fr" }).locales).toEqual(["fr"]);
    expect(glossaryExportQuerySchema.parse({ locales: ["en", "fr"] }).locales).toEqual([
      "en",
      "fr",
    ]);
  });
});
