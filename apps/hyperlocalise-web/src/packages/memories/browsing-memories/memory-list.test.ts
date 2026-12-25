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
// @vitest-environment happy-dom

import { describe, expect, it } from "vite-plus/test";

import { emptyMemoryCreateForm, withMemoryImportFile } from "./memory-list";

describe("withMemoryImportFile", () => {
  const notes = new File(["notes"], "notes.pdf");
  const launch = new File(["source,target"], "launch.csv", { type: "text/csv" });

  it("names the memory after the file it has now, not after one that was removed", () => {
    const refused = withMemoryImportFile(emptyMemoryCreateForm(), notes);
    expect(refused.name).toBe("notes.pdf");

    const removed = withMemoryImportFile(refused, null);
    expect(removed).toEqual({ name: "", description: "", importFile: null });

    expect(withMemoryImportFile(removed, launch)).toMatchObject({ name: "launch" });
    expect(withMemoryImportFile(refused, launch)).toMatchObject({ name: "launch" });
  });

  it("keeps a name the person typed, before or after choosing a file", () => {
    const typedFirst = withMemoryImportFile({ ...emptyMemoryCreateForm(), name: "Brand" }, notes);
    expect(typedFirst.name).toBe("Brand");
    expect(withMemoryImportFile(typedFirst, null).name).toBe("Brand");

    const typedLater = { ...withMemoryImportFile(emptyMemoryCreateForm(), notes), name: "Brand" };
    expect(withMemoryImportFile(typedLater, launch).name).toBe("Brand");
  });
});
