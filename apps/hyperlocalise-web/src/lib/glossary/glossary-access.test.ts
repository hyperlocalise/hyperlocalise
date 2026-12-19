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
import "dotenv/config";

import { describe, expect, it } from "vite-plus/test";

import type { OrganizationMembershipRole } from "@/lib/database/types";

import { isGlossaryContributorRole, isGlossaryManageAllowed } from "./glossary-access";

describe("isGlossaryManageAllowed", () => {
  it.each([
    ["admin", true],
    ["localization_manager", true],
    ["developer", false],
    ["reviewer", false],
    ["translator", false],
    ["member", false],
  ] as const satisfies ReadonlyArray<readonly [OrganizationMembershipRole, boolean]>)(
    "%s manage glossaries: %s",
    (role, allowed) => {
      expect(isGlossaryManageAllowed(role)).toBe(allowed);
    },
  );
});

describe("isGlossaryContributorRole", () => {
  it("includes translators and glossary managers only", () => {
    expect(isGlossaryContributorRole("translator")).toBe(true);
    expect(isGlossaryContributorRole("admin")).toBe(true);
    expect(isGlossaryContributorRole("developer")).toBe(false);
    expect(isGlossaryContributorRole("member")).toBe(false);
  });
});
