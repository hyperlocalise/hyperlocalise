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

import type { Distribution } from "@/packages/releases/browsing-distributions/distribution";

import {
  draftFromDistribution,
  formatChangesFromPublished,
  isDestinationLocked,
  isDraftValid,
  removedValues,
  settingsPatch,
} from "./distribution-settings";

const distribution: Distribution = {
  id: "dist_1",
  name: "Web",
  publicHash: "a".repeat(32),
  format: "json",
  branchName: "main",
  fileIds: ["file_1", "file_2"],
  locales: ["fr-FR", "de-DE"],
  destinationId: null,
  destinationName: "Hyperlocalise CDN",
  manifestUrl: null,
  revokedAt: null,
  latestRelease: null,
};

describe("distribution settings model", () => {
  it("patches only the fields that changed, ignoring order", () => {
    const saved = draftFromDistribution(distribution);
    expect(
      settingsPatch(saved, { ...saved, fileIds: ["file_2", "file_1"], name: " Web " }),
    ).toEqual({});
    expect(
      settingsPatch(saved, {
        ...saved,
        name: "Web app ",
        locales: ["fr-FR"],
        format: "ios_strings",
      }),
    ).toEqual({ name: "Web app", locales: ["fr-FR"], format: "ios_strings" });
  });

  it("lists removed values and validates the draft", () => {
    expect(removedValues(["fr-FR", "de-DE", "ja-JP"], ["de-DE"])).toEqual(["fr-FR", "ja-JP"]);
    const saved = draftFromDistribution(distribution);
    expect(isDraftValid(saved)).toBe(true);
    expect(isDraftValid({ ...saved, name: "  " })).toBe(false);
    expect(isDraftValid({ ...saved, locales: [] })).toBe(false);
  });

  it("compares the format with the published one and locks live destinations", () => {
    expect(formatChangesFromPublished(distribution, "android_xml")).toBe(false);
    expect(isDestinationLocked(distribution)).toBe(false);
    const live: Distribution = {
      ...distribution,
      latestRelease: {
        releasedAt: "2026-12-01T00:00:00.000Z",
        status: "success",
        published: { format: "json", locales: ["fr-FR"], files: ["/a.json"] },
      },
    };
    expect(formatChangesFromPublished(live, "json")).toBe(false);
    expect(formatChangesFromPublished(live, "android_xml")).toBe(true);
    expect(isDestinationLocked(live)).toBe(true);
  });
});
