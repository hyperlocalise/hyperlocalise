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

import { cliParserFailureReason } from "./cli-parser-failure-reason";

describe("cliParserFailureReason", () => {
  it("returns the parser message without the sandbox path", () => {
    const output =
      "Error: translation file parser: parse \"promo.json\": json decode: invalid character '}' looking for beginning of object key string\n";

    expect(cliParserFailureReason(output)).toBe(
      "json decode: invalid character '}' looking for beginning of object key string",
    );
  });

  it("returns null when the output has no parser error", () => {
    expect(cliParserFailureReason("Error: hl: command not found")).toBeNull();
    expect(cliParserFailureReason("")).toBeNull();
    expect(cliParserFailureReason(undefined)).toBeNull();
  });

  it("truncates very long messages", () => {
    const reason = cliParserFailureReason(`translation file parser: ${"x".repeat(500)}`);

    expect(reason).toHaveLength(300);
    expect(reason?.endsWith("…")).toBe(true);
  });
});
