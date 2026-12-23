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

import { resolvePhraseTmsProjectUid } from "./phrase-provider";

describe("phrase job context", () => {
  it("prefers tmsProjectUid from metadata and falls back to externalProjectId", () => {
    expect(
      resolvePhraseTmsProjectUid(
        {
          providerMetadata: { tmsProjectUid: "tms-project-1" },
        },
        "legacy-project-id",
      ),
    ).toBe("tms-project-1");
    expect(
      resolvePhraseTmsProjectUid(
        {
          providerMetadata: {},
        },
        "legacy-project-id",
      ),
    ).toBe("legacy-project-id");
    expect(
      resolvePhraseTmsProjectUid(
        {
          providerMetadata: {},
        },
        "",
      ),
    ).toBeNull();
    expect(
      resolvePhraseTmsProjectUid(
        {
          providerMetadata: { stringsProjectId: "strings-project-1" },
        },
        "strings-project-1",
      ),
    ).toBeNull();
  });
});
