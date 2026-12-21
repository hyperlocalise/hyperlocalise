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

import { hyperlabExperimentsFixture } from "./hyperlab.fixture";
import {
  LIFECYCLE_ACTIONS,
  draftIssues,
  experimentState,
  filterExperiments,
  localeCoverage,
} from "./hyperlab-experiment-state";

const window = { startAt: "2026-06-01T00:00:00.000Z", endAt: "2026-07-01T00:00:00.000Z" };
const at = (iso: string) => new Date(iso).getTime();

function pack(overrides: Record<string, unknown> = {}) {
  return {
    name: "Strings",
    format: "json",
    revoked: false,
    releaseSequence: 1,
    locales: ["fr-FR", "ja-JP"],
    ...overrides,
  };
}

describe("experimentState", () => {
  it("tells what visitors get from the saved status and the schedule", () => {
    const active = { status: "active" as const, ...window };
    expect(experimentState(active, at("2026-05-01T00:00:00Z"))).toBe("scheduled");
    expect(experimentState(active, at("2026-06-15T00:00:00Z"))).toBe("running");
    expect(experimentState(active, at("2026-08-01T00:00:00Z"))).toBe("ended");
    expect(experimentState({ ...active, status: "draft" }, at("2026-06-15T00:00:00Z"))).toBe(
      "draft",
    );
  });

  it("never offers to delete or archive an experiment visitors get", () => {
    expect(LIFECYCLE_ACTIONS.running).toEqual(["end", "return_to_draft"]);
    expect(LIFECYCLE_ACTIONS.archived).toEqual(["restore", "delete"]);
  });
});

describe("filterExperiments", () => {
  it("lists an experiment under every project it uses, and flag-only ones in the workspace", () => {
    const [linked, flagOnly] = hyperlabExperimentsFixture;
    const shared = { ...linked, projectIds: ["prj_store", "prj_app"] };
    const all = [shared, flagOnly];
    for (const projectId of ["prj_store", "prj_app"]) {
      expect(filterExperiments(all, { state: "all", projectId })).toEqual([shared]);
    }
    expect(filterExperiments(all, { state: "all", projectId: null })).toEqual(all);
    expect(filterExperiments(all, { state: "archived", projectId: null })).toEqual([]);
  });
});

describe("draftIssues", () => {
  const control = {
    key: "control",
    isControl: true,
    rolloutPercentage: 5000,
    flags: 1,
    enabledFlags: 1,
    pack: null,
  };

  it("lets a test without content through", () => {
    const variants = [control, { ...control, key: "b", isControl: false }];
    expect(draftIssues({ endAt: null, variants })).toEqual([]);
  });

  it("blocks revoked and unpublished content and mixed formats, and only warns about languages", () => {
    const codes = (...packs: ReturnType<typeof pack>[]) =>
      draftIssues({
        endAt: null,
        variants: packs.map((item, index) => ({
          ...control,
          key: `v${index}`,
          isControl: index === 0,
          pack: item,
        })),
      }).map((issue) => [issue.code, issue.blocking]);

    expect(codes(pack({ revoked: true }))).toEqual([["pack_revoked", true]]);
    expect(codes(pack({ releaseSequence: null, locales: [] }))).toEqual([
      ["pack_unpublished", true],
    ]);
    expect(codes(pack(), pack({ format: "arb" }))).toEqual([["pack_format_mismatch", true]]);
    expect(codes(pack(), pack({ locales: ["fr-FR"] }))).toEqual([["pack_locale_limited", false]]);
  });
});

it("lists which versions miss a language", () => {
  expect(
    localeCoverage([
      { key: "a", pack: pack() },
      { key: "b", pack: pack({ locales: ["fr-FR"] }) },
      { key: "flags-only", pack: null },
    ]),
  ).toEqual([
    { locale: "fr-FR", missingFrom: [] },
    { locale: "ja-JP", missingFrom: ["b"] },
  ]);
});
