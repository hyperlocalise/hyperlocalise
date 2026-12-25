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
  glossaryTermFieldsForUsageStatus,
  glossaryTermUsageStatus,
  glossaryTermUsageStatusValues,
} from "./glossary-term-properties";

describe("glossaryTermUsageStatus", () => {
  it("shows a forbidden term as forbidden whatever its stored status", () => {
    expect(glossaryTermUsageStatus({ status: "preferred", forbidden: true })).toBe("forbidden");
  });

  it("folds not recommended and obsolete into deprecated", () => {
    expect(glossaryTermUsageStatus({ status: "not_recommended", forbidden: false })).toBe(
      "deprecated",
    );
    expect(glossaryTermUsageStatus({ status: "obsolete", forbidden: false })).toBe("deprecated");
  });

  it("keeps preferred and admitted, and gives draft terms no usage status", () => {
    expect(glossaryTermUsageStatus({ status: "preferred", forbidden: false })).toBe("preferred");
    expect(glossaryTermUsageStatus({ status: "admitted", forbidden: false })).toBe("admitted");
    expect(glossaryTermUsageStatus({ status: "draft", forbidden: false })).toBeNull();
  });

  it("round-trips every usage status through the stored fields", () => {
    for (const status of glossaryTermUsageStatusValues) {
      expect(glossaryTermUsageStatus(glossaryTermFieldsForUsageStatus(status))).toBe(status);
    }
  });
});
