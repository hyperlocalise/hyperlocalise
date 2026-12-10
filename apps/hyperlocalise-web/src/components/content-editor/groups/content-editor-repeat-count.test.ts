/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License 1.1,
 * use of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { describe, expect, it } from "vite-plus/test";

import { contentEditorRepeatCount } from "./content-editor-repeat-count";

describe("contentEditorRepeatCount", () => {
  it("prefers a grouped row's occurrences", () => {
    expect(contentEditorRepeatCount({ occurrenceCount: 4, repetitionCount: 4 })).toBe(4);
  });

  it("shows an individual row's repetitions", () => {
    expect(contentEditorRepeatCount({ repetitionCount: 3 })).toBe(3);
  });

  it("is zero for a string that does not repeat", () => {
    expect(contentEditorRepeatCount({})).toBe(0);
    expect(contentEditorRepeatCount({ occurrenceCount: 1, repetitionCount: 1 })).toBe(0);
  });
});
