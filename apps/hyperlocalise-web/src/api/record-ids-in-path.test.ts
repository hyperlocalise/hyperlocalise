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

import { recordIdsInPath } from "./record-ids-in-path";

const UUID = "3f1b7c2a-0000-4000-8000-000000000000";

describe("recordIdsInPath", () => {
  it("keeps our own IDs and leaves out names and other systems' IDs", () => {
    expect(
      recordIdsInPath(
        "/api/orgs/:organizationSlug/projects/:projectId/issues/:issueId/links/:externalId",
        `/api/orgs/acme/projects/project_${UUID}/issues/${UUID}/links/ACME-12`,
      ),
    ).toEqual({ projectId: `project_${UUID}`, issueId: UUID });
  });

  it("stops where one parameter can stand for several parts of the path", () => {
    expect(
      recordIdsInPath("/p/:projectId/files/:path{.+}/:fileId", `/p/${UUID}/files/a/b/${UUID}`),
    ).toEqual({ projectId: UUID });
    expect(recordIdsInPath("unmatched", `/p/${UUID}`)).toEqual({});
  });
});
