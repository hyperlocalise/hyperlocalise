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

import { intercomArticleTitleFromSourcePath } from "./content-editor-intercom-push-queries";

describe("intercomArticleTitleFromSourcePath", () => {
  it("uses the markdown filename", () => {
    expect(intercomArticleTitleFromSourcePath("intercom/help/reset-your-password.md")).toBe(
      "reset-your-password",
    );
  });
});
