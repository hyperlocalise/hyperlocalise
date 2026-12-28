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
import JSZip from "jszip";
import type { IntlShape } from "react-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { createContentEditorWorkspaceState } from "@/components/content-editor/shared/content-editor.fixture";
import type { ContentEditorSegmentConcordanceResult } from "@/components/content-editor/shared/dependencies";
import { ApiResponseError } from "@/lib/api-error";
import { isErr, isOk } from "@/lib/primitives/result/results";

import { applyPendingContentEditorLayout } from "@/packages/content-editor/arranging-panels/layout-store.fixture";
import { createCatWorkspace } from "../content-editor-workspace-orchestrator";
import {
  CONCORDANCE_RETRY_DELAY_MS,
  CONTENT_EDITOR_PREVIEW_BUNDLE_CACHE_SIZE,
  ContentEditorIntelligenceController,
  GLOSSARY_REFRESH_DELAY_MS,
} from "./content-editor-intelligence-controller";

const intl = {
  formatMessage: (descriptor: { defaultMessage?: string }) => descriptor.defaultMessage ?? "",
} as IntlShape;

function createTestWorkspace(
  overrides: Parameters<typeof createContentEditorWorkspaceState>[0] = {},
) {
  const workspace = createCatWorkspace(
    createContentEditorWorkspaceState({
      selectedSegmentId: "seg-02",
      segments: [
        {
          id: "seg-01",
          index: 1,
          key: "first",
          sourceText: "First",
          targetText: "Premier",
          sourceLocale: "en-US",
          targetLocale: "vi",
          status: "reviewed",
        },
        {
          id: "seg-02",
          index: 2,
          key: "second",
          sourceText: "Second",
          targetText: "",
          sourceLocale: "en-US",
          targetLocale: "vi",
          status: "pending",
        },
        {
          id: "seg-03",
          index: 3,
          key: "third",
          sourceText: "Third",
          targetText: "Troisième",
          sourceLocale: "en-US",
          targetLocale: "vi",
          status: "pending",
        },
      ],
      ...overrides,
    }),
  );
  // Only the strings list is on screen, so starting the controller fetches nothing
  // and each test drives the fetch it covers. "visible views" sets its own layout.
  workspace.viewInputs.setCompact(true);
  workspace.viewInputs.showCompactPanel("queue");
  return workspace;
}

let activeController: ContentEditorIntelligenceController | undefined;

function createController(
  workspace = createTestWorkspace(),
  ports: ConstructorParameters<typeof ContentEditorIntelligenceController>[1] = { intl },
) {
  activeController?.dispose();
  const controller = new ContentEditorIntelligenceController(workspace, ports);
  controller.start();
  activeController = controller;
  return { controller, workspace };
}

afterEach(() => {
  activeController?.dispose();
  activeController = undefined;
  vi.clearAllMocks();
});

describe("ContentEditorIntelligenceController", () => {
  describe("loadConcordance", () => {
    it("returns undefined when the lookup service is missing", async () => {
      const { controller } = createController();

      await expect(controller.loadConcordance("seg-02")).resolves.toBeUndefined();
    });

    it("returns undefined when the segment does not exist", async () => {
      const lookup = vi.fn();
      const { controller } = createController(undefined, {
        intl,
        services: { lookupSegmentConcordance: lookup },
      });

      await expect(controller.loadConcordance("missing-segment")).resolves.toBeUndefined();
      expect(lookup).not.toHaveBeenCalled();
    });

    it("deduplicates concurrent concordance requests", async () => {
      let resolveLookup: ((value: ContentEditorSegmentConcordanceResult) => void) | undefined;
      const lookup = vi.fn(
        () =>
          new Promise<ContentEditorSegmentConcordanceResult>((resolve) => {
            resolveLookup = resolve;
          }),
      );
      const { controller, workspace } = createController(undefined, {
        intl,
        services: { lookupSegmentConcordance: lookup },
      });

      const first = controller.loadConcordance(workspace.queue.selectedSegmentId);
      const second = controller.loadConcordance(workspace.queue.selectedSegmentId);
      resolveLookup?.({ glossaryTerms: [], translationMemoryMatches: [] });

      await Promise.all([first, second]);
      expect(lookup).toHaveBeenCalledTimes(1);
    });

    it("returns cached intelligence without calling lookup again", async () => {
      const concordance: ContentEditorSegmentConcordanceResult = {
        glossaryTerms: [
          { id: "term-1", source: "Second", target: "Deuxième", approved: true, forbidden: false },
        ],
        translationMemoryMatches: [],
      };
      const lookup = vi.fn().mockResolvedValue(concordance);
      const { controller } = createController(undefined, {
        intl,
        services: { lookupSegmentConcordance: lookup },
      });

      await controller.loadConcordance("seg-02");
      const cached = await controller.loadConcordance("seg-02");

      expect(lookup).toHaveBeenCalledTimes(1);
      expect(cached).toEqual(concordance);
    });

    describe("when a lookup fails", () => {
      beforeEach(() => vi.useFakeTimers());
      afterEach(() => vi.useRealTimers());

      const concordance: ContentEditorSegmentConcordanceResult = {
        glossaryTerms: [
          { id: "term-1", source: "Second", target: "Deuxième", approved: true, forbidden: false },
        ],
        translationMemoryMatches: [],
      };
      const load = (lookup: () => Promise<ContentEditorSegmentConcordanceResult>) => {
        const created = createController(undefined, {
          intl,
          services: { lookupSegmentConcordance: lookup },
        });
        return { ...created, result: created.controller.loadConcordance("seg-02") };
      };
      const dropped = () => new TypeError("Failed to fetch");
      const answered = (status: number) => new ApiResponseError("Failed", { code: null, status });

      it.each([
        ["the network dropped the request", dropped()],
        ["the server failed", answered(500)],
      ])("asks again when %s", async (_, error) => {
        const lookup = vi.fn().mockRejectedValueOnce(error).mockResolvedValue(concordance);
        const { result, workspace } = load(lookup);
        await vi.advanceTimersByTimeAsync(CONCORDANCE_RETRY_DELAY_MS);
        await expect(result).resolves.toEqual(concordance);
        expect(workspace.intelligenceState.bySegment["seg-02"]?.glossaryTerms).toEqual(
          concordance.glossaryTerms,
        );
      });

      it("asks only once more", async () => {
        const lookup = vi.fn().mockRejectedValue(dropped());
        const { result } = load(lookup);
        await vi.advanceTimersByTimeAsync(CONCORDANCE_RETRY_DELAY_MS * 5);
        await expect(result).resolves.toBeUndefined();
        expect(lookup).toHaveBeenCalledTimes(2);
      });

      it("does not repeat a refused lookup", async () => {
        const lookup = vi.fn().mockRejectedValue(answered(403));
        const { result } = load(lookup);
        await vi.advanceTimersByTimeAsync(CONCORDANCE_RETRY_DELAY_MS);
        await expect(result).resolves.toBeUndefined();
        expect(lookup).toHaveBeenCalledOnce();
      });
    });

    it("does not prefill empty targets from TM matches", async () => {
      const lookup = vi.fn().mockResolvedValue({
        glossaryTerms: [],
        translationMemoryMatches: [
          {
            id: "tm-1",
            sourceText: "Second",
            targetText: "Deuxième",
            matchPercent: 100,
          },
        ],
      } satisfies ContentEditorSegmentConcordanceResult);
      const { controller, workspace } = createController(undefined, {
        intl,
        services: { lookupSegmentConcordance: lookup },
      });

      await controller.loadConcordance("seg-02");

      expect(workspace.getSegmentView("seg-02")?.targetText).toBe("");
      expect(workspace.segments.dirtySegmentIds.has("seg-02")).toBe(false);
      expect(workspace.intelligenceState.bySegment["seg-02"]?.translationMemoryMatches).toEqual([
        expect.objectContaining({ id: "tm-1", targetText: "Deuxième" }),
      ]);
    });

    it("does not overwrite an existing fetched translation with TM matches", async () => {
      const lookup = vi.fn().mockResolvedValue({
        glossaryTerms: [],
        translationMemoryMatches: [
          {
            id: "tm-1",
            sourceText: "Third",
            targetText: "Autre",
            matchPercent: 100,
          },
        ],
      } satisfies ContentEditorSegmentConcordanceResult);
      const { controller, workspace } = createController(undefined, {
        intl,
        services: { lookupSegmentConcordance: lookup },
      });

      await controller.loadConcordance("seg-03");

      expect(workspace.getSegmentView("seg-03")?.targetText).toBe("Troisième");
      expect(workspace.segments.dirtySegmentIds.has("seg-03")).toBe(false);
    });

    it("keeps an empty target empty after lazy hydration when only TM matches exist", async () => {
      let resolveLookup: ((value: ContentEditorSegmentConcordanceResult) => void) | undefined;
      const lookup = vi.fn(
        () =>
          new Promise<ContentEditorSegmentConcordanceResult>((resolve) => {
            resolveLookup = resolve;
          }),
      );
      const workspace = createCatWorkspace(
        createContentEditorWorkspaceState({
          selectedSegmentId: "seg-02",
          queueSegments: [
            { id: "seg-01", index: 1, key: "first", sourceText: "First" },
            { id: "seg-02", index: 2, key: "second", sourceText: "Second" },
          ],
          segments: [],
        }),
      );
      const { controller } = createController(workspace, {
        intl,
        services: { lookupSegmentConcordance: lookup },
      });

      const pending = controller.loadConcordance("seg-02");
      resolveLookup?.({
        glossaryTerms: [],
        translationMemoryMatches: [
          {
            id: "tm-1",
            sourceText: "Second",
            targetText: "Deuxième",
            matchPercent: 100,
          },
        ],
      });
      await pending;

      workspace.applySegmentTarget("seg-02", {
        text: "",
        externalTranslationId: null,
        isApproved: false,
      });

      await vi.waitFor(() => expect(workspace.hasHydratedTarget("seg-02")).toBe(true));

      expect(workspace.getSegmentView("seg-02")?.targetText).toBe("");
      expect(workspace.segments.dirtySegmentIds.has("seg-02")).toBe(false);
    });

    it("keeps a fetched translation when concordance resolves before target hydration", async () => {
      let resolveLookup: ((value: ContentEditorSegmentConcordanceResult) => void) | undefined;
      const lookup = vi.fn(
        () =>
          new Promise<ContentEditorSegmentConcordanceResult>((resolve) => {
            resolveLookup = resolve;
          }),
      );
      const workspace = createCatWorkspace(
        createContentEditorWorkspaceState({
          selectedSegmentId: "seg-02",
          queueSegments: [
            { id: "seg-01", index: 1, key: "first", sourceText: "First" },
            { id: "seg-02", index: 2, key: "second", sourceText: "Second" },
          ],
          segments: [],
        }),
      );
      const { controller } = createController(workspace, {
        intl,
        services: { lookupSegmentConcordance: lookup },
      });

      const pending = controller.loadConcordance("seg-02");
      resolveLookup?.({
        glossaryTerms: [],
        translationMemoryMatches: [
          {
            id: "tm-1",
            sourceText: "Second",
            targetText: "Depuis la MT",
            matchPercent: 100,
          },
        ],
      });
      await pending;

      expect(workspace.segments.dirtySegmentIds.has("seg-02")).toBe(false);

      workspace.applySegmentTarget("seg-02", {
        text: "Traduction existante",
        externalTranslationId: "translation-2",
        isApproved: false,
      });

      await vi.waitFor(() => expect(workspace.hasHydratedTarget("seg-02")).toBe(true));

      expect(workspace.getSegmentView("seg-02")?.targetText).toBe("Traduction existante");
      expect(workspace.segments.dirtySegmentIds.has("seg-02")).toBe(false);
    });

    it("records concordance lookup failures as format checks", async () => {
      const lookup = vi.fn().mockRejectedValue(new Error("TM unavailable"));
      const { controller, workspace } = createController(undefined, {
        intl,
        services: { lookupSegmentConcordance: lookup },
      });

      await controller.loadConcordance("seg-02");

      expect(workspace.intelligenceState.segmentFormatChecks["seg-02"]).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: "concordance-failed-seg-02",
            message: "TM unavailable",
          }),
        ]),
      );
    });

    it("ignores stale concordance results after reload", async () => {
      const resolvers: Array<(value: ContentEditorSegmentConcordanceResult) => void> = [];
      const lookup = vi.fn(
        () =>
          new Promise<ContentEditorSegmentConcordanceResult>((resolve) => {
            resolvers.push(resolve);
          }),
      );
      const { controller, workspace } = createController(undefined, {
        intl,
        services: { lookupSegmentConcordance: lookup },
      });

      const first = controller.loadConcordance("seg-02");
      const reload = controller.reloadConcordance("seg-02");
      expect(lookup).toHaveBeenCalledTimes(2);

      resolvers[1]?.({
        glossaryTerms: [
          { id: "fresh", source: "Second", target: "Nouveau", approved: true, forbidden: false },
        ],
        translationMemoryMatches: [],
      });
      await reload;

      expect(workspace.intelligenceState.bySegment["seg-02"]?.glossaryTerms).toEqual([
        expect.objectContaining({ id: "fresh", target: "Nouveau" }),
      ]);
      expect(workspace.intelligenceState.concordanceLoadingSegmentId).toBeNull();

      resolvers[0]?.({
        glossaryTerms: [
          { id: "stale", source: "Second", target: "Ancien", approved: true, forbidden: false },
        ],
        translationMemoryMatches: [],
      });
      await first;

      expect(workspace.intelligenceState.bySegment["seg-02"]?.glossaryTerms).toEqual([
        expect.objectContaining({ id: "fresh", target: "Nouveau" }),
      ]);
    });

    it("does not merge intelligence after disposal", async () => {
      let resolveLookup: ((value: ContentEditorSegmentConcordanceResult) => void) | undefined;
      const lookup = vi.fn(
        () =>
          new Promise<ContentEditorSegmentConcordanceResult>((resolve) => {
            resolveLookup = resolve;
          }),
      );
      const { controller, workspace } = createController(undefined, {
        intl,
        services: { lookupSegmentConcordance: lookup },
      });

      const pending = controller.loadConcordance("seg-02");
      controller.dispose();
      resolveLookup?.({
        glossaryTerms: [
          { id: "term-1", source: "Second", target: "Deuxième", approved: true, forbidden: false },
        ],
        translationMemoryMatches: [],
      });
      await pending;

      expect(workspace.intelligenceState.bySegment["seg-02"]?.glossaryTerms).toBeUndefined();
    });
  });

  describe("configure", () => {
    it("clears concordance cache when the lookup service changes", async () => {
      const firstLookup = vi.fn().mockResolvedValue({
        glossaryTerms: [],
        translationMemoryMatches: [],
      } satisfies ContentEditorSegmentConcordanceResult);
      const secondLookup = vi.fn().mockResolvedValue({
        glossaryTerms: [
          { id: "term-2", source: "Second", target: "Deuxième", approved: true, forbidden: false },
        ],
        translationMemoryMatches: [],
      } satisfies ContentEditorSegmentConcordanceResult);
      const { controller } = createController(undefined, {
        intl,
        services: { lookupSegmentConcordance: firstLookup },
      });

      await controller.loadConcordance("seg-02");
      controller.configure({
        intl,
        services: { lookupSegmentConcordance: secondLookup },
      });
      await controller.loadConcordance("seg-02");

      expect(firstLookup).toHaveBeenCalledTimes(1);
      expect(secondLookup).toHaveBeenCalledTimes(1);
    });
  });

  describe("synced glossary terms", () => {
    const term = (target: string) => ({
      id: "term",
      source: "Second",
      target,
      approved: true,
      forbidden: false,
    });
    const answer = (target: string): ContentEditorSegmentConcordanceResult => ({
      glossaryTerms: [term(target)],
      translationMemoryMatches: [],
    });
    const synced = (target: string) => () => [term(target)];
    const shown = (workspace: ReturnType<typeof createTestWorkspace>, id = "seg-02") =>
      workspace.intelligenceState.bySegment[id]?.glossaryTerms;
    const selected = () => createTestWorkspace().queue.selectedSegmentId;

    beforeEach(() => void vi.useFakeTimers());
    afterEach(() => void vi.useRealTimers());

    it("shows them when the server cannot be reached", async () => {
      const { controller, workspace } = createController(undefined, {
        intl,
        services: {
          lookupSegmentConcordance: vi.fn().mockRejectedValue(new Error("offline")),
          lookupSyncedGlossaryTerms: synced("Deuxième"),
        },
      });
      await controller.loadConcordance("seg-02");
      expect(shown(workspace)).toEqual([term("Deuxième")]);
    });

    it("leaves the server's answer in place", async () => {
      const { controller, workspace } = createController(undefined, {
        intl,
        services: {
          lookupSegmentConcordance: vi.fn().mockResolvedValue(answer("server")),
          lookupSyncedGlossaryTerms: synced("synced"),
        },
      });
      await controller.loadConcordance("seg-02");
      expect(shown(workspace)).toEqual([term("server")]);
    });

    it("asks once for the open string after terms changed, and later for the others", async () => {
      const lookupSegmentConcordance = vi.fn().mockResolvedValue(answer("old"));
      const configure = (target?: string) =>
        controller.configure({
          intl,
          services: {
            lookupSegmentConcordance,
            lookupSyncedGlossaryTerms: target ? synced(target) : undefined,
          },
        });
      const { controller, workspace } = createController(undefined, {
        intl,
        services: { lookupSegmentConcordance },
      });
      const open = selected();
      const other = open === "seg-03" ? "seg-02" : "seg-03";
      await controller.loadConcordance(open);
      await controller.loadConcordance(other);
      // A term may have changed between those lookups and the first sync.
      configure("first");
      await vi.advanceTimersByTimeAsync(GLOSSARY_REFRESH_DELAY_MS);
      expect(lookupSegmentConcordance).toHaveBeenCalledTimes(3);

      lookupSegmentConcordance.mockResolvedValue(answer("new"));
      configure("second");
      configure("third");
      await vi.advanceTimersByTimeAsync(GLOSSARY_REFRESH_DELAY_MS);
      expect(lookupSegmentConcordance).toHaveBeenCalledTimes(4);
      expect(shown(workspace, open)).toEqual([term("new")]);
      expect(shown(workspace, other)).toEqual([term("old")]);
      await controller.loadConcordance(other);
      expect(shown(workspace, other)).toEqual([term("new")]);

      // Sync was down for a while, and something may have changed.
      configure();
      configure("fourth");
      await vi.advanceTimersByTimeAsync(GLOSSARY_REFRESH_DELAY_MS);
      expect(lookupSegmentConcordance).toHaveBeenCalledTimes(6);
    });

    it("does not look strings up again when sync was ready first", async () => {
      const lookupSegmentConcordance = vi.fn().mockResolvedValue(answer("server"));
      const { controller } = createController(undefined, {
        intl,
        services: { lookupSegmentConcordance },
      });
      controller.configure({
        intl,
        services: { lookupSegmentConcordance, lookupSyncedGlossaryTerms: synced("server") },
      });
      await controller.loadConcordance(selected());
      await vi.advanceTimersByTimeAsync(GLOSSARY_REFRESH_DELAY_MS);
      expect(lookupSegmentConcordance).toHaveBeenCalledOnce();
    });

    it("drops an answer that was still on its way when terms changed", async () => {
      const answers: ((result: ContentEditorSegmentConcordanceResult) => void)[] = [];
      const lookupSegmentConcordance = vi.fn(
        () =>
          new Promise<ContentEditorSegmentConcordanceResult>((resolve) => answers.push(resolve)),
      );
      const services = { lookupSegmentConcordance, lookupSyncedGlossaryTerms: synced("old") };
      const { controller, workspace } = createController(undefined, { intl, services });
      const change = async (target: string) => {
        controller.configure({
          intl,
          services: { ...services, lookupSyncedGlossaryTerms: synced(target) },
        });
        await vi.advanceTimersByTimeAsync(GLOSSARY_REFRESH_DELAY_MS);
      };
      const open = selected();
      const other = open === "seg-03" ? "seg-02" : "seg-03";
      void controller.loadConcordance(open);
      const otherLoad = controller.loadConcordance(other);
      await change("new");
      expect(answers).toHaveLength(3);
      answers[2](answer("new"));
      answers[0](answer("old"));
      answers[1](answer("old"));
      await otherLoad;
      expect(shown(workspace, open)).toEqual([term("new")]);
      // The other string shows its answer, and is looked up again when it is next selected.
      expect(shown(workspace, other)).toEqual([term("old")]);
      void controller.loadConcordance(other);
      expect(answers).toHaveLength(4);

      // A quiet lookup is replaced in the same way.
      await change("newer");
      await change("newest");
      expect(answers).toHaveLength(6);
      answers[5](answer("newest"));
      answers[4](answer("newer"));
      await vi.advanceTimersByTimeAsync(0);
      expect(shown(workspace, open)).toEqual([term("newest")]);
    });

    it("keeps what is shown when it cannot ask again", async () => {
      const lookupSegmentConcordance = vi.fn().mockResolvedValue(answer("old"));
      const { controller, workspace } = createController(undefined, {
        intl,
        services: { lookupSegmentConcordance, lookupSyncedGlossaryTerms: synced("old") },
      });
      const open = selected();
      await controller.loadConcordance(open);
      lookupSegmentConcordance.mockRejectedValue(new Error("down"));
      controller.configure({
        intl,
        services: { lookupSegmentConcordance, lookupSyncedGlossaryTerms: synced("new") },
      });
      await vi.advanceTimersByTimeAsync(GLOSSARY_REFRESH_DELAY_MS);
      expect(shown(workspace, open)).toEqual([term("old")]);

      // The next change still reaches the open string.
      lookupSegmentConcordance.mockResolvedValue(answer("newer"));
      controller.configure({
        intl,
        services: { lookupSegmentConcordance, lookupSyncedGlossaryTerms: synced("newer") },
      });
      await vi.advanceTimersByTimeAsync(GLOSSARY_REFRESH_DELAY_MS);
      expect(shown(workspace, open)).toEqual([term("newer")]);
    });
  });

  describe("forgetMemoryMatches", () => {
    const answer = (targetText: string): ContentEditorSegmentConcordanceResult => ({
      glossaryTerms: [],
      translationMemoryMatches: [{ id: "tm", sourceText: "Second", targetText, matchPercent: 100 }],
    });
    const setUp = async () => {
      const segment = createTestWorkspace().getSegmentView("seg-02")!;
      const lookupSegmentConcordance = vi.fn().mockResolvedValue(answer("old"));
      const created = createController(
        createTestWorkspace({
          segments: [
            { ...segment, id: "seg-01", key: "first" },
            segment,
            { ...segment, id: "seg-03", key: "third", sourceText: "Third" },
          ],
        }),
        { intl, services: { lookupSegmentConcordance } },
      );
      for (const id of ["seg-01", "seg-02", "seg-03"]) await created.controller.loadConcordance(id);
      lookupSegmentConcordance.mockClear().mockResolvedValue(answer("new"));
      const shown = (id: string) =>
        created.workspace.intelligenceState.bySegment[id]?.translationMemoryMatches?.map(
          (match) => match.targetText,
        );
      return { ...created, lookupSegmentConcordance, shown };
    };

    it("looks the open string up again, and others with its source text when they open", async () => {
      const { controller, lookupSegmentConcordance, shown } = await setUp();
      controller.forgetMemoryMatches("seg-02", "Second");
      await vi.waitFor(() => expect(shown("seg-02")).toEqual(["new"]));
      expect(lookupSegmentConcordance).toHaveBeenCalledTimes(1);
      expect(shown("seg-01")).toEqual([]);
      expect(shown("seg-03")).toEqual(["old"]);

      await controller.loadConcordance("seg-01");
      await controller.loadConcordance("seg-03");
      expect(shown("seg-01")).toEqual(["new"]);
      expect(lookupSegmentConcordance).toHaveBeenCalledTimes(2);
    });

    it("drops an answer that was on its way when the string was approved", async () => {
      const { controller, workspace, lookupSegmentConcordance, shown } = await setUp();
      let finish: (result: ContentEditorSegmentConcordanceResult) => void = () => {};
      lookupSegmentConcordance.mockReturnValueOnce(
        new Promise((resolve) => {
          finish = resolve;
        }),
      );
      const late = controller.reloadConcordance("seg-01");
      controller.forgetMemoryMatches("seg-01", "Second");
      finish(answer("late"));
      await late;
      expect(shown("seg-01")).toEqual([]);
      expect(workspace.intelligenceState.concordanceLoadingSegmentId).toBeNull();
    });
  });

  describe("panelVisible", () => {
    it("loads visual context for non-native providers", async () => {
      const visualContext = {
        screenshots: [
          {
            id: "shot-1",
            name: "Sign-in",
            imageUrl: "https://example.com/shot.png",
            width: 800,
            height: 600,
            markers: [],
          },
        ],
      };
      const lookupSegmentVisualContext = vi.fn().mockResolvedValue(visualContext);
      const workspace = createTestWorkspace({
        fileContext: {
          sourcePath: "app/page.tsx",
          filename: "page.tsx",
          sourceLocale: "en-US",
          targetLocale: "vi",
          providerKind: "crowdin",
          canEditTranslations: true,
          canAddComments: true,
        },
      });
      const { controller } = createController(workspace, {
        intl,
        services: { lookupSegmentVisualContext },
      });

      controller.panelVisible("seg-02");
      await vi.waitFor(() =>
        expect(workspace.intelligenceState.bySegment["seg-02"]?.visualContext).toEqual(
          visualContext,
        ),
      );
      expect(workspace.intelligenceState.isLoadingVisualContext).toBe(false);
    });

    it("does not merge visual context after a file scope change", async () => {
      let resolveVisualContext: ((value: { screenshots: never[] }) => void) | undefined;
      const lookupSegmentVisualContext = vi.fn(
        () =>
          new Promise<{ screenshots: never[] }>((resolve) => {
            resolveVisualContext = resolve;
          }),
      );
      const workspace = createTestWorkspace({
        fileContext: {
          sourcePath: "app/page.tsx",
          filename: "page.tsx",
          sourceLocale: "en-US",
          targetLocale: "vi",
          providerKind: "crowdin",
          canEditTranslations: true,
          canAddComments: true,
        },
      });
      const { controller } = createController(workspace, {
        intl,
        services: { lookupSegmentVisualContext },
      });
      workspace.attachControllers(controller);

      controller.panelVisible("seg-02");
      workspace.prepareFileScopeChange({
        sourcePath: "locales/messages.po",
        sourceLocale: "en-US",
        targetLocale: "fr-FR",
      });
      workspace.ingestQueue(
        createContentEditorWorkspaceState({
          selectedSegmentId: "seg-02",
          segments: [
            {
              id: "seg-02",
              index: 1,
              key: "hello",
              sourceText: "Hello",
              targetText: "Bonjour",
              sourceLocale: "en-US",
              targetLocale: "fr-FR",
              status: "pending",
            },
          ],
          queueSegments: [{ id: "seg-02", index: 1, key: "hello", sourceText: "Hello" }],
          fileContext: {
            sourcePath: "locales/messages.po",
            filename: "messages.po",
            sourceLocale: "en-US",
            targetLocale: "fr-FR",
            providerKind: "crowdin",
            canEditTranslations: true,
            canAddComments: true,
          },
        }),
      );

      resolveVisualContext?.({ screenshots: [] });
      await Promise.resolve();
      await Promise.resolve();

      expect(workspace.intelligenceState.bySegment["seg-02"]?.visualContext).toBeUndefined();
      expect(workspace.intelligenceState.isLoadingVisualContext).toBe(false);
    });

    it("loads visual context for native providers", async () => {
      const visualContext = { screenshots: [] };
      const lookupSegmentVisualContext = vi.fn().mockResolvedValue(visualContext);
      const workspace = createTestWorkspace({
        fileContext: {
          sourcePath: "app/page.tsx",
          filename: "page.tsx",
          sourceLocale: "en-US",
          targetLocale: "vi",
          providerKind: "native",
          canEditTranslations: true,
          canAddComments: true,
        },
      });
      const { controller } = createController(workspace, {
        intl,
        services: { lookupSegmentVisualContext },
      });

      controller.panelVisible("seg-02");
      await vi.waitFor(() =>
        expect(workspace.intelligenceState.bySegment["seg-02"]?.visualContext).toEqual(
          visualContext,
        ),
      );
      expect(lookupSegmentVisualContext).toHaveBeenCalledOnce();
    });

    it("loads visual context when providerKind is null", async () => {
      const visualContext = { screenshots: [] };
      const lookupSegmentVisualContext = vi.fn().mockResolvedValue(visualContext);
      const workspace = createTestWorkspace({
        fileContext: {
          sourcePath: "app/page.tsx",
          filename: "page.tsx",
          sourceLocale: "en-US",
          targetLocale: "vi",
          providerKind: null,
          canEditTranslations: true,
          canAddComments: true,
        },
      });
      const { controller } = createController(workspace, {
        intl,
        services: { lookupSegmentVisualContext },
      });

      controller.panelVisible("seg-02");
      await vi.waitFor(() =>
        expect(workspace.intelligenceState.bySegment["seg-02"]?.visualContext).toEqual(
          visualContext,
        ),
      );
      expect(lookupSegmentVisualContext).toHaveBeenCalledOnce();
    });

    it("records visual context failures as warn checks", async () => {
      const lookupSegmentVisualContext = vi
        .fn()
        .mockRejectedValue(new Error("Screenshots offline"));
      const workspace = createTestWorkspace({
        fileContext: {
          sourcePath: "app/page.tsx",
          filename: "page.tsx",
          sourceLocale: "en-US",
          targetLocale: "vi",
          providerKind: "phrase",
          canEditTranslations: true,
          canAddComments: true,
        },
      });
      const { controller } = createController(workspace, {
        intl,
        services: { lookupSegmentVisualContext },
      });

      controller.panelVisible("seg-02");
      await vi.waitFor(() =>
        expect(workspace.intelligenceState.segmentFormatChecks["seg-02"]).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              id: "visual-context-failed-seg-02",
              status: "warn",
            }),
          ]),
        ),
      );
      expect(workspace.intelligenceState.isLoadingVisualContext).toBe(false);
    });

    it("clears visual context loading when cached visual context already exists", () => {
      const lookupSegmentVisualContext = vi.fn();
      const workspace = createTestWorkspace({
        segmentIntelligence: {
          "seg-02": {
            ...createContentEditorWorkspaceState().intelligence,
            visualContext: { screenshots: [] },
          },
        },
        fileContext: {
          sourcePath: "app/page.tsx",
          filename: "page.tsx",
          sourceLocale: "en-US",
          targetLocale: "vi",
          providerKind: "crowdin",
          canEditTranslations: true,
          canAddComments: true,
        },
      });
      workspace.setVisualContextLoading(true);
      const { controller } = createController(workspace, {
        intl,
        services: { lookupSegmentVisualContext },
      });

      controller.panelVisible("seg-02");

      expect(lookupSegmentVisualContext).not.toHaveBeenCalled();
      expect(workspace.intelligenceState.isLoadingVisualContext).toBe(false);
    });

    it("loads cached agent context without requiring fresh lookup availability", async () => {
      const lookupSegmentContext = vi.fn().mockResolvedValue("Cached repository context.");
      const { controller, workspace } = createController(undefined, {
        intl,
        services: { lookupSegmentContext },
      });

      controller.panelVisible("seg-02");

      await vi.waitFor(() =>
        expect(lookupSegmentContext).toHaveBeenCalledWith(
          expect.objectContaining({ id: "seg-02" }),
          {
            cachedOnly: true,
          },
        ),
      );
      expect(workspace.intelligenceState.bySegment["seg-02"]?.agentContext).toBe(
        "Cached repository context.",
      );
      expect(workspace.intelligenceState.revealedAgentContextSegmentIds.has("seg-02")).toBe(true);
    });

    it("loads only concordance through ensureConcordance", async () => {
      const lookupSegmentConcordance = vi.fn().mockResolvedValue({});
      const lookupSegmentContext = vi.fn().mockResolvedValue("Cached repository context.");
      const lookupSegmentVisualContext = vi.fn().mockResolvedValue({ screenshots: [] });
      const { controller } = createController(undefined, {
        intl,
        services: { lookupSegmentConcordance, lookupSegmentContext, lookupSegmentVisualContext },
      });

      controller.ensureConcordance("seg-02");
      controller.ensureConcordance("seg-02");

      await vi.waitFor(() => expect(lookupSegmentConcordance).toHaveBeenCalledTimes(1));
      expect(lookupSegmentContext).not.toHaveBeenCalled();
      expect(lookupSegmentVisualContext).not.toHaveBeenCalled();
    });

    it("replaces repository context without resetting CAT state or accepting a stale response", async () => {
      let resolveOldContext: ((context: string) => void) | undefined;
      const oldLookup = vi.fn(
        () =>
          new Promise<string>((resolve) => {
            resolveOldContext = resolve;
          }),
      );
      const newLookup = vi.fn().mockResolvedValue("New repository context.");
      const testWorkspace = createTestWorkspace();
      // The repository's context is fetched again only while a view shows it.
      testWorkspace.viewInputs.showCompactPanel("ai");
      const { controller, workspace } = createController(testWorkspace, {
        intl,
        services: { lookupSegmentContext: oldLookup },
      });
      workspace.setTargetText("seg-02", "Unsaved draft");

      expect(oldLookup).toHaveBeenCalledTimes(1);
      controller.configure({
        intl,
        services: { lookupSegmentContext: newLookup },
      });

      await vi.waitFor(() =>
        expect(workspace.intelligenceState.bySegment["seg-02"]?.agentContext).toBe(
          "New repository context.",
        ),
      );
      expect(workspace.getSegmentView("seg-02")?.targetText).toBe("Unsaved draft");
      expect(workspace.queue.selectedSegmentId).toBe("seg-02");

      resolveOldContext?.("Old repository context.");
      await Promise.resolve();

      expect(workspace.intelligenceState.bySegment["seg-02"]?.agentContext).toBe(
        "New repository context.",
      );
    });
  });

  describe("visible views", () => {
    function createVisibleViewsController(
      layout: (workspace: ReturnType<typeof createTestWorkspace>) => void,
    ) {
      const services = {
        lookupSegmentConcordance: vi.fn().mockResolvedValue({
          glossaryTerms: [],
          translationMemoryMatches: [],
        }),
        lookupSegmentContext: vi.fn().mockResolvedValue(null),
        lookupSegmentVisualContext: vi.fn().mockResolvedValue({ screenshots: [] }),
      };
      const workspace = createTestWorkspace();
      workspace.viewInputs.setCompact(false);
      workspace.viewInputs.showCompactPanel("edit");
      // The grid, with Key details (context + code context) open in the right sidebar.
      workspace.layout.openFamily("strings");
      showView(workspace, "key");
      layout(workspace);
      const { controller } = createController(workspace, { intl, services });
      return { controller, workspace, services };
    }

    function showView(
      workspace: ReturnType<typeof createTestWorkspace>,
      view: Parameters<ReturnType<typeof createTestWorkspace>["layout"]["openView"]>[0],
    ) {
      workspace.layout.openView(view);
      applyPendingContentEditorLayout(workspace.layout);
    }

    function setRightSidebarCollapsed(
      workspace: ReturnType<typeof createTestWorkspace>,
      collapsed: boolean,
    ) {
      workspace.layout.setSlotCollapsed("right", collapsed);
      applyPendingContentEditorLayout(workspace.layout);
    }

    function detailsLookupCounts(services: {
      lookupSegmentContext: ReturnType<typeof vi.fn>;
      lookupSegmentVisualContext: ReturnType<typeof vi.fn>;
    }) {
      return [
        services.lookupSegmentContext.mock.calls.length,
        services.lookupSegmentVisualContext.mock.calls.length,
      ];
    }

    it("fetches what the visible docked views show when it starts", () => {
      const { services } = createVisibleViewsController(() => undefined);

      expect(services.lookupSegmentConcordance).toHaveBeenCalledTimes(1);
      expect(detailsLookupCounts(services)).toEqual([1, 0]);
    });

    it("fetches visual context once its view is shown", () => {
      const { workspace, services } = createVisibleViewsController(() => undefined);

      showView(workspace, "visual");
      expect(detailsLookupCounts(services)).toEqual([1, 1]);
    });

    it("fetches only concordance for the grid while the right sidebar is collapsed", () => {
      const { services } = createVisibleViewsController((workspace) =>
        setRightSidebarCollapsed(workspace, true),
      );

      expect(services.lookupSegmentConcordance).toHaveBeenCalledTimes(1);
      expect(detailsLookupCounts(services)).toEqual([0, 0]);
    });

    it("stops fetching while collapsed and fetches once when the sidebar reopens", () => {
      const { workspace, services } = createVisibleViewsController((workspace) =>
        setRightSidebarCollapsed(workspace, true),
      );

      workspace.setSelectedSegmentId("seg-03");
      expect(detailsLookupCounts(services)).toEqual([0, 0]);

      setRightSidebarCollapsed(workspace, false);
      expect(detailsLookupCounts(services)).toEqual([1, 0]);
      expect(services.lookupSegmentContext).toHaveBeenCalledWith(
        expect.objectContaining({ id: "seg-03" }),
        { cachedOnly: true },
      );

      setRightSidebarCollapsed(workspace, true);
      setRightSidebarCollapsed(workspace, false);
      expect(detailsLookupCounts(services)).toEqual([1, 0]);
    });

    it("stops fetching context when the sidebar switches to another tab", () => {
      const { workspace, services } = createVisibleViewsController((workspace) =>
        showView(workspace, "qa"),
      );
      expect(detailsLookupCounts(services)).toEqual([0, 0]);

      workspace.setSelectedSegmentId("seg-03");
      expect(detailsLookupCounts(services)).toEqual([0, 0]);
      // The grid still highlights glossary terms, so concordance follows the selection.
      expect(services.lookupSegmentConcordance).toHaveBeenCalledTimes(2);

      showView(workspace, "key");
      expect(detailsLookupCounts(services)).toEqual([1, 0]);

      showView(workspace, "comments");
      showView(workspace, "key");
      expect(detailsLookupCounts(services)).toEqual([1, 0]);
    });

    it("fetches nothing for a narrow-workspace tab that isn't selected", () => {
      const { workspace, services } = createVisibleViewsController((workspace) => {
        workspace.viewInputs.setCompact(true);
        workspace.viewInputs.showCompactPanel("queue");
      });
      expect(services.lookupSegmentConcordance).not.toHaveBeenCalled();
      expect(detailsLookupCounts(services)).toEqual([0, 0]);

      workspace.viewInputs.showCompactPanel("ai");
      expect(services.lookupSegmentConcordance).toHaveBeenCalledTimes(1);
      expect(detailsLookupCounts(services)).toEqual([1, 1]);

      workspace.viewInputs.showCompactPanel("queue");
      workspace.viewInputs.showCompactPanel("ai");
      expect(services.lookupSegmentConcordance).toHaveBeenCalledTimes(1);
      expect(detailsLookupCounts(services)).toEqual([1, 1]);
    });

    it("fetches nothing after it is disposed", () => {
      const { controller, workspace, services } = createVisibleViewsController((workspace) =>
        setRightSidebarCollapsed(workspace, true),
      );
      controller.dispose();

      setRightSidebarCollapsed(workspace, false);
      expect(detailsLookupCounts(services)).toEqual([0, 0]);
    });
  });

  describe("askQuestion", () => {
    it("reveals cached context without refetching when forceRefresh is false", async () => {
      const lookupSegmentContext = vi.fn();
      const workspace = createTestWorkspace({
        segmentIntelligence: {
          "seg-02": {
            ...createContentEditorWorkspaceState().intelligence,
            agentContext: "Existing context.",
          },
        },
      });
      const { controller } = createController(workspace, {
        intl,
        services: { lookupSegmentContext },
      });

      await controller.askQuestion("seg-02");

      expect(lookupSegmentContext).not.toHaveBeenCalled();
      expect(workspace.intelligenceState.revealedAgentContextSegmentIds.has("seg-02")).toBe(true);
    });

    it("returns false when revealing cached context without refetching", async () => {
      const lookupSegmentContext = vi.fn();
      const workspace = createTestWorkspace({
        segmentIntelligence: {
          "seg-02": {
            ...createContentEditorWorkspaceState().intelligence,
            agentContext: "Existing context.",
          },
        },
      });
      const { controller } = createController(workspace, {
        intl,
        services: { lookupSegmentContext },
      });

      await expect(controller.askQuestion("seg-02")).resolves.toBe(false);
    });

    it("refetches agent context when forceRefresh is true", async () => {
      const lookupSegmentContext = vi.fn().mockResolvedValue("Updated context.");
      const workspace = createTestWorkspace({
        segmentIntelligence: {
          "seg-02": {
            ...createContentEditorWorkspaceState().intelligence,
            agentContext: "Old context.",
          },
        },
      });
      const { controller } = createController(workspace, {
        intl,
        services: { lookupSegmentContext },
      });

      await controller.askQuestion("seg-02", { forceRefresh: true });

      expect(lookupSegmentContext).toHaveBeenCalledWith(expect.objectContaining({ id: "seg-02" }), {
        forceRefresh: true,
      });
      expect(workspace.intelligenceState.bySegment["seg-02"]?.agentContext).toBe(
        "Updated context.",
      );
    });

    it("returns true after a successful fresh lookup", async () => {
      const lookupSegmentContext = vi.fn().mockResolvedValue("Fresh context.");
      const workspace = createTestWorkspace();
      const { controller } = createController(workspace, {
        intl,
        services: { lookupSegmentContext },
      });

      await expect(controller.askQuestion("seg-02")).resolves.toBe(true);
    });

    it("records context lookup failures as format checks", async () => {
      const lookupSegmentContext = vi.fn().mockRejectedValue(new Error("Repository not selected."));
      const { controller, workspace } = createController(undefined, {
        intl,
        services: { lookupSegmentContext },
      });

      await controller.askQuestion("seg-02");

      expect(workspace.intelligenceState.segmentFormatChecks["seg-02"]).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: "context-lookup-failed-seg-02",
            message: "Repository not selected.",
          }),
        ]),
      );
    });
  });

  describe("loadVisualContextPreview", () => {
    async function bundleBlob() {
      const zip = new JSZip();
      zip.file(
        "manifest.json",
        JSON.stringify({
          format: "hlpreview",
          version: 1,
          source: { type: "html", screenId: "card" },
          locale: "en",
          viewport: { width: 320, height: 240 },
          nodes: [{ id: "n1", key: "second" }],
        }),
      );
      zip.file("index.html", '<p data-hl-node="n1">Second</p>');
      return new Blob([await zip.generateAsync({ type: "arraybuffer" })]);
    }

    it("is unavailable without a preview service", async () => {
      const { controller } = createController();

      const result = await controller.loadVisualContextPreview("rev-1");

      expect(isErr(result) && result.error).toEqual({ code: "unavailable" });
    });

    it("downloads a revision once for every load and unpacks it", async () => {
      const blob = await bundleBlob();
      const loadVisualContextPreview = vi.fn().mockResolvedValue(blob);
      const { controller } = createController(undefined, {
        intl,
        services: { loadVisualContextPreview },
      });

      const [first, second] = await Promise.all([
        controller.loadVisualContextPreview("rev-1"),
        controller.loadVisualContextPreview("rev-1"),
      ]);
      await controller.loadVisualContextPreview("rev-1");

      expect(loadVisualContextPreview).toHaveBeenCalledTimes(1);
      expect(first).toBe(second);
      expect(isOk(first) && first.value.manifest.nodes).toEqual([{ id: "n1", key: "second" }]);
    });

    it("forgets a failed load so the next one tries again", async () => {
      const blob = await bundleBlob();
      const loadVisualContextPreview = vi
        .fn()
        .mockRejectedValueOnce(new Error("offline"))
        .mockResolvedValueOnce(blob);
      const { controller } = createController(undefined, {
        intl,
        services: { loadVisualContextPreview },
      });

      const failed = await controller.loadVisualContextPreview("rev-1");
      const retried = await controller.loadVisualContextPreview("rev-1");

      expect(isErr(failed) && failed.error).toEqual({ code: "load_failed" });
      expect(isOk(retried)).toBe(true);
      expect(loadVisualContextPreview).toHaveBeenCalledTimes(2);
    });

    it("keeps only the most recently used bundles", async () => {
      const blob = await bundleBlob();
      const loadVisualContextPreview = vi.fn().mockResolvedValue(blob);
      const { controller } = createController(undefined, {
        intl,
        services: { loadVisualContextPreview },
      });

      for (let index = 0; index <= CONTENT_EDITOR_PREVIEW_BUNDLE_CACHE_SIZE; index += 1) {
        await controller.loadVisualContextPreview(`rev-${index}`);
      }
      await controller.loadVisualContextPreview(`rev-${CONTENT_EDITOR_PREVIEW_BUNDLE_CACHE_SIZE}`);
      expect(loadVisualContextPreview).toHaveBeenCalledTimes(
        CONTENT_EDITOR_PREVIEW_BUNDLE_CACHE_SIZE + 1,
      );
      // The oldest was dropped to make room.
      await controller.loadVisualContextPreview("rev-0");
      expect(loadVisualContextPreview).toHaveBeenCalledTimes(
        CONTENT_EDITOR_PREVIEW_BUNDLE_CACHE_SIZE + 2,
      );
    });
  });
});
