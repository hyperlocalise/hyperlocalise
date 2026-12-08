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

import { implicitBatchWorkScope, triggerListsMultipleFiles } from "./implicit-batch-scope";

const twoFiles = {
  sourceFileId: "file_1",
  files: [{ sourceFileId: "file_1" }, { sourceFileId: "file_2" }],
};

describe("implicitBatchWorkScope", () => {
  it("is empty for a one-file run, including a batch of one", () => {
    expect(triggerListsMultipleFiles({ files: [{ sourceFileId: "file_1" }] })).toBe(false);
    expect(
      implicitBatchWorkScope({
        trigger: { files: [{ sourceFileId: "file_1" }] },
        sourceFileId: "file_1",
      }),
    ).toBeUndefined();
    expect(
      implicitBatchWorkScope({ trigger: { sourceFileId: "file_1" }, sourceFileId: "file_1" }),
    ).toBeUndefined();
  });

  it("covers every trigger file and the project's languages when a batch lists several files", () => {
    expect(triggerListsMultipleFiles(twoFiles)).toBe(true);
    expect(implicitBatchWorkScope({ trigger: twoFiles, sourceFileId: "file_1" })).toEqual({
      files: { mode: "trigger" },
      languages: { mode: "project" },
      strings: { state: "all" },
    });
  });

  it("keeps the languages the step already named", () => {
    expect(
      implicitBatchWorkScope({
        trigger: twoFiles,
        sourceFileId: "file_1",
        targetLocales: "fr-FR, de-DE",
      }),
    ).toEqual({
      files: { mode: "trigger" },
      languages: { mode: "only", locales: ["fr-FR", "de-DE"] },
      strings: { state: "all" },
    });
  });

  it("reads the first listed file as the trigger's when the trigger has no sourceFileId", () => {
    expect(
      implicitBatchWorkScope({ trigger: { files: twoFiles.files }, sourceFileId: "file_1" }),
    ).toMatchObject({ files: { mode: "trigger" } });
  });

  it("leaves a step on a file of its own, a wired list or no file alone", () => {
    expect(implicitBatchWorkScope({ trigger: twoFiles, sourceFileId: "file_x" })).toBeUndefined();
    expect(implicitBatchWorkScope({ trigger: twoFiles, sourceFileId: "file_2" })).toBeUndefined();
    expect(
      implicitBatchWorkScope({ trigger: twoFiles, sourceFileId: ["file_1", "file_2"] }),
    ).toBeUndefined();
    expect(implicitBatchWorkScope({ trigger: twoFiles, sourceFileId: "" })).toBeUndefined();
    expect(implicitBatchWorkScope({ trigger: twoFiles, sourceFileId: undefined })).toBeUndefined();
  });
});
