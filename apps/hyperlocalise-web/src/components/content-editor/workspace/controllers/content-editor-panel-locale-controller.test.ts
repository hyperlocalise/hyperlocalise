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

import type { ContentEditorSegmentConcordanceResult } from "@/components/content-editor/shared/dependencies";
import type {
  ContentEditorFormatCheck,
  ContentEditorSegment,
} from "@/packages/strings/describing-strings/string-types";

import { ContentEditorWorkspaceOrchestrator } from "../content-editor-workspace-orchestrator";

const segment = {
  id: "seg-1",
  key: "greeting",
  sourceText: "Hello",
  sourceLocale: "en-US",
  targetLocale: "fr-FR",
  targetText: "Bonjour",
} as ContentEditorSegment;
const otherSegment = { ...segment, id: "seg-2" };

const spacing: ContentEditorFormatCheck = {
  id: "qa-1",
  label: "Spacing",
  status: "warn",
  message: "Check spacing",
};

function concordance(targetText: string): ContentEditorSegmentConcordanceResult {
  return {
    glossaryTerms: [],
    translationMemoryMatches: [{ id: "tm-1", sourceText: "Hello", targetText, matchPercent: 90 }],
  };
}

function setup() {
  const workspace = new ContentEditorWorkspaceOrchestrator({ layoutPreset: "review" });
  const store = workspace.panelLocale;
  store.setFocus({ segmentId: "seg-1", locale: "fr-FR", cellKey: "cell", text: "Bonjour" });
  return { workspace, store, controller: workspace.panelLocaleController };
}

function matchText(store: ReturnType<typeof setup>["store"]) {
  return store.entry?.concordance?.translationMemoryMatches[0]?.targetText;
}

describe("panel locale controller", () => {
  it("loads TM and QA for the cell's language, and TM only once", async () => {
    const { store, controller } = setup();
    const lookupSegmentConcordance = vi.fn(async () => concordance("Salut"));
    const validateFormat = vi.fn(async () => [spacing]);
    await controller.load(segment, { lookupSegmentConcordance, validateFormat });
    await controller.load(segment, { lookupSegmentConcordance, validateFormat });

    expect(lookupSegmentConcordance).toHaveBeenCalledTimes(1);
    expect(lookupSegmentConcordance).toHaveBeenCalledWith(segment);
    expect(validateFormat).toHaveBeenLastCalledWith(segment, "Bonjour", []);
    expect(matchText(store)).toBe("Salut");
    expect(store.entry).toMatchObject({ concordanceLoading: false, checking: false });
    expect(store.entry?.formatChecks?.[0]?.id).toBe("qa-1");
  });

  it("shows no matches when the lookup fails, and still checks the text", async () => {
    const { store, controller } = setup();
    await controller.load(segment, {
      lookupSegmentConcordance: async () => {
        throw new Error("TM unavailable");
      },
      validateFormat: async () => [spacing],
    });

    expect(store.entry?.concordance?.translationMemoryMatches).toEqual([]);
    expect(store.entry?.concordanceLoading).toBe(false);
    expect(store.entry?.formatChecks).toHaveLength(1);
  });

  it("keeps a forced reload when an older lookup answers after it", async () => {
    const { store, controller } = setup();
    const older = Promise.withResolvers<ContentEditorSegmentConcordanceResult>();
    const first = controller.load(segment, { lookupSegmentConcordance: () => older.promise });
    await controller.load(
      segment,
      { lookupSegmentConcordance: async () => concordance("Salut") },
      { force: true },
    );
    older.resolve(concordance("Old"));
    await first;

    expect(matchText(store)).toBe("Salut");
    expect(store.entry?.concordanceLoading).toBe(false);
  });

  it("keeps the newest check of one cell", async () => {
    const { store, controller } = setup();
    const older = Promise.withResolvers<ContentEditorFormatCheck[]>();
    const first = controller.check(segment, { validateFormat: () => older.promise });
    await controller.check(segment, { validateFormat: async () => [spacing] });
    older.resolve([]);
    await first;

    expect(store.entry?.formatChecks).toHaveLength(1);
  });

  it("finishes a cell's check after another cell's check starts", async () => {
    const { store, controller } = setup();
    const first = Promise.withResolvers<ContentEditorFormatCheck[]>();
    const running = controller.check(segment, { validateFormat: () => first.promise });
    await controller.check(otherSegment, { validateFormat: async () => [] });
    expect(store.entry?.checking).toBe(true);
    first.resolve([spacing]);
    await running;

    expect(store.entry?.checking).toBe(false);
    expect(store.entry?.formatChecks).toHaveLength(1);
  });

  it("keeps the last checks when a check fails", async () => {
    const { store, controller } = setup();
    await controller.check(segment, { validateFormat: async () => [spacing] });
    await controller.check(segment, {
      validateFormat: async () => {
        throw new Error("offline");
      },
    });

    expect(store.entry?.checking).toBe(false);
    expect(store.entry?.formatChecks).toHaveLength(1);
  });

  it("drops answers that arrive after the file changed", async () => {
    const { workspace, store, controller } = setup();
    const lookup = Promise.withResolvers<ContentEditorSegmentConcordanceResult>();
    const validation = Promise.withResolvers<ContentEditorFormatCheck[]>();
    const validateFormat = vi.fn(() => validation.promise);
    const loading = controller.load(segment, {
      lookupSegmentConcordance: () => lookup.promise,
      validateFormat,
    });
    const checking = controller.check(otherSegment, { validateFormat });
    workspace.prepareFileScopeChange({
      sourcePath: "other.json",
      sourceLocale: "en-US",
      targetLocale: "vi",
    });
    lookup.resolve(concordance("Salut"));
    validation.resolve([spacing]);
    await Promise.all([loading, checking]);

    expect(store.entries.size).toBe(0);
    expect(validateFormat).toHaveBeenCalledTimes(1);
  });

  it("puts text in the cell and saves it", async () => {
    const { workspace, store, controller } = setup();
    const save = vi.fn(async () => {});
    await controller.saveText("Salut", save);

    expect(save).toHaveBeenCalledWith("Salut");
    expect(workspace.multilingualDrafts.cells.get("cell")?.savedText).toBe("Salut");
    expect(store.text).toBe("Salut");
  });

  it("saves nothing when no cell is followed", async () => {
    const { store, controller } = setup();
    store.setFocus(null);
    const save = vi.fn(async () => {});
    await controller.saveText("Salut", save);

    expect(save).not.toHaveBeenCalled();
  });
});
