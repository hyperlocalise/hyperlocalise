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

import { resolveReleasesAccess } from "./releases-access";

describe("resolveReleasesAccess", () => {
  it("refuses external TMS projects opened by direct URL", () => {
    expect(
      resolveReleasesAccess({
        projectId: "ext:crowdin:902807",
        role: "admin",
      }),
    ).toEqual({ kind: "unsupported_project" });
  });

  it("gives read-only members a view without management actions", () => {
    for (const role of ["member", "translator", "reviewer"] as const) {
      expect(resolveReleasesAccess({ projectId: "proj_1", role })).toEqual({
        kind: "ready",
        canManageDistributions: false,
        canManageExperiments: false,
        hyperlab: "enabled",
      });
    }
  });

  it("lets write-enabled members manage distributions and experiments", () => {
    for (const role of ["admin", "localization_manager", "developer"] as const) {
      expect(resolveReleasesAccess({ projectId: "proj_1", role })).toEqual({
        kind: "ready",
        canManageDistributions: true,
        canManageExperiments: true,
        hyperlab: "enabled",
      });
    }
  });
});
