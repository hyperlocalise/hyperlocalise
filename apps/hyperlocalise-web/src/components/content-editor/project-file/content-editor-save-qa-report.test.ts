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

import { buildSaveQaReport } from "./content-editor-save-qa-report";

describe("buildSaveQaReport", () => {
  it("keeps only failing checks the server cannot re-run", () => {
    expect(
      buildSaveQaReport(
        [
          { id: "format-placeholder-mismatch", label: "Placeholders", status: "fail", message: "" },
          { id: "length", label: "Length", status: "fail", message: "" },
          { id: "qa-punctuation-mismatch", label: "Punctuation", status: "warn", message: "" },
          { id: "spelling", label: "Spelling", status: "warn", message: "", category: "spelling" },
          { id: "spelling", label: "Spelling", status: "warn", message: "", category: "spelling" },
          { id: "glossary-compliance", label: "Glossary", status: "pass", message: "" },
          { id: "guideline", label: "Guideline", status: "fail", message: "" },
        ],
        true,
      ),
    ).toEqual({
      overridden: true,
      failed: [
        { id: "spelling", status: "warn", category: "spelling" },
        { id: "guideline", status: "fail" },
      ],
    });
  });

  it("reports a clean save", () => {
    expect(buildSaveQaReport([], false)).toEqual({ overridden: false, failed: [] });
  });
});
