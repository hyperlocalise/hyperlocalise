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
import { join } from "node:path";

import { describe, expect, it } from "vite-plus/test";

import {
  getTmsProvider,
  listTmsProviderParityRows,
  tmsProviders,
} from "@/lib/providers/adapters/tms-provider-registry";
import { TmsProvider, tmsProviderFeatureIds } from "@/lib/providers/contracts/tms-provider";

const providerKinds = ["crowdin", "phrase", "lokalise", "smartling"] as const;

describe("tmsProviders", () => {
  it("registers all known providers as TmsProvider instances", () => {
    for (const kind of providerKinds) {
      const provider = tmsProviders[kind];

      expect(provider).toBeInstanceOf(TmsProvider);
      expect(provider.kind).toBe(kind);
      expect(getTmsProvider(kind)).toBe(provider);
    }
  });

  it("exposes core operations for every provider", () => {
    for (const provider of Object.values(tmsProviders)) {
      expect(typeof provider.fetchProjects).toBe("function");
      expect(typeof provider.fetchFileKeys).toBe("function");
      expect(typeof provider.uploadSourceFile).toBe("function");
    }
  });

  it("declares every feature state in each provider class", () => {
    for (const provider of Object.values(tmsProviders)) {
      expect(Object.keys(provider.features).sort()).toEqual([...tmsProviderFeatureIds].sort());
    }
  });

  it("generates one parity row per provider feature", () => {
    const rows = listTmsProviderParityRows();

    expect(rows).toHaveLength(providerKinds.length * tmsProviderFeatureIds.length);
    for (const providerKind of providerKinds) {
      expect(rows.filter((row) => row.providerKind === providerKind)).toHaveLength(
        tmsProviderFeatureIds.length,
      );
    }
  });
});

describe("provider class boundaries", () => {
  it("keeps Crowdin provider behavior inside the concrete provider class", () => {
    const source = readFileSync(
      join(process.cwd(), "src/lib/providers/adapters/crowdin/crowdin-provider.ts"),
      "utf8",
    );

    expect(source).not.toMatch(/fetchCrowdin|pullCrowdin|pushCrowdin|uploadCrowdin|searchCrowdin/);
    expect(source).not.toContain("/smartling/");
    expect(source).not.toContain("crowdin-comment-write-back");
    expect(source).not.toContain("crowdin-project-logo");
    expect(source).not.toContain("crowdin-resource-scope");
    expect(source).not.toContain("crowdin-review-normalize");
    expect(source).not.toContain("crowdin-task-locales");
    expect(source.match(/new CrowdinApiClient/g)).toHaveLength(1);
  });
});
