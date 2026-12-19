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

import type { ContentEditorWorkspaceOrchestrator } from "../content-editor-workspace-orchestrator";
import { selectPreviewStringLookup } from "./content-editor-workspace-view-model";

const segments = [
  { id: "seg-cta", key: "checkout.cta", sourceText: "Buy now" },
  { id: "seg-hint", key: "checkout.hint", sourceText: "Free returns" },
  { id: "seg-legal", key: "footer.legal", sourceText: "Terms apply" },
];

/** Only what the lookup reads; `seg-hint` is queued but its target is not fetched yet. */
function fakeWorkspace() {
  const targets = new Map([
    ["seg-cta", { targetText: "Acheter" }],
    ["seg-legal", { targetText: "" }],
  ]);
  return {
    fileContext: { sourcePath: "locales/en.json", targetLocale: "fr" },
    queue: { segments, segmentMeta: new Map(segments.map((meta) => [meta.id, meta])) },
    targetState: (id: string) => targets.get(id),
  } as unknown as ContentEditorWorkspaceOrchestrator;
}

describe("selectPreviewStringLookup", () => {
  it("returns loaded targets and marks a target that is not fetched yet as unknown", () => {
    const lookup = selectPreviewStringLookup(fakeWorkspace(), "fr");
    expect(lookup("checkout.cta")).toEqual({ sourceText: "Buy now", targetText: "Acheter" });
    expect(lookup("footer.legal")).toEqual({ sourceText: "Terms apply", targetText: "" });
    expect(lookup("checkout.hint")).toEqual({ sourceText: "Free returns", targetText: null });
    expect(lookup("missing.key")).toBeUndefined();
    expect(lookup("checkout.cta", "locales/other.json")).toBeUndefined();
  });

  it("gives another locale no target, so the preview shows the source", () => {
    const lookup = selectPreviewStringLookup(fakeWorkspace(), "de");
    expect(lookup("checkout.cta")).toEqual({ sourceText: "Buy now", targetText: "" });
  });
});
