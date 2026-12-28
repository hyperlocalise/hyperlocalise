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
import { createIntl } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import { formatProjectAccessPath, projectAccessLocales } from "./project-access-path";

const intl = createIntl({ locale: "en", messages: {} });

describe("formatProjectAccessPath", () => {
  it("says how someone reaches a project", () => {
    expect(formatProjectAccessPath({ kind: "workspace_role", locales: [] }, intl)).toBe(
      "Workspace role",
    );
    expect(
      formatProjectAccessPath({ kind: "owning_team", teamName: "Product", locales: [] }, intl),
    ).toBe("Product · owning team");
    expect(
      formatProjectAccessPath({ kind: "direct_grant", role: "reviewer", locales: ["fr"] }, intl),
    ).toBe("Shared directly · Reviewer");
    expect(
      formatProjectAccessPath(
        { kind: "team_grant", teamName: "DACH", role: "translator", locales: ["de"] },
        intl,
      ),
    ).toBe("Shared with DACH · Translator");
  });
});

describe("projectAccessLocales", () => {
  it("is every language when any way in covers them all", () => {
    expect(
      projectAccessLocales([
        { kind: "owning_team", locales: [] },
        { kind: "direct_grant", role: "viewer", locales: ["fr"] },
      ]),
    ).toBe("all");
  });

  it("adds up the languages of each way in", () => {
    expect(
      projectAccessLocales([
        { kind: "owning_team", locales: ["fr", "de"] },
        { kind: "direct_grant", role: "viewer", locales: ["de", "es"] },
      ]),
    ).toEqual(["de", "es", "fr"]);
  });
});
