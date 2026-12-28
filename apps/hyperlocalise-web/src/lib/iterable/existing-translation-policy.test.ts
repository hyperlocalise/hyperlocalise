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
  canReplaceIterableText,
  isIterableExistingTranslationPolicy,
} from "./existing-translation-policy";

describe("iterable existing translation policy", () => {
  it("knows its own policies", () => {
    expect(isIterableExistingTranslationPolicy("overwrite_all")).toBe(true);
    expect(isIterableExistingTranslationPolicy("seed_if_empty")).toBe(false);
  });

  it.each([
    // What we wrote and nobody changed is updated under every policy.
    {
      isOurs: true,
      isUnchanged: true,
      allowed: ["seed_empty", "refresh_imported", "overwrite_all"],
    },
    { isOurs: false, isUnchanged: true, allowed: ["refresh_imported", "overwrite_all"] },
    { isOurs: true, isUnchanged: false, allowed: ["overwrite_all"] },
    { isOurs: false, isUnchanged: false, allowed: ["overwrite_all"] },
  ])("ours: $isOurs, unchanged: $isUnchanged", ({ allowed, ...text }) => {
    const policies = ["seed_empty", "refresh_imported", "overwrite_all"] as const;
    expect(policies.filter((policy) => canReplaceIterableText({ policy, ...text }))).toEqual(
      allowed,
    );
  });
});
