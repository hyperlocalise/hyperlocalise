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
import { describe, expect, it, vi } from "vite-plus/test";

import {
  baselineVersion,
  doneRun,
  testSet,
} from "@/packages/ai/comparing-versions/comparing-versions.fixture";
import type { NewEval } from "@/packages/ai/comparing-versions/eval";

import { EvalStarter } from "./start-eval";

const version = { model: "openai/gpt-6-luna", basePrompt: null, instructions: "" };
const newEval: NewEval = {
  testSet: {
    id: null,
    projectId: "project_1",
    languages: [{ targetLocale: "de-DE", name: "Set" }],
    size: 300,
  },
  baseline: { id: "version_saved" },
  candidate: { id: null, name: "New", exampleCount: 3, ...version },
};

function fakeApi() {
  return {
    createTestSet: vi.fn(async () => ({ testSet })),
    createVersion: vi.fn(async () => ({ version: baselineVersion })),
    startRun: vi.fn(async () => ({ run: doneRun })),
    startBatch: vi.fn(async () => ({
      batch: { id: "batch_1", projectId: "project_1", skippedLocales: [], createdAt: "" },
    })),
  };
}

describe("EvalStarter", () => {
  it("creates only what is new, then starts the run", async () => {
    const api = fakeApi();
    await expect(new EvalStarter(api, "acme").start(newEval)).resolves.toEqual({
      runId: doneRun.id,
    });
    expect(api.createTestSet).toHaveBeenCalledWith("acme", {
      projectId: "project_1",
      name: "Set",
      targetLocale: "de-DE",
      size: 300,
    });
    expect(api.createVersion).toHaveBeenCalledTimes(1);
    expect(api.startRun).toHaveBeenCalledWith("acme", {
      testSetId: testSet.id,
      baselineVersionId: "version_saved",
      candidateVersionId: baselineVersion.id,
    });
  });

  it("starts several languages together", async () => {
    const api = fakeApi();
    const languages = [
      { targetLocale: "de-DE", name: "German" },
      { targetLocale: "fr-FR", name: "French" },
    ];
    await expect(
      new EvalStarter(api, "acme").start({
        ...newEval,
        testSet: { id: null, projectId: "project_1", languages, size: 300 },
      }),
    ).resolves.toEqual({ batchId: "batch_1" });
    expect(api.startBatch).toHaveBeenCalledWith("acme", {
      projectId: "project_1",
      languages,
      size: 300,
      baselineVersionId: "version_saved",
      candidateVersionId: baselineVersion.id,
    });
    expect(api.createTestSet).not.toHaveBeenCalled();
    expect(api.startRun).not.toHaveBeenCalled();
  });

  it("makes nothing twice when people try again", async () => {
    const api = fakeApi();
    api.createVersion.mockRejectedValueOnce(new Error("offline"));
    api.startRun.mockRejectedValueOnce(new Error("too many"));
    const starter = new EvalStarter(api, "acme");
    await expect(starter.start(newEval)).rejects.toThrow("offline");
    await expect(starter.start(newEval)).rejects.toThrow("too many");
    await expect(starter.start(newEval)).resolves.toEqual({ runId: doneRun.id });
    expect(api.createTestSet).toHaveBeenCalledTimes(1);
    expect(api.createVersion).toHaveBeenCalledTimes(2);
  });

  it("creates no version when the strings are too few", async () => {
    const api = fakeApi();
    api.createTestSet.mockRejectedValueOnce(new Error("too few"));
    await expect(new EvalStarter(api, "acme").start(newEval)).rejects.toThrow("too few");
    expect(api.createVersion).not.toHaveBeenCalled();
  });
});
