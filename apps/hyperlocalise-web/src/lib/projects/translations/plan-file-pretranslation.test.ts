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

import { DEFAULT_PRETRANSLATION_POLICY } from "@/lib/projects/pretranslation-policy";

import { planFilePretranslation } from "./plan-file-pretranslation";

const sourceEntries = {
  exact: "Save your changes",
  fuzzy: "Save your change",
  saved: "Welcome back",
  retry: "Sign out now",
  empty: "Delete this project",
};

const base = {
  waitingKeys: [],
  sourceEntries,
  translatableKeys: Object.keys(sourceEntries),
  copySourcePrefilled: {},
  tmPrefilled: {
    exact: "Enregistrez vos modifications",
    fuzzy: "Enregistrez vos modifications",
    saved: "Bon retour (mémoire)",
    retry: "Se déconnecter maintenant",
  },
  tmScores: { exact: 100, fuzzy: 94, saved: 100, retry: 100 },
  projectPrefilled: { saved: "Bon retour", retry: "Sign out now" },
  retryKeys: ["retry"],
};

describe("planFilePretranslation", () => {
  it("keeps today's behavior with the default policy", () => {
    const plan = planFilePretranslation({ ...base, policy: DEFAULT_PRETRANSLATION_POLICY });
    expect(plan.prefilled).toEqual({
      exact: "Enregistrez vos modifications",
      fuzzy: "Enregistrez vos modifications",
      saved: "Bon retour",
      retry: "Se déconnecter maintenant",
    });
    // The project's saved translation wins over the memory, so it is not memory work.
    expect(plan.memoryKeys.sort()).toEqual(["exact", "fuzzy", "retry"]);
    // A retry key's source-copy draft gives way to the memory, so only `saved` is the project's.
    expect(plan.projectKeys).toEqual(["saved"]);
    expect(plan.approvedKeys).toEqual([]);
    expect(plan.lockKeys).toEqual([]);
    expect(plan.heldKeys).toEqual([]);
  });

  it("confirms and locks only exact memory matches", () => {
    const plan = planFilePretranslation({
      ...base,
      policy: {
        ...DEFAULT_PRETRANSLATION_POLICY,
        confirmExactMatches: true,
        lockExactMatches: true,
      },
    });
    expect(plan.approvedKeys.sort()).toEqual(["exact", "retry"]);
    expect(plan.lockKeys.sort()).toEqual(["exact", "retry"]);
  });

  it("confirms in-context (101) matches as well as exact ones, and never a 99% match", () => {
    const plan = planFilePretranslation({
      ...base,
      tmScores: { exact: 101, fuzzy: 99, saved: 100, retry: 100 },
      policy: { ...DEFAULT_PRETRANSLATION_POLICY, confirmExactMatches: true },
    });
    expect(plan.approvedKeys.sort()).toEqual(["exact", "retry"]);
  });

  it("does not lock without confirming", () => {
    const plan = planFilePretranslation({
      ...base,
      policy: { ...DEFAULT_PRETRANSLATION_POLICY, lockExactMatches: true },
    });
    expect(plan.lockKeys).toEqual([]);
  });

  it("holds the strings nothing filled for people when AI fill is off", () => {
    const plan = planFilePretranslation({
      ...base,
      policy: { ...DEFAULT_PRETRANSLATION_POLICY, aiFill: false },
    });
    expect(plan.heldKeys).toEqual(["empty"]);
    expect(plan.prefilled.empty).toBe("Delete this project");
    expect(plan.memoryKeys).not.toContain("empty");
    expect(plan.projectKeys).not.toContain("empty");
  });

  it("lets the project's saved translation win over copied-source HTML cells", () => {
    const plan = planFilePretranslation({
      ...base,
      copySourcePrefilled: { saved: "Welcome back", year: "2026" },
      policy: DEFAULT_PRETRANSLATION_POLICY,
    });
    expect(plan.prefilled.saved).toBe("Bon retour");
    expect(plan.projectKeys).toEqual(["saved"]);
  });

  it("leaves strings that wait for source review to people, also with a memory match", () => {
    const plan = planFilePretranslation({
      ...base,
      policy: { ...DEFAULT_PRETRANSLATION_POLICY, confirmExactMatches: true },
      waitingKeys: ["exact", "empty"],
    });
    expect(plan.heldKeys.sort()).toEqual(["empty", "exact"]);
    expect(plan.prefilled.exact).toBe("Save your changes");
    expect(plan.memoryKeys).not.toContain("exact");
    expect(plan.approvedKeys).not.toContain("exact");
  });
});
