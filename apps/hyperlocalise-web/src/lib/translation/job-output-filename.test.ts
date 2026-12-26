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

import { jobOutputFilename } from "./job-output-filename";

describe("jobOutputFilename", () => {
  // The same cases as TestOutputFilename in apps/file-translation-finish-lambda.
  it.each([
    ["messages.json", "messages-fr-FR.json"],
    ["my file (1).en.json", "my file (1).en-fr-FR.json"],
    ["Crème brûlée.json", "Crème brûlée-fr-FR.json"],
    ["日本語.json", "日本語-fr-FR.json"],
    ["a/b:c.json", "a_b_c-fr-FR.json"],
    ["Localizable", "Localizable-fr-FR"],
  ])("names the output of %s %s", (source, expected) => {
    expect(jobOutputFilename(source, "fr-FR")).toBe(expected);
  });
});
