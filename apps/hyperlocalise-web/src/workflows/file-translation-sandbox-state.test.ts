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
  applySandboxJobStatePatch,
  isEmptySandboxJobStatePatch,
  SandboxJobStatePatchRecorder,
} from "./file-translation-sandbox-state";

describe("sandbox job state", () => {
  it("records only what changed between pages, the last change winning", () => {
    const recorder = new SandboxJobStatePatchRecorder();
    recorder.setPrefilled("fr", "a", "A1");
    recorder.removePrefilled("fr", "a");
    recorder.removePrefilled("fr", "b");
    recorder.setPrefilled("fr", "b", "B");
    recorder.setConfirmed("fr", "b", "B");

    const patch = recorder.take();
    expect(patch).toEqual({
      prefilledSet: { fr: { b: "B" } },
      prefilledRemove: { fr: ["a"] },
      confirmedSet: { fr: { b: "B" } },
    });
    expect(isEmptySandboxJobStatePatch(recorder.take())).toBe(true);
  });

  it("applies a patch to the sandbox's copy, and a second time changes nothing", () => {
    const state = {
      prefilled: { fr: { a: "memory", c: "project" } },
      confirmed: { fr: { c: "project" } },
    };
    const patch = {
      prefilledSet: { fr: { b: "model" }, de: { b: "Modell" } },
      prefilledRemove: { fr: ["a"] },
      confirmedSet: { fr: { b: "model" } },
    };
    applySandboxJobStatePatch(state, patch);
    const once = structuredClone(state);
    applySandboxJobStatePatch(state, patch);

    expect(state).toEqual(once);
    expect(state).toEqual({
      prefilled: { fr: { c: "project", b: "model" }, de: { b: "Modell" } },
      confirmed: { fr: { c: "project", b: "model" } },
    });
  });
});
