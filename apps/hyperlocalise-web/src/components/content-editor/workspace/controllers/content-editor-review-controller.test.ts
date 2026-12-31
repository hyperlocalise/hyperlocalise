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
import type { ContentEditorWorkspaceServices } from "@/components/content-editor/shared/dependencies";
import { QueryClient } from "@tanstack/react-query";
import type { IntlShape } from "react-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { ContentEditorFailures } from "@/packages/content-editor/showing-failures/failures";
import type { ContentEditorQueueFilter } from "@/packages/content-editor/filtering-strings/queue-filter";
import { createContentEditorWorkspaceState } from "@/components/content-editor/shared/content-editor.fixture";
import type {
  ContentEditorFormatCheck,
  ContentEditorGlossaryTerm,
  ContentEditorSegmentStatus,
} from "@/packages/strings/describing-strings/string-types";

import { createCatTranslation } from "@/components/content-editor/shared/content-editor-api.fixture";
import { ContentEditorStaleTranslationError } from "@/components/content-editor/shared/content-editor-stale-translation-error";
import { ApiResponseError } from "@/lib/api-error";

import {
  createCatWorkspace,
  type ContentEditorWorkspaceOrchestrator,
} from "../content-editor-workspace-orchestrator";
import { ContentEditorReviewController } from "./content-editor-review-controller";
import { concordanceFailedCheckId } from "./content-editor-lookup-failure-checks";

const intl = {
  formatMessage: (descriptor: { defaultMessage?: string }) => descriptor.defaultMessage ?? "",
} as IntlShape;

const failures = new ContentEditorFailures();

function createTestWorkspace(
  overrides: Parameters<typeof createContentEditorWorkspaceState>[0] = {},
) {
  return createCatWorkspace(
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
}

function createController(
  workspace = createTestWorkspace(),
  {
    queueFilter = "all",
    usesServerQueueFilter = false,
    ...ports
  }: Partial<ConstructorParameters<typeof ContentEditorReviewController>[1]> & {
    queueFilter?: ContentEditorQueueFilter;
    usesServerQueueFilter?: boolean;
  } = {},
) {
  if (workspace.queue.filter !== queueFilter) {
    workspace.queue.setFilter(queueFilter);
  }
  workspace.queue.setUsesServerFilter(usesServerQueueFilter);
  const controller = new ContentEditorReviewController(workspace, {
    intl,
    failures,
    ...ports,
  });
  controller.start();
  return { controller, workspace };
}

/** Applies a filter to the workspace and reads the rows it shows. */
function filteredQueue(
  workspace: ContentEditorWorkspaceOrchestrator,
  filter: ContentEditorQueueFilter,
  usesServerFilter: boolean,
) {
  workspace.queue.setFilter(filter);
  workspace.queue.setUsesServerFilter(usesServerFilter);
  return workspace.filteredQueueSegments;
}

beforeEach(() => {
  vi.useRealTimers();
});

afterEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
});

describe("ContentEditorReviewController", () => {
  it("reports a fixed QA check, but not problems that come and go while typing", async () => {
    const workspace = createTestWorkspace({ selectedSegmentId: "seg-01" });
    workspace.firstStrings.start(["qa-check"], { isNew: true });
    const { controller } = createController(workspace, {
      services: {
        validateFormat: async (_segment, value) =>
          value.includes("bad")
            ? [{ id: "tone", label: "Tone", status: "warn", message: "Too casual" }]
            : [],
      },
    });
    const check = async (id: string, text: string) => {
      workspace.setTargetText(id, text);
      await controller.runChecks(workspace.getSegmentView(id)!, text);
    };

    await check("seg-01", "bad start");
    await check("seg-01", "good end");
    expect(workspace.firstStrings.isDone("qa-check")).toBe(false);

    workspace.markSegmentSaved("seg-01", "bad saved", "needs_review");
    await controller.runChecks(workspace.getSegmentView("seg-01")!, "bad saved");
    await check("seg-01", "good now");
    expect(workspace.firstStrings.isDone("qa-check")).toBe(true);
    controller.dispose();
  });

  it("stops selected-segment review reactions after disposal", async () => {
    const validateFormat = vi.fn().mockResolvedValue([]);
    const workspace = createTestWorkspace();
    const controller = new ContentEditorReviewController(workspace, {
      intl,
      failures,
      services: { validateFormat },
    });
    controller.start();
    await vi.waitFor(() => expect(validateFormat).toHaveBeenCalledTimes(1));

    controller.dispose();
    workspace.setSelectedSegmentId(workspace.queue.segments[1]?.id ?? "");

    await Promise.resolve();
    expect(validateFormat).toHaveBeenCalledTimes(1);
  });

  it("revalidates open checks when validateFormat identity changes after start", async () => {
    const firstValidate = vi.fn().mockResolvedValue([]);
    const secondValidate = vi.fn().mockResolvedValue([]);
    const workspace = createTestWorkspace();
    const controller = new ContentEditorReviewController(workspace, {
      intl,
      failures,
      services: { validateFormat: firstValidate },
    });
    controller.start();
    await vi.waitFor(() => expect(firstValidate).toHaveBeenCalledTimes(1));

    controller.configure({
      intl,
      failures,
      services: { validateFormat: secondValidate },
    });

    await vi.waitFor(() => expect(secondValidate).toHaveBeenCalledTimes(1));
    expect(firstValidate).toHaveBeenCalledTimes(1);
    expect(secondValidate).toHaveBeenCalledWith(
      expect.objectContaining({ id: "seg-02" }),
      "",
      expect.any(Array),
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it("does not revalidate when only the services object identity changes", async () => {
    const validateFormat = vi.fn().mockResolvedValue([]);
    const workspace = createTestWorkspace();
    const controller = new ContentEditorReviewController(workspace, {
      intl,
      failures,
      services: { validateFormat },
    });
    controller.start();
    await vi.waitFor(() => expect(validateFormat).toHaveBeenCalledTimes(1));

    controller.configure({
      intl,
      failures,
      services: { validateFormat },
    });

    await Promise.resolve();
    expect(validateFormat).toHaveBeenCalledTimes(1);
  });

  describe("side-by-side visible checks", () => {
    it("does not flag empty translations on unfocused visible rows", async () => {
      const validateFormat = vi.fn().mockResolvedValue([]);
      const workspace = createTestWorkspace({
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
            targetText: "Deuxième",
            sourceLocale: "en-US",
            targetLocale: "vi",
            status: "needs_review",
          },
          {
            id: "seg-03",
            index: 3,
            key: "third",
            sourceText: "Third",
            targetText: "",
            sourceLocale: "en-US",
            targetLocale: "vi",
            status: "pending",
          },
        ],
      });
      workspace.layout.openFamily("strings");
      workspace.ui.setSideBySideViewport({
        visibleSegmentIds: ["seg-01", "seg-02", "seg-03"],
        loadSegmentIds: ["seg-01", "seg-02", "seg-03"],
      });

      const controller = new ContentEditorReviewController(workspace, {
        intl,
        failures,
        services: { validateFormat },
      });
      controller.start();

      await vi.waitFor(() => expect(validateFormat).toHaveBeenCalled());
      expect(
        validateFormat.mock.calls
          .map((call) => (call[0] as { id: string }).id)
          .toSorted((left, right) => left.localeCompare(right)),
      ).toEqual(["seg-01", "seg-02"]);
      controller.dispose();
    });

    it("waits until a visible target hydrates before running checks", async () => {
      const validateFormat = vi.fn().mockResolvedValue([]);
      const workspace = createCatWorkspace(
        createContentEditorWorkspaceState({
          selectedSegmentId: "seg-01",
          queueSegments: [
            { id: "seg-01", index: 1, key: "first", sourceText: "First" },
            { id: "seg-02", index: 2, key: "second", sourceText: "Second" },
          ],
          segments: [],
        }),
      );
      workspace.layout.openFamily("strings");
      workspace.ui.setSideBySideViewport({
        visibleSegmentIds: ["seg-01", "seg-02"],
        loadSegmentIds: ["seg-01", "seg-02"],
      });

      const controller = new ContentEditorReviewController(workspace, {
        intl,
        failures,
        services: { validateFormat },
      });
      controller.start();

      await Promise.resolve();
      expect(validateFormat).not.toHaveBeenCalled();

      workspace.applySegmentTarget("seg-01", {
        text: "Premier",
        externalTranslationId: "translation-1",
        isApproved: false,
      });
      workspace.applySegmentTarget("seg-02", {
        text: "Deuxième",
        externalTranslationId: "translation-2",
        isApproved: false,
      });

      await vi.waitFor(() => expect(validateFormat).toHaveBeenCalled());
      expect(
        validateFormat.mock.calls
          .map((call) => (call[0] as { id: string }).id)
          .toSorted((left, right) => left.localeCompare(right)),
      ).toEqual(["seg-01", "seg-02"]);
      controller.dispose();
    });
    it("re-runs checks for a visible row whose results were dropped by a page change", async () => {
      const validateFormat = vi
        .fn()
        .mockResolvedValue([
          { id: "qa-check", label: "QA", status: "pass", message: "Looks fine." },
        ]);
      const workspace = createTestWorkspace({ selectedSegmentId: "seg-02" });
      workspace.layout.openFamily("strings");
      workspace.ui.setSideBySideViewport({
        visibleSegmentIds: ["seg-01", "seg-03"],
        loadSegmentIds: ["seg-01", "seg-03"],
      });
      const { controller } = createController(workspace, { services: { validateFormat } });
      await vi.waitFor(() =>
        expect(workspace.intelligenceState.segmentFormatChecks["seg-03"]).toBeDefined(),
      );
      const seg03Runs = () =>
        validateFormat.mock.calls.filter((call) => (call[0] as { id: string }).id === "seg-03")
          .length;
      expect(seg03Runs()).toBe(1);

      // seg-03 leaves the queue window, then comes back with the same text.
      const queueSegment = (id: string, index: number) => ({
        id,
        index,
        key: id,
        sourceText: id,
      });
      workspace.hydrateFromServerSnapshot(
        createContentEditorWorkspaceState({
          selectedSegmentId: "seg-02",
          queueSegments: [queueSegment("seg-01", 1), queueSegment("seg-02", 2)],
          segmentFormatChecks: {},
        }),
      );
      expect(workspace.intelligenceState.segmentFormatChecks["seg-03"]).toBeUndefined();
      workspace.hydrateFromServerSnapshot(
        createContentEditorWorkspaceState({
          selectedSegmentId: "seg-02",
          queueSegments: [
            queueSegment("seg-01", 1),
            queueSegment("seg-02", 2),
            queueSegment("seg-03", 3),
          ],
          segmentFormatChecks: {},
        }),
      );
      workspace.applySegmentTarget("seg-03", {
        text: "Troisième",
        externalTranslationId: "translation-3",
        isApproved: false,
      });

      await vi.waitFor(() => expect(seg03Runs()).toBe(2));
      await vi.waitFor(() =>
        expect(workspace.intelligenceState.segmentFormatChecks["seg-03"]).toBeDefined(),
      );
      controller.dispose();
    });

    it("does not retry a visible row in a loop when a run commits no checks", async () => {
      const abortError = Object.assign(new Error("aborted"), { name: "AbortError" });
      const validateFormat = vi.fn().mockRejectedValue(abortError);
      const workspace = createTestWorkspace({ selectedSegmentId: "seg-02" });
      workspace.layout.openFamily("strings");
      workspace.ui.setSideBySideViewport({
        visibleSegmentIds: ["seg-03"],
        loadSegmentIds: ["seg-03"],
      });
      const { controller } = createController(workspace, { services: { validateFormat } });

      const seg03Runs = () =>
        validateFormat.mock.calls.filter((call) => (call[0] as { id: string }).id === "seg-03")
          .length;
      await vi.waitFor(() => expect(seg03Runs()).toBe(1));
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(seg03Runs()).toBe(1);
      controller.dispose();
    });

    it("hydrates server-batched QA checks synchronously for visible and overscan rows without calling validateFormat", async () => {
      const validateFormat = vi.fn().mockResolvedValue([]);
      const serverCheck: ContentEditorFormatCheck = {
        id: "format-parity",
        label: "Format",
        status: "pass",
        message: "Checks passed",
        category: "placeholder",
      };
      const resolveServerTargetQaChecks = vi.fn(
        (_segment, target: { qaChecks?: readonly ContentEditorFormatCheck[] }) =>
          target.qaChecks ? [...target.qaChecks] : null,
      );
      const workspace = createTestWorkspace({ selectedSegmentId: "seg-02" });
      workspace.layout.openFamily("strings");
      workspace.applySegmentTarget("seg-01", {
        text: "Première",
        externalTranslationId: "translation-1",
        isApproved: false,
        qaChecks: [serverCheck],
      });
      workspace.applySegmentTarget("seg-02", {
        text: "Deuxième",
        externalTranslationId: "translation-2",
        isApproved: false,
        qaChecks: [serverCheck],
      });
      workspace.applySegmentTarget("seg-03", {
        text: "Troisième",
        externalTranslationId: "translation-3",
        isApproved: false,
        qaChecks: [serverCheck],
      });
      // seg-03 is in overscan (loadSegmentIds) but NOT yet in visibleSegmentIds.
      workspace.ui.setSideBySideViewport({
        visibleSegmentIds: ["seg-01", "seg-02"],
        loadSegmentIds: ["seg-01", "seg-02", "seg-03"],
      });

      const { controller } = createController(workspace, {
        services: { validateFormat, resolveServerTargetQaChecks },
      });

      expect(workspace.intelligenceState.segmentFormatChecks["seg-01"]).toEqual([serverCheck]);
      expect(workspace.intelligenceState.segmentFormatChecks["seg-02"]).toEqual([serverCheck]);
      expect(workspace.intelligenceState.segmentFormatChecks["seg-03"]).toEqual([serverCheck]);
      expect(workspace.intelligenceState.formatCheckLoadingSegmentIds.size).toBe(0);
      expect(validateFormat).not.toHaveBeenCalled();

      // Local edit on the focused segment falls back to validateFormat.
      const editedSegment = workspace.getSegmentView("seg-02")!;
      await controller.runChecks(editedSegment, "Deuxième modifié");
      expect(validateFormat).toHaveBeenCalledTimes(1);
      controller.dispose();
    });
  });

  describe("runChecks and scheduleChecks", () => {
    it("merges QA checks from runQaChecks", async () => {
      const qaCheck: ContentEditorFormatCheck = {
        id: "qa-1",
        label: "QA",
        status: "warn",
        message: "Length warning",
      };
      const runQaChecks = vi.fn().mockResolvedValue([qaCheck]);
      const { controller, workspace } = createController(undefined, {
        services: { runQaChecks },
      });
      const segment = workspace.getSegmentView("seg-02");
      expect(segment).toBeDefined();

      await controller.runChecks(segment!, "Deuxième");

      expect(workspace.intelligenceState.segmentFormatChecks["seg-02"]).toEqual(
        expect.arrayContaining([expect.objectContaining({ id: "qa-1" })]),
      );
    });

    it("keeps a refused save reported when the checks run again, until the text is saved", async () => {
      const onApprove = vi
        .fn()
        .mockRejectedValueOnce(new Error("Provider rejected the update."))
        .mockResolvedValue("reviewed");
      const { controller, workspace } = createController(undefined, {
        services: { validateFormat: vi.fn().mockResolvedValue([]) },
        review: { onApprove },
      });
      const checkIds = () =>
        (workspace.intelligenceState.segmentFormatChecks["seg-02"] ?? []).map((check) => check.id);

      await controller.approve("seg-02", "Deuxième");
      await controller.runChecks(workspace.getSegmentView("seg-02")!, "Deuxième");
      expect(checkIds()).toContain("save-failed-seg-02");

      await controller.approve("seg-02", "Deuxième");
      expect(onApprove).toHaveBeenCalledTimes(2);
      expect(checkIds()).not.toContain("save-failed-seg-02");
    });

    it("keeps a failed lookup reported when the checks run again", async () => {
      const qaCheck: ContentEditorFormatCheck = {
        id: "qa-1",
        label: "QA",
        status: "warn",
        message: "Length warning",
      };
      const { controller, workspace } = createController(undefined, {
        services: { runQaChecks: vi.fn().mockResolvedValue([qaCheck]) },
      });
      workspace.upsertFormatCheck("seg-02", {
        id: concordanceFailedCheckId("seg-02"),
        label: "Concordance search",
        status: "fail",
        message: "Translation memory is unavailable.",
        category: "qa",
      });

      await controller.runChecks(workspace.getSegmentView("seg-02")!, "Deuxième");

      expect(
        workspace.intelligenceState.segmentFormatChecks["seg-02"]?.map((check) => check.id),
      ).toEqual(expect.arrayContaining([concordanceFailedCheckId("seg-02"), "qa-1"]));

      // A lookup that succeeds clears it; clearing a check a row does not have changes nothing.
      workspace.removeFormatCheck("seg-02", concordanceFailedCheckId("seg-02"));
      workspace.removeFormatCheck("seg-03", concordanceFailedCheckId("seg-03"));
      expect(
        workspace.intelligenceState.segmentFormatChecks["seg-02"]?.map((check) => check.id),
      ).not.toContain(concordanceFailedCheckId("seg-02"));
      expect(workspace.intelligenceState.segmentFormatChecks["seg-03"]).toBeUndefined();
    });

    it("prefers live CAT checks over matching on-demand scan findings", async () => {
      const validateFormat = vi.fn().mockResolvedValue([
        {
          id: "qa-same-as-source",
          label: "Same as source",
          status: "warn",
          message: "Live check",
          category: "qa",
        },
      ]);
      const runQaChecks = vi.fn().mockResolvedValue([
        {
          id: "qa-same-as-source",
          label: "Same as source",
          status: "warn",
          message: "Scan check",
          category: "qa",
        },
      ]);
      const { controller, workspace } = createController(undefined, {
        services: { validateFormat, runQaChecks },
      });
      const segment = workspace.getSegmentView("seg-02");
      expect(segment).toBeDefined();

      await controller.runChecks(segment!, "Deuxième");

      expect(workspace.intelligenceState.segmentFormatChecks["seg-02"]).toEqual([
        expect.objectContaining({ id: "qa-same-as-source", message: "Live check" }),
      ]);
    });

    it("uses glossaryTermsOverride when provided", async () => {
      const validateFormat = vi.fn().mockResolvedValue([]);
      const overrideTerms: ContentEditorGlossaryTerm[] = [
        {
          id: "override-1",
          source: "Second",
          target: "Deuxième",
          approved: true,
          forbidden: false,
        },
      ];
      const { controller, workspace } = createController(undefined, {
        services: { validateFormat },
      });
      const segment = workspace.getSegmentView("seg-02");
      expect(segment).toBeDefined();

      await controller.runChecks(segment!, "Deuxième", overrideTerms);

      expect(validateFormat).toHaveBeenCalledWith(
        segment,
        "Deuxième",
        overrideTerms,
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      );
    });

    it("debounces validation through scheduleChecks", async () => {
      const validateFormat = vi.fn().mockResolvedValue([]);
      const { controller, workspace } = createController(undefined, {
        services: { validateFormat },
      });
      const segment = workspace.getSegmentView("seg-02");
      expect(segment).toBeDefined();

      await vi.waitFor(() => expect(validateFormat).toHaveBeenCalledTimes(1));
      validateFormat.mockClear();

      vi.useFakeTimers();
      controller.scheduleChecks(segment!, "Deux");
      controller.scheduleChecks(segment!, "Deuxième");

      expect(validateFormat).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(300);

      expect(validateFormat).toHaveBeenCalledTimes(1);
      expect(validateFormat).toHaveBeenCalledWith(
        segment,
        "Deuxième",
        expect.any(Array),
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      );
    });
  });

  describe("runReview", () => {
    it("runs format checks without AI when includeAi is false", async () => {
      const validateFormat = vi.fn().mockResolvedValue([
        {
          id: "format-1",
          label: "Format",
          status: "pass",
          message: "Looks good",
        },
      ]);
      const generateAiRecommendation = vi.fn();
      const { controller, workspace } = createController(undefined, {
        services: { validateFormat, generateAiRecommendation },
      });

      await controller.runReview("seg-02", { includeAi: false });

      expect(generateAiRecommendation).not.toHaveBeenCalled();
      expect(workspace.intelligenceState.segmentFormatChecks["seg-02"]).toEqual(
        expect.arrayContaining([expect.objectContaining({ id: "format-1" })]),
      );
    });

    it("marks a suggestion refused for used-up AI credit and words it for people", async () => {
      const validateFormat = vi.fn().mockResolvedValue([]);
      const generateAiRecommendation = vi
        .fn()
        .mockRejectedValue(
          new ApiResponseError("server wording", { code: "ai_credit_exhausted", status: 402 }),
        );
      const { controller, workspace } = createController(undefined, {
        services: { validateFormat, generateAiRecommendation },
      });

      await controller.runReview("seg-02", { includeAi: true });

      // A string only needs translating, so a workspace on Lara gets Lara's suggestion.
      expect(generateAiRecommendation.mock.calls[0]?.[3]).toEqual({
        acceptsMachineTranslation: true,
      });
      expect(workspace.intelligenceState.aiSuggestions.failureOf("seg-02")).toEqual({
        creditExhausted: true,
        message: expect.stringContaining("Your workspace has used all of its AI credit."),
      });
    });

    it("keeps the server's message for other suggestion failures", async () => {
      const validateFormat = vi.fn().mockResolvedValue([]);
      const generateAiRecommendation = vi.fn().mockRejectedValue(new Error("Model unavailable"));
      const { controller, workspace } = createController(undefined, {
        services: { validateFormat, generateAiRecommendation },
      });

      await controller.runReview("seg-02", { includeAi: true });

      const { aiSuggestions, segmentFormatChecks } = workspace.intelligenceState;
      expect(aiSuggestions.failureOf("seg-02")).toEqual({ message: "Model unavailable" });
      expect(aiSuggestions.isWaiting("seg-02")).toBe(false);
      // It says nothing about the translation, so it is no QA check.
      expect(segmentFormatChecks["seg-02"] ?? []).toEqual([]);
    });

    describe("while a suggestion is written", () => {
      function askSlowly() {
        const replies = new Map<string, PromiseWithResolvers<{ aiSuggestion: string }>>();
        const generateAiRecommendation = vi.fn((segment: { id: string }) => {
          const reply = Promise.withResolvers<{ aiSuggestion: string }>();
          replies.set(segment.id, reply);
          return reply.promise;
        });
        const { controller, workspace } = createController(undefined, {
          services: { generateAiRecommendation, validateFormat: vi.fn().mockResolvedValue([]) },
        });
        workspace.attachControllers(controller);
        const { intelligenceState } = workspace;
        return {
          controller,
          workspace,
          replies,
          generateAiRecommendation,
          suggestions: intelligenceState.aiSuggestions,
          textOf: (id: string) => intelligenceState.bySegment[id]?.aiSuggestion,
        };
      }

      it("keeps it when someone types on", async () => {
        const { controller, workspace, replies, textOf } = askSlowly();
        const review = controller.runReview("seg-02", { includeAi: true });
        await vi.waitFor(() => expect(replies.has("seg-02")).toBe(true));

        workspace.setTargetText("seg-02", "Mine");
        controller.scheduleChecks(workspace.getSegmentView("seg-02")!, "Mine");
        replies.get("seg-02")!.resolve({ aiSuggestion: "Theirs" });
        await review;

        expect(textOf("seg-02")).toBe("Theirs");
        expect(workspace.getSegmentView("seg-02")?.targetText).toBe("Mine");
      });

      it("keeps each string's own when another string is opened and asks too", async () => {
        const { controller, workspace, replies, suggestions, textOf } = askSlowly();
        const first = controller.runReview("seg-02", { includeAi: true });
        workspace.setSelectedSegmentId("seg-03");
        expect(suggestions.isWaiting("seg-02")).toBe(true);
        expect(suggestions.isWaiting("seg-03")).toBe(false);

        const second = controller.runReview("seg-03", { includeAi: true });
        await vi.waitFor(() => expect(replies.size).toBe(2));
        replies.get("seg-02")!.reject(new Error("Model unavailable"));
        await first;
        expect(suggestions.failureOf("seg-02")?.message).toBe("Model unavailable");
        expect(suggestions.isWaiting("seg-02")).toBe(false);
        expect(suggestions.isWaiting("seg-03")).toBe(true);

        replies.get("seg-03")!.resolve({ aiSuggestion: "Third one" });
        await second;
        expect(textOf("seg-03")).toBe("Third one");
        expect(suggestions.failureOf("seg-03")).toBeUndefined();
      });

      it("asks once, however often people press", async () => {
        const { controller, replies, generateAiRecommendation } = askSlowly();
        const review = controller.runReview("seg-02", { includeAi: true });
        await controller.runReview("seg-02", { includeAi: true });
        await vi.waitFor(() => expect(replies.has("seg-02")).toBe(true));
        replies.get("seg-02")!.resolve({ aiSuggestion: "Once" });
        await review;

        expect(generateAiRecommendation).toHaveBeenCalledTimes(1);
      });

      it("drops it once another file is open", async () => {
        const { controller, workspace, replies, suggestions, textOf } = askSlowly();
        const review = controller.runReview("seg-02", { includeAi: true });
        await vi.waitFor(() => expect(replies.has("seg-02")).toBe(true));

        workspace.prepareFileScopeChange({
          sourcePath: "locales/other.json",
          sourceLocale: "en-US",
          targetLocale: "fr-FR",
        });
        expect(suggestions.isWaiting("seg-02")).toBe(false);
        replies.get("seg-02")!.resolve({ aiSuggestion: "For the old file" });
        await review;

        expect(textOf("seg-02")).toBeUndefined();
      });
    });
  });

  describe("approve", () => {
    it("advances to the next segment after a successful approve", async () => {
      const onApprove = vi.fn().mockResolvedValue("reviewed");
      const { controller, workspace } = createController(undefined, {
        review: { onApprove },
      });

      const formatChecks = workspace.intelligenceState.segmentFormatChecks["seg-02"];
      await controller.approve("seg-02", "Deuxième");

      expect(onApprove).toHaveBeenCalledWith("seg-02", "Deuxième", { formatChecks });
      expect(workspace.queue.selectedSegmentId).toBe("seg-03");
      expect(workspace.getSegmentView("seg-02")?.status).toBe("reviewed");
      expect(workspace.isApproving).toBe(false);
    });

    it("says that the memory learned the translation, after moving on", async () => {
      const openThen: string[] = [];
      const onMemoryLearned = vi.fn(() => {
        openThen.push(workspace.queue.selectedSegmentId);
      });
      const onApprove = vi.fn().mockResolvedValue("reviewed");
      const { controller, workspace } = createController(undefined, {
        review: { onApprove },
        onMemoryLearned,
      });

      await controller.approve("seg-02", "Deuxième");
      expect(onMemoryLearned).toHaveBeenCalledExactlyOnceWith("seg-02", "Second");
      expect(openThen).toEqual(["seg-03"]);

      onApprove.mockRejectedValue(new Error("refused"));
      await controller.approve("seg-03", "Troisième");
      expect(onMemoryLearned).toHaveBeenCalledTimes(1);
    });

    it("keeps the current selection when approving the last visible segment", async () => {
      const onApprove = vi.fn().mockResolvedValue("reviewed");
      const workspace = createTestWorkspace({ selectedSegmentId: "seg-03" });
      const controller = new ContentEditorReviewController(workspace, {
        intl,
        failures,
        review: { onApprove },
      });
      controller.start();

      await controller.approve("seg-03", "Troisième");

      expect(workspace.queue.selectedSegmentId).toBe("seg-03");
    });

    it("applies a custom status returned by onApprove", async () => {
      const onApprove = vi.fn().mockResolvedValue("needs_review");
      const { controller, workspace } = createController(undefined, {
        review: { onApprove },
      });

      await controller.approve("seg-02", "Deuxième");

      expect(workspace.getSegmentView("seg-02")?.status).toBe("needs_review");
    });

    it("removes the approved row when Needs Review filter no longer matches", async () => {
      const onApprove = vi.fn().mockResolvedValue("reviewed");
      const workspace = createTestWorkspace({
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
            status: "needs_review",
          },
          {
            id: "seg-02",
            index: 2,
            key: "second",
            sourceText: "Second",
            targetText: "Deuxième",
            sourceLocale: "en-US",
            targetLocale: "vi",
            status: "needs_review",
          },
          {
            id: "seg-03",
            index: 3,
            key: "third",
            sourceText: "Third",
            targetText: "Troisième",
            sourceLocale: "en-US",
            targetLocale: "vi",
            status: "needs_review",
          },
        ],
      });
      const { controller } = createController(workspace, {
        review: { onApprove },
        queueFilter: "needs_review",
        usesServerQueueFilter: true,
      });

      await controller.approve("seg-02", "Deuxième");

      expect(workspace.queue.segments.map((segment) => segment.id)).toEqual(["seg-01", "seg-03"]);
      expect(workspace.getSegmentView("seg-02")).toBeUndefined();
      expect(workspace.queue.selectedSegmentId).toBe("seg-03");
    });

    it("advances selection before dropping the last Needs Review row", async () => {
      const onApprove = vi.fn().mockResolvedValue("reviewed");
      const workspace = createTestWorkspace({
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
            status: "needs_review",
          },
          {
            id: "seg-02",
            index: 2,
            key: "second",
            sourceText: "Second",
            targetText: "Deuxième",
            sourceLocale: "en-US",
            targetLocale: "vi",
            status: "needs_review",
          },
        ],
      });
      const { controller } = createController(workspace, {
        review: { onApprove },
        queueFilter: "needs_review",
        usesServerQueueFilter: true,
      });

      await controller.approve("seg-02", "Deuxième");

      expect(workspace.queue.segments.map((segment) => segment.id)).toEqual(["seg-01"]);
      expect(workspace.queue.selectedSegmentId).toBe("seg-01");
    });

    it("does not write approve results after a file scope change", async () => {
      let resolveApprove: ((status: ContentEditorSegmentStatus) => void) | undefined;
      const onApprove = vi.fn(
        (_segmentId: string, _targetText: string) =>
          new Promise<ContentEditorSegmentStatus>((resolve) => {
            resolveApprove = resolve;
          }),
      );
      const { controller, workspace } = createController(undefined, {
        review: { onApprove },
      });
      workspace.attachControllers(controller);

      const approvePromise = controller.approve("seg-02", "Stale translation");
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
        }),
      );

      resolveApprove?.("reviewed");
      await approvePromise;

      expect(workspace.getSegmentView("seg-02")?.targetText).toBe("Bonjour");
      expect(workspace.getSegmentView("seg-02")?.status).toBe("pending");
      expect(workspace.queue.selectedSegmentId).toBe("seg-02");
      expect(workspace.isApproving).toBe(false);
    });

    it("does not clear a newer approve flag when a stale approve finishes", async () => {
      let resolveStaleApprove: ((status: ContentEditorSegmentStatus) => void) | undefined;
      const onApprove = vi
        .fn()
        .mockImplementationOnce(
          (_segmentId: string, _targetText: string) =>
            new Promise<ContentEditorSegmentStatus>((resolve) => {
              resolveStaleApprove = resolve;
            }),
        )
        .mockImplementationOnce(
          (_segmentId: string, _targetText: string) =>
            new Promise<ContentEditorSegmentStatus>(() => undefined),
        );
      const { controller, workspace } = createController(undefined, {
        review: { onApprove },
      });
      workspace.attachControllers(controller);

      const staleApprove = controller.approve("seg-02", "Stale translation");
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
        }),
      );

      void controller.approve("seg-02", "Bonjour");
      expect(workspace.isApproving).toBe(true);

      resolveStaleApprove?.("reviewed");
      await staleApprove;

      expect(workspace.isApproving).toBe(true);
      expect(workspace.getSegmentView("seg-02")?.targetText).toBe("Bonjour");
    });

    it("adds save failure checks when approve fails", async () => {
      const { controller, workspace } = createController(undefined, {
        review: {
          onApprove: vi.fn().mockRejectedValue(new Error("Provider rejected the update.")),
        },
      });

      await controller.approve("seg-02", "Deuxième");

      expect(workspace.intelligenceState.segmentFormatChecks["seg-02"]).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: "save-failed-seg-02",
            message: "Provider rejected the update.",
          }),
        ]),
      );
      expect(workspace.queue.selectedSegmentId).toBe("seg-02");
    });

    it("shows the newer text when someone changed the translation first", async () => {
      const workspace = createTestWorkspace();
      const server = new Map([["seg-03", createCatTranslation({ text: "Troisième" })]]);
      workspace.attachServerTargetSource({
        get: (segmentId) => server.get(segmentId),
        subscribe: () => () => undefined,
      });
      const { controller } = createController(workspace, {
        review: {
          onApprove: vi.fn().mockImplementation(async () => {
            // The save hook reloads the row before it refuses.
            server.set("seg-03", createCatTranslation({ text: "Le troisième" }));
            throw new ContentEditorStaleTranslationError("Someone changed this translation.");
          }),
        },
      });
      workspace.setTargetText("seg-03", "Troisième");

      await controller.approve("seg-03", "Troisième");

      expect(workspace.getSegmentView("seg-03")?.targetText).toBe("Le troisième");
      expect(workspace.segments.drafts.has("seg-03")).toBe(false);
      expect(workspace.intelligenceState.segmentFormatChecks["seg-03"] ?? []).not.toEqual(
        expect.arrayContaining([expect.objectContaining({ id: "save-failed-seg-03" })]),
      );
    });

    it("keeps unsaved edits when someone changed the translation first", async () => {
      const workspace = createTestWorkspace();
      workspace.attachServerTargetSource({
        get: () => createCatTranslation({ text: "Le troisième" }),
        subscribe: () => () => undefined,
      });
      const { controller } = createController(workspace, {
        review: {
          onApprove: vi
            .fn()
            .mockRejectedValue(new ContentEditorStaleTranslationError("Someone changed it.")),
        },
      });
      workspace.setTargetText("seg-03", "Mon troisième");

      await controller.approve("seg-03", "Mon troisième");

      expect(workspace.getSegmentView("seg-03")?.targetText).toBe("Mon troisième");
      expect(workspace.intelligenceState.segmentFormatChecks["seg-03"]).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ id: "save-failed-seg-03", message: "Someone changed it." }),
        ]),
      );
    });
  });

  describe("saveDraft", () => {
    it("marks the segment saved with the returned status", async () => {
      const onSaveDraft = vi.fn().mockResolvedValue("needs_review");
      const { controller, workspace } = createController(undefined, {
        review: { onSaveDraft },
      });

      const formatChecks = workspace.intelligenceState.segmentFormatChecks["seg-02"];
      await controller.saveDraft("seg-02", "Deuxième");

      expect(onSaveDraft).toHaveBeenCalledWith("seg-02", "Deuxième", { formatChecks });
      expect(workspace.getSegmentView("seg-02")?.targetText).toBe("Deuxième");
      expect(workspace.getSegmentView("seg-02")?.status).toBe("needs_review");
      expect(workspace.isSavingDraft).toBe(false);
    });

    it("does not write draft results after a file scope change", async () => {
      let resolveDraft: ((status: ContentEditorSegmentStatus) => void) | undefined;
      const onSaveDraft = vi.fn(
        (_segmentId: string, _targetText: string) =>
          new Promise<ContentEditorSegmentStatus>((resolve) => {
            resolveDraft = resolve;
          }),
      );
      const { controller, workspace } = createController(undefined, {
        review: { onSaveDraft },
      });
      workspace.attachControllers(controller);

      const savePromise = controller.saveDraft("seg-02", "Stale draft");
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
        }),
      );

      resolveDraft?.("needs_review");
      await savePromise;

      expect(workspace.getSegmentView("seg-02")?.targetText).toBe("Bonjour");
      expect(workspace.getSegmentView("seg-02")?.status).toBe("pending");
      expect(workspace.isSavingDraft).toBe(false);
    });

    it("no-ops when onSaveDraft is not provided", async () => {
      const { controller, workspace } = createController();

      await controller.saveDraft("seg-02", "Deuxième");

      expect(workspace.getSegmentView("seg-02")?.targetText).toBe("");
      expect(workspace.isSavingDraft).toBe(false);
    });

    it("adds save failure checks when saveDraft fails, and says why", async () => {
      const removePlace = failures.addPlace();
      const { controller, workspace } = createController(undefined, {
        review: {
          onSaveDraft: vi.fn().mockRejectedValue(new Error("Draft save failed.")),
        },
      });

      await controller.saveDraft("seg-02", "Deuxième");

      // The string is not on screen, so its failure shows above the list.
      expect(failures.page).toEqual({
        title: "Couldn't save the translation.",
        reason: "Draft save failed.",
        segmentId: "seg-02",
      });
      failures.reset();
      removePlace();

      expect(workspace.intelligenceState.segmentFormatChecks["seg-02"]).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: "save-failed-seg-02",
            message: "Draft save failed.",
          }),
        ]),
      );
    });
  });

  describe("comments", () => {
    it("posts comments successfully", async () => {
      const onAddComment = vi.fn().mockResolvedValue(undefined);
      const { controller, workspace } = createController(undefined, {
        review: { onAddComment },
      });

      await controller.addComment("seg-02", { text: "Needs context", type: "comment" });

      expect(onAddComment).toHaveBeenCalledWith("seg-02", {
        text: "Needs context",
        type: "comment",
      });
      expect(workspace.segments.commentPostError).toBeUndefined();
      expect(workspace.segments.isPostingComment).toBe(false);
    });

    it("stores comment post errors and rethrows", async () => {
      const { controller, workspace } = createController(undefined, {
        review: {
          onAddComment: vi.fn().mockRejectedValue(new Error("Couldn't post the comment.")),
        },
      });

      await expect(
        controller.addComment("seg-02", { text: "Needs context", type: "comment" }),
      ).rejects.toThrow("Couldn't post the comment.");

      expect(workspace.segments.commentPostError).toBe("Couldn't post the comment.");
      expect(workspace.segments.isPostingComment).toBe(false);
    });

    it("resolves comments successfully", async () => {
      const onResolveComment = vi.fn().mockResolvedValue(undefined);
      const { controller, workspace } = createController(undefined, {
        review: { onResolveComment },
      });

      await controller.resolveComment("seg-02", "comment-1");

      expect(onResolveComment).toHaveBeenCalledWith("seg-02", "comment-1");
      expect(workspace.segments.commentPostError).toBeUndefined();
      expect(workspace.segments.isResolvingComment).toBe(false);
      expect(workspace.segments.resolvingCommentId).toBeNull();
    });

    it("stores resolve errors and rethrows", async () => {
      const { controller, workspace } = createController(undefined, {
        review: {
          onResolveComment: vi.fn().mockRejectedValue(new Error("Failed to resolve comment.")),
        },
      });

      await expect(controller.resolveComment("seg-02", "comment-1")).rejects.toThrow(
        "Failed to resolve comment.",
      );

      expect(workspace.segments.commentPostError).toBe("Failed to resolve comment.");
      expect(workspace.segments.isResolvingComment).toBe(false);
      expect(workspace.segments.resolvingCommentId).toBeNull();
    });
  });

  describe("skip", () => {
    it("marks the segment skipped and invokes onSkip", () => {
      const onSkip = vi.fn();
      const { controller, workspace } = createController(undefined, {
        review: { onSkip },
      });

      controller.skip("seg-02");

      expect(workspace.getSegmentView("seg-02")?.status).toBe("skipped");
      expect(onSkip).toHaveBeenCalledWith("seg-02");
    });

    it("hides skipped rows under Needs Review without losing the local skipped status", () => {
      const workspace = createTestWorkspace({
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
            status: "needs_review",
          },
          {
            id: "seg-02",
            index: 2,
            key: "second",
            sourceText: "Second",
            targetText: "Deuxième",
            sourceLocale: "en-US",
            targetLocale: "vi",
            status: "needs_review",
          },
          {
            id: "seg-03",
            index: 3,
            key: "third",
            sourceText: "Third",
            targetText: "Troisième",
            sourceLocale: "en-US",
            targetLocale: "vi",
            status: "needs_review",
          },
        ],
      });
      const { controller } = createController(workspace, {
        queueFilter: "needs_review",
        usesServerQueueFilter: true,
      });

      controller.skip("seg-02");

      expect(workspace.getSegmentView("seg-02")?.status).toBe("skipped");
      expect(workspace.targets.localStatusOverrides.get("seg-02")).toBe("skipped");
      expect(filteredQueue(workspace, "needs_review", true).map((segment) => segment.id)).toEqual([
        "seg-01",
        "seg-03",
      ]);
      expect(workspace.queue.selectedSegmentId).toBe("seg-03");
      expect(filteredQueue(workspace, "skipped", false).map((segment) => segment.id)).toEqual([
        "seg-02",
      ]);
    });

    it("keeps local skipped status after the server queue snapshot refreshes", () => {
      const workspace = createTestWorkspace({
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
            status: "needs_review",
          },
          {
            id: "seg-02",
            index: 2,
            key: "second",
            sourceText: "Second",
            targetText: "Deuxième",
            sourceLocale: "en-US",
            targetLocale: "vi",
            status: "needs_review",
          },
        ],
      });
      const { controller } = createController(workspace, {
        queueFilter: "needs_review",
        usesServerQueueFilter: true,
      });

      controller.skip("seg-02");
      workspace.hydrateFromServerSnapshot(
        createContentEditorWorkspaceState({
          selectedSegmentId: "seg-01",
          queueSegments: [
            { id: "seg-01", index: 1, key: "first", sourceText: "First" },
            { id: "seg-02", index: 2, key: "second", sourceText: "Second" },
          ],
        }),
      );

      expect(workspace.getSegmentView("seg-02")?.status).toBe("skipped");
      expect(filteredQueue(workspace, "needs_review", true).map((segment) => segment.id)).toEqual([
        "seg-01",
      ]);
    });
  });

  it("preserves edits made during a pending save and leaves that segment selected", async () => {
    let finish!: (status: ContentEditorSegmentStatus) => void;
    const { controller, workspace } = createController(undefined, {
      review: {
        onApprove: () =>
          new Promise<ContentEditorSegmentStatus>((resolve) => {
            finish = resolve;
          }),
      },
    });
    workspace.setTargetText("seg-02", "Submitted");
    const pending = controller.approve("seg-02", "Submitted");
    workspace.setTargetText("seg-02", "Edited while saving");
    finish("reviewed");
    await pending;
    expect(workspace.getSegmentView("seg-02")?.targetText).toBe("Edited while saving");
    expect(workspace.segments.drafts.get("seg-02")?.isDirty).toBe(true);
    expect(workspace.queue.selectedSegmentId).toBe("seg-02");
  });

  it("keeps failed bulk items selected and refreshes once after all writes", async () => {
    const onBulkApproveComplete = vi.fn();
    const onApprove = vi.fn(async (id: string) => {
      if (id === "seg-02") throw new Error("Write failed");
      return "reviewed" as const;
    });
    const { controller, workspace } = createController(undefined, {
      review: { onApprove, onBulkApproveComplete },
    });
    workspace.setTargetText("seg-02", "Deuxième");
    workspace.toggleSegmentChecked("seg-02", true);
    workspace.toggleSegmentChecked("seg-03", true);
    await controller.bulkApprove();
    expect([...workspace.queue.checkedSegmentIds]).toEqual(["seg-02"]);
    expect(workspace.getSegmentView("seg-03")?.status).toBe("reviewed");
    expect(onBulkApproveComplete).toHaveBeenCalledTimes(1);
    expect(onBulkApproveComplete).toHaveBeenCalledWith({
      approved: 1,
      untranslated: 0,
      locked: 0,
      failed: 1,
    });
    expect(workspace.bulk.completedCount).toBe(2);
    expect(onApprove).toHaveBeenCalledWith("seg-03", "Troisième", {
      deferQueueRefresh: true,
      formatChecks: [],
    });
  });

  describe("bulkApprove", () => {
    it("delegates to onBulkApprove when provided", async () => {
      const onBulkApprove = vi.fn().mockResolvedValue(undefined);
      const workspace = createTestWorkspace();
      workspace.toggleSegmentChecked("seg-02", true);
      workspace.toggleSegmentChecked("seg-03", true);
      const { controller } = createController(workspace, {
        review: { onBulkApprove },
      });

      await controller.bulkApprove();

      expect(onBulkApprove).toHaveBeenCalledWith(["seg-02", "seg-03"]);
      expect(workspace.queue.checkedSegmentIds.size).toBe(0);
      expect(workspace.bulk.isPending).toBe(false);
    });

    it("skips and counts untranslated and locked rows, which stay ticked", async () => {
      const onApprove = vi.fn(async () => "reviewed" as const);
      const onBulkApproveComplete = vi.fn();
      const { controller, workspace } = createController(undefined, {
        review: { onApprove, onBulkApproveComplete },
      });
      workspace.setSegmentsLocked(["seg-01"], true);
      for (const id of ["seg-01", "seg-02", "seg-03"]) workspace.toggleSegmentChecked(id, true);

      await controller.bulkApprove();

      expect(onApprove).toHaveBeenCalledTimes(1);
      expect(onApprove).toHaveBeenCalledWith("seg-03", "Troisième", expect.anything());
      expect([...workspace.queue.checkedSegmentIds].sort()).toEqual(["seg-01", "seg-02"]);
      expect(onBulkApproveComplete).toHaveBeenCalledWith({
        approved: 1,
        untranslated: 1,
        locked: 1,
        failed: 0,
      });
    });

    /** seg-02 and seg-03 are ticked, and the list has read neither translation yet. */
    function createWithUnreadTargets(read: (segmentId: string) => Promise<{ text: string }>) {
      const queryClient = new QueryClient();
      const key = (segmentId: string) => ["target", segmentId];
      const workspace = createTestWorkspace({
        queueSegments: [
          { id: "seg-02", index: 1, key: "second", sourceText: "Second" },
          { id: "seg-03", index: 2, key: "third", sourceText: "Third" },
        ],
        segments: undefined,
      });
      workspace.attachServerTargetSource({
        get: (segmentId) => queryClient.getQueryData(key(segmentId)),
        subscribe: () => () => undefined,
      });
      workspace.segmentQueries.configure({
        queryClient,
        enabled: true,
        adjacentSegmentIds: () => [],
        targetQuery: (segmentId) => ({
          queryKey: key(segmentId),
          retry: false,
          queryFn: async () => createCatTranslation(await read(segmentId)),
        }),
        commentsQuery: (segmentId) => ({
          queryKey: ["comments", segmentId],
          queryFn: async () => [],
        }),
      });
      for (const id of ["seg-02", "seg-03"]) workspace.toggleSegmentChecked(id, true);
      return workspace;
    }

    it("reads the translations of ticked rows the list has not drawn yet", async () => {
      const onApprove = vi.fn(async () => "reviewed" as const);
      const onBulkApproveComplete = vi.fn();
      const workspace = createWithUnreadTargets(async (segmentId) => ({
        text: segmentId === "seg-03" ? "Troisième" : "",
      }));
      const { controller } = createController(workspace, {
        review: { onApprove, onBulkApproveComplete },
      });

      await controller.bulkApprove();

      expect(onApprove).toHaveBeenCalledTimes(1);
      expect(onApprove).toHaveBeenCalledWith("seg-03", "Troisième", expect.anything());
      expect(onBulkApproveComplete).toHaveBeenCalledWith({
        approved: 1,
        untranslated: 1,
        locked: 0,
        failed: 0,
      });
    });

    it("counts a row whose translation cannot be read as failed, not untranslated", async () => {
      const onApprove = vi.fn(async () => "reviewed" as const);
      const onBulkApproveComplete = vi.fn();
      const workspace = createWithUnreadTargets(async (segmentId) => {
        if (segmentId === "seg-02") throw new Error("Offline");
        return { text: "Troisième" };
      });
      const { controller } = createController(workspace, {
        review: { onApprove, onBulkApproveComplete },
      });

      await controller.bulkApprove();

      expect(onBulkApproveComplete).toHaveBeenCalledWith({
        approved: 1,
        untranslated: 0,
        locked: 0,
        failed: 1,
      });
      expect([...workspace.queue.checkedSegmentIds]).toEqual(["seg-02"]);
    });

    it("starts no more rows after a stop, and leaves those ticked", async () => {
      const onBulkApproveComplete = vi.fn();
      const { controller, workspace } = createController(undefined, {
        review: {
          onApprove: async () => {
            workspace.bulk.stop();
            return "reviewed" as const;
          },
          onBulkApproveComplete,
        },
      });
      for (const id of ["seg-01", "seg-02", "seg-03", "seg-04"]) {
        workspace.setTargetText(id, "Texte");
        workspace.toggleSegmentChecked(id, true);
      }

      await controller.bulkApprove();

      const result = onBulkApproveComplete.mock.calls[0]?.[0];
      expect(result.stopped).toBeGreaterThan(0);
      expect(result.approved + result.stopped).toBe(4);
      expect(workspace.queue.checkedSegmentIds.size).toBe(result.stopped);
      expect(workspace.bulk.isStopping).toBe(false);
    });

    it("no-ops when no segments are checked", async () => {
      const onBulkApprove = vi.fn();
      const { controller, workspace } = createController(undefined, {
        review: { onBulkApprove },
      });

      await controller.bulkApprove();

      expect(onBulkApprove).not.toHaveBeenCalled();
      expect(workspace.bulk.isPending).toBe(false);
    });
  });

  describe("bulkSkip", () => {
    it("delegates to onBulkSkip when provided", async () => {
      const onBulkSkip = vi.fn().mockResolvedValue(undefined);
      const workspace = createTestWorkspace();
      workspace.toggleSegmentChecked("seg-02", true);
      workspace.toggleSegmentChecked("seg-03", true);
      const { controller } = createController(workspace, {
        review: { onBulkSkip },
      });

      await controller.bulkSkip();

      expect(onBulkSkip).toHaveBeenCalledWith(["seg-02", "seg-03"]);
      expect(workspace.queue.checkedSegmentIds.size).toBe(0);
      expect(workspace.bulk.isPending).toBe(false);
    });

    it("falls back to skip for each checked segment", async () => {
      const onSkip = vi.fn();
      const workspace = createTestWorkspace();
      workspace.toggleSegmentChecked("seg-02", true);
      workspace.toggleSegmentChecked("seg-03", true);
      const { controller } = createController(workspace, {
        review: { onSkip },
      });

      await controller.bulkSkip();

      expect(onSkip).toHaveBeenCalledTimes(2);
      expect(workspace.getSegmentView("seg-02")?.status).toBe("skipped");
      expect(workspace.getSegmentView("seg-03")?.status).toBe("skipped");
      expect(workspace.queue.checkedSegmentIds.size).toBe(0);
    });

    it("no-ops when no segments are checked", async () => {
      const onBulkSkip = vi.fn();
      const { controller, workspace } = createController(undefined, {
        review: { onBulkSkip },
      });

      await controller.bulkSkip();

      expect(onBulkSkip).not.toHaveBeenCalled();
      expect(workspace.bulk.isPending).toBe(false);
    });
  });

  describe("bulkHide", () => {
    it("delegates to onBulkHide and marks selected segments hidden", async () => {
      const onBulkHide = vi.fn().mockResolvedValue(undefined);
      const workspace = createTestWorkspace();
      workspace.toggleSegmentChecked("seg-02", true);
      workspace.toggleSegmentChecked("seg-03", true);
      const { controller } = createController(workspace, {
        review: { onBulkHide },
      });

      await controller.bulkHide();

      expect(onBulkHide).toHaveBeenCalledWith(["seg-02", "seg-03"], expect.anything());
      expect(workspace.getSegmentView("seg-02")?.isHidden).toBe(true);
      expect(workspace.getSegmentView("seg-03")?.isHidden).toBe(true);
      expect(workspace.queue.checkedSegmentIds.size).toBe(0);
      expect(workspace.bulk.isPending).toBe(false);
    });

    it("no-ops when onBulkHide is missing", async () => {
      const { controller, workspace } = createController();
      workspace.toggleSegmentChecked("seg-02", true);

      await controller.bulkHide();

      expect(workspace.getSegmentView("seg-02")?.isHidden).toBeUndefined();
      expect(workspace.bulk.isPending).toBe(false);
    });

    it("no-ops when no segments are checked", async () => {
      const onBulkHide = vi.fn();
      const { controller, workspace } = createController(undefined, {
        review: { onBulkHide },
      });

      await controller.bulkHide();

      expect(onBulkHide).not.toHaveBeenCalled();
      expect(workspace.bulk.isPending).toBe(false);
    });
  });

  it("counts rows across requests and keeps them ticked when hiding fails", async () => {
    const seen: number[] = [];
    const { controller, workspace } = createController(undefined, {
      review: {
        onBulkHide: async (_ids, options) => {
          options?.onProgress?.(200, 450);
          seen.push(workspace.bulk.completedCount, workspace.bulk.totalCount);
          throw new Error("Offline");
        },
      },
    });
    workspace.toggleSegmentChecked("seg-02", true);

    await controller.bulkHide();

    expect(seen).toEqual([200, 450]);
    expect([...workspace.queue.checkedSegmentIds]).toEqual(["seg-02"]);
    expect(workspace.bulk.isPending).toBe(false);
  });

  describe("bulkUnhide", () => {
    it("delegates to onBulkUnhide and clears the hidden flag", async () => {
      const onBulkUnhide = vi.fn().mockResolvedValue(undefined);
      const workspace = createTestWorkspace({
        segments: [
          {
            id: "seg-02",
            index: 2,
            key: "second",
            sourceText: "Second",
            targetText: "",
            sourceLocale: "en-US",
            targetLocale: "vi",
            status: "pending",
            isHidden: true,
          },
        ],
      });
      workspace.toggleSegmentChecked("seg-02", true);
      const { controller } = createController(workspace, {
        review: { onBulkUnhide },
      });

      await controller.bulkUnhide();

      expect(onBulkUnhide).toHaveBeenCalledWith(["seg-02"], expect.anything());
      expect(workspace.getSegmentView("seg-02")?.isHidden).toBeUndefined();
      expect(workspace.queue.checkedSegmentIds.size).toBe(0);
    });
  });

  describe("bulkLock", () => {
    it("delegates to onBulkLock and marks selected segments locked", async () => {
      const onBulkLock = vi.fn().mockResolvedValue(undefined);
      const workspace = createTestWorkspace();
      workspace.toggleSegmentChecked("seg-02", true);
      workspace.toggleSegmentChecked("seg-03", true);
      const { controller } = createController(workspace, {
        review: { onBulkLock },
      });

      await controller.bulkLock();

      expect(onBulkLock).toHaveBeenCalledWith(["seg-02", "seg-03"], expect.anything());
      expect(workspace.getSegmentView("seg-02")?.isLocked).toBe(true);
      expect(workspace.getSegmentView("seg-03")?.isLocked).toBe(true);
      expect(workspace.queue.checkedSegmentIds.size).toBe(0);
      expect(workspace.bulk.isPending).toBe(false);
    });

    it("no-ops when onBulkLock is missing", async () => {
      const { controller, workspace } = createController();
      workspace.toggleSegmentChecked("seg-02", true);

      await controller.bulkLock();

      expect(workspace.getSegmentView("seg-02")?.isLocked).toBeUndefined();
      expect(workspace.bulk.isPending).toBe(false);
    });
  });

  it("adds guideline warnings for the selected segment after the text settles", async () => {
    vi.useFakeTimers();
    const validateFormat = vi
      .fn()
      .mockResolvedValue([
        { id: "length", label: "Length", status: "pass" as const, message: "ok" },
      ]);
    const runGuidelineCheck = vi.fn().mockResolvedValue([
      {
        id: "guideline-0",
        label: "Guideline",
        status: "warn" as const,
        category: "qa" as const,
        message: "Use vous.",
        relatedTokens: ["tu", "vous"],
      },
    ]);
    const workspace = createTestWorkspace({ selectedSegmentId: "seg-01" });
    const controller = new ContentEditorReviewController(workspace, {
      intl,
      failures,
      services: { validateFormat, runGuidelineCheck },
    });
    controller.start();

    await vi.advanceTimersByTimeAsync(0);
    expect(runGuidelineCheck).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1_500);
    expect(runGuidelineCheck).toHaveBeenCalledTimes(1);
    expect(runGuidelineCheck).toHaveBeenCalledWith(
      expect.objectContaining({ id: "seg-01", targetText: "Premier" }),
      "Premier",
      { signal: expect.any(AbortSignal) },
    );

    await vi.advanceTimersByTimeAsync(0);
    expect(
      workspace.intelligenceState.segmentFormatChecks["seg-01"]?.map((check) => check.id),
    ).toEqual(["length", "guideline-0"]);
    controller.dispose();
  });

  describe("live grammar", () => {
    const row = (id: string, message: string) => ({
      id,
      label: "Grammar",
      status: "warn" as const,
      category: "qa" as const,
      message,
    });
    const scanRow = row("qa-grammar:Old.", "Old.");
    const liveRow = row("qa-grammar:Wrong case.", "Wrong case.");

    type RunGrammarCheck = NonNullable<ContentEditorWorkspaceServices["runGrammarCheck"]>;
    const grammarCheck = () => vi.fn<RunGrammarCheck>();

    function start(runGrammarCheck: RunGrammarCheck) {
      vi.useFakeTimers();
      const workspace = createTestWorkspace({ selectedSegmentId: "seg-01" });
      const ports = {
        intl,
        failures,
        services: {
          validateFormat: vi.fn().mockResolvedValue([]),
          runQaChecks: vi.fn().mockResolvedValue([scanRow]),
          runGrammarCheck,
        },
      };
      const controller = new ContentEditorReviewController(workspace, ports);
      controller.start();
      const ids = () =>
        workspace.intelligenceState.segmentFormatChecks["seg-01"]?.map((check) => check.id);
      return { workspace, controller, ports, ids };
    }

    it("replaces what the scan found, also when the other checks run again", async () => {
      const runGrammarCheck = grammarCheck().mockResolvedValue([liveRow]);
      const { workspace, controller, ids } = start(runGrammarCheck);
      await vi.advanceTimersByTimeAsync(1_499);
      expect(runGrammarCheck).not.toHaveBeenCalled();
      expect(ids()).toEqual([scanRow.id]);

      await vi.advanceTimersByTimeAsync(1);
      expect(runGrammarCheck).toHaveBeenCalledTimes(1);
      expect(ids()).toEqual([liveRow.id]);

      await controller.runChecks(workspace.getSegmentView("seg-01")!, "Premier");
      expect(ids()).toEqual([liveRow.id]);
      controller.dispose();
    });

    it("clears the scan's mistakes when the text has none now", async () => {
      const { controller, ids } = start(grammarCheck().mockResolvedValue([]));
      await vi.advanceTimersByTimeAsync(1_500);
      expect(ids()).toEqual([]);
      controller.dispose();
    });

    it.each([
      ["there is no answer", () => grammarCheck().mockResolvedValue(null)],
      ["the request fails", () => grammarCheck().mockRejectedValue(new Error("offline"))],
    ])("keeps the scan's mistakes when %s", async (_name, runGrammarCheck) => {
      const { controller, ids } = start(runGrammarCheck());
      await vi.advanceTimersByTimeAsync(1_500);
      expect(ids()).toEqual([scanRow.id]);
      controller.dispose();
    });

    it("asks once typing rests, and drops the answer for an older text", async () => {
      let answer: (checks: (typeof liveRow)[]) => void = () => {};
      const runGrammarCheck = grammarCheck()
        .mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)))
        .mockResolvedValue([]);
      const { workspace, controller, ids } = start(runGrammarCheck);
      await vi.advanceTimersByTimeAsync(1_500);
      const segment = workspace.getSegmentView("seg-01")!;
      controller.scheduleChecks(segment, "Premie");
      await vi.advanceTimersByTimeAsync(1_000);
      controller.scheduleChecks(segment, "Premier");
      expect(runGrammarCheck.mock.calls[0]![2]?.signal?.aborted).toBe(true);
      answer([liveRow]);
      await vi.advanceTimersByTimeAsync(1_499);
      expect(ids()).toEqual([scanRow.id]);
      expect(runGrammarCheck).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(runGrammarCheck).toHaveBeenCalledTimes(2);
      expect(ids()).toEqual([]);
      controller.dispose();
    });

    it("shows the same text again at once when a dictionary changed", async () => {
      const { controller, ports, ids } = start(grammarCheck().mockResolvedValue([liveRow]));
      await vi.advanceTimersByTimeAsync(1_500);
      const runGrammarCheck = grammarCheck().mockResolvedValue([]);
      controller.configure({ ...ports, services: { ...ports.services, runGrammarCheck } });
      await vi.advanceTimersByTimeAsync(0);
      expect(runGrammarCheck).toHaveBeenCalledTimes(1);
      expect(ids()).toEqual([]);
      controller.dispose();
    });

    it("removes the live mistakes when the check is turned off", async () => {
      const { controller, ports, ids } = start(grammarCheck().mockResolvedValue([liveRow]));
      await vi.advanceTimersByTimeAsync(1_500);
      controller.configure({
        ...ports,
        services: { ...ports.services, runGrammarCheck: undefined },
      });
      await vi.advanceTimersByTimeAsync(0);
      expect(ids()).not.toContain(liveRow.id);
      controller.dispose();
    });
  });

  describe("live unedited match", () => {
    const row = (id: string, message: string) => ({
      id,
      label: "Check",
      status: "warn" as const,
      category: "qa" as const,
      message,
    });
    const liveRow = row("qa-unedited-match", "Live.");
    const scanRow = row("qa-unedited-match", "Scan.");
    const match = { id: "m", sourceText: "One", targetText: "Un", matchPercent: 80 };
    type CheckUneditedMatch = NonNullable<ContentEditorWorkspaceServices["checkUneditedMatch"]>;

    async function start(scanChecks: (typeof scanRow)[] = []) {
      const workspace = createTestWorkspace({ selectedSegmentId: "seg-01" });
      const checkUneditedMatch = vi.fn<CheckUneditedMatch>((_segment, value) =>
        value === "Changed" ? null : liveRow,
      );
      const ports = {
        intl,
        failures,
        services: {
          validateFormat: vi.fn().mockResolvedValue([]),
          runQaChecks: vi.fn().mockResolvedValue(scanChecks),
          checkUneditedMatch,
        },
      };
      const controller = new ContentEditorReviewController(workspace, ports);
      controller.start();
      const messages = () =>
        workspace.intelligenceState.segmentFormatChecks["seg-01"]?.map((check) => check.message);
      await vi.waitFor(() => expect(messages()).toEqual(scanChecks.map((check) => check.message)));
      const setMatches = (translationMemoryMatches: (typeof match)[] | undefined) =>
        workspace.mergeSegmentIntelligence("seg-01", { translationMemoryMatches });
      return { workspace, controller, ports, checkUneditedMatch, messages, setMatches };
    }

    it("shows once the matches load, and goes when they are forgotten", async () => {
      const { controller, checkUneditedMatch, messages, setMatches } = await start();
      expect(checkUneditedMatch).not.toHaveBeenCalled();
      setMatches([match]);
      expect(messages()).toEqual(["Live."]);
      setMatches(undefined);
      expect(messages()).toEqual([]);
      controller.dispose();
    });

    it("goes when the text is changed, and stays when the other checks run again", async () => {
      const { workspace, controller, messages, setMatches } = await start();
      setMatches([match]);
      await controller.runChecks(workspace.getSegmentView("seg-01")!, "x");
      expect(messages()).toEqual(["Live."]);
      workspace.setTargetText("seg-01", "Changed");
      await controller.runChecks(workspace.getSegmentView("seg-01")!, "Changed");
      expect(messages()).toEqual([]);
      controller.dispose();
    });

    it("keeps the scan's row, with or without matches", async () => {
      const { controller, messages, setMatches } = await start([scanRow]);
      setMatches([match]);
      expect(messages()).toEqual(["Scan."]);
      setMatches(undefined);
      expect(messages()).toEqual(["Scan."]);
      controller.dispose();
    });

    it("goes when the check is turned off", async () => {
      const { controller, ports, messages, setMatches } = await start();
      setMatches([match]);
      controller.configure({
        ...ports,
        services: { ...ports.services, checkUneditedMatch: undefined },
      });
      expect(messages()).toEqual([]);
      controller.dispose();
    });
  });

  it("does not run a guideline check for an empty translation", async () => {
    vi.useFakeTimers();
    const validateFormat = vi.fn().mockResolvedValue([]);
    const runGuidelineCheck = vi.fn().mockResolvedValue([]);
    const workspace = createTestWorkspace({ selectedSegmentId: "seg-02" });
    const controller = new ContentEditorReviewController(workspace, {
      intl,
      failures,
      services: { validateFormat, runGuidelineCheck },
    });
    controller.start();

    await vi.advanceTimersByTimeAsync(1_500);
    expect(runGuidelineCheck).not.toHaveBeenCalled();
    controller.dispose();
  });

  it("reschedules the guideline check when the service changes", async () => {
    vi.useFakeTimers();
    const validateFormat = vi.fn().mockResolvedValue([]);
    const firstGuideline = vi.fn().mockResolvedValue([]);
    const secondGuideline = vi.fn().mockResolvedValue([
      {
        id: "guideline-0",
        label: "Guideline",
        status: "warn" as const,
        message: "Use vous.",
      },
    ]);
    const workspace = createTestWorkspace({ selectedSegmentId: "seg-01" });
    const controller = new ContentEditorReviewController(workspace, {
      intl,
      failures,
      services: { validateFormat, runGuidelineCheck: firstGuideline },
    });
    controller.start();
    await vi.advanceTimersByTimeAsync(1_500);
    expect(firstGuideline).toHaveBeenCalledTimes(1);

    controller.configure({
      intl,
      failures,
      services: { validateFormat, runGuidelineCheck: secondGuideline },
    });
    expect(secondGuideline).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_500);
    expect(secondGuideline).toHaveBeenCalledTimes(1);
    expect(firstGuideline).toHaveBeenCalledTimes(1);
    controller.dispose();
  });

  it("clears guideline rows when the check is turned off", async () => {
    vi.useFakeTimers();
    const validateFormat = vi.fn().mockResolvedValue([]);
    const runGuidelineCheck = vi.fn().mockResolvedValue([
      {
        id: "guideline-0",
        label: "Guideline",
        status: "fail" as const,
        message: "Use vous.",
      },
    ]);
    const workspace = createTestWorkspace({ selectedSegmentId: "seg-01" });
    const controller = new ContentEditorReviewController(workspace, {
      intl,
      failures,
      services: { validateFormat, runGuidelineCheck },
    });
    controller.start();
    await vi.advanceTimersByTimeAsync(1_500);
    await vi.advanceTimersByTimeAsync(0);
    expect(
      workspace.intelligenceState.segmentFormatChecks["seg-01"]?.map((check) => check.id),
    ).toContain("guideline-0");

    controller.configure({
      intl,
      failures,
      services: { validateFormat },
    });

    expect(
      workspace.intelligenceState.segmentFormatChecks["seg-01"]?.some((check) =>
        check.id.startsWith("guideline-"),
      ),
    ).toBe(false);
    controller.dispose();
  });

  it("replaces a classifier guideline row after Explain returns Luna copy", async () => {
    const classifier: ContentEditorFormatCheck = {
      id: "guideline-0",
      label: "Guideline",
      status: "warn",
      category: "qa",
      message: "This text may not match a project guideline.",
      reasoningAvailable: true,
      passageId: "p1",
    };
    const explained: ContentEditorFormatCheck = {
      id: "guideline-0",
      label: "Guideline",
      status: "warn",
      category: "qa",
      message: "Use the formal vous. Suggestion: vous",
      relatedTokens: ["tu", "vous"],
      passageId: "p1",
    };
    const runGuidelineExplain = vi.fn().mockResolvedValue([explained]);
    const workspace = createTestWorkspace({
      selectedSegmentId: "seg-01",
      segmentFormatChecks: { "seg-01": [classifier] },
    });
    const controller = new ContentEditorReviewController(workspace, {
      intl,
      failures,
      services: { runGuidelineExplain },
    });

    await controller.explainGuideline("seg-01", classifier);

    expect(runGuidelineExplain).toHaveBeenCalledWith(
      expect.objectContaining({ id: "seg-01", targetText: "Premier" }),
      "Premier",
      classifier,
      { signal: expect.any(AbortSignal) },
    );
    expect(workspace.intelligenceState.segmentFormatChecks["seg-01"]).toEqual([explained]);
    expect(workspace.ui.explainingGuidelineCheckId).toBeNull();
    controller.dispose();
  });

  it("keeps the classifier row when Explain returns nothing", async () => {
    const classifier: ContentEditorFormatCheck = {
      id: "guideline-0",
      label: "Guideline",
      status: "warn",
      message: "This text may not match a project guideline.",
      reasoningAvailable: true,
      passageId: "p1",
    };
    const runGuidelineExplain = vi.fn().mockResolvedValue([]);
    const workspace = createTestWorkspace({
      selectedSegmentId: "seg-01",
      segmentFormatChecks: { "seg-01": [classifier] },
    });
    const controller = new ContentEditorReviewController(workspace, {
      intl,
      failures,
      services: { runGuidelineExplain },
    });

    await controller.explainGuideline("seg-01", classifier);

    expect(workspace.intelligenceState.segmentFormatChecks["seg-01"]).toEqual([classifier]);
    controller.dispose();
  });

  describe("setLocked", () => {
    it("delegates to onSetLocked and updates the current segment", async () => {
      const onSetLocked = vi.fn().mockResolvedValue(undefined);
      const { controller, workspace } = createController(undefined, {
        review: { onSetLocked },
      });

      await controller.setLocked(["seg-02"], true);

      expect(onSetLocked).toHaveBeenCalledWith(["seg-02"], true);
      expect(workspace.getSegmentView("seg-02")?.isLocked).toBe(true);

      await controller.setLocked(["seg-02"], false);

      expect(workspace.getSegmentView("seg-02")?.isLocked).toBeUndefined();
    });
  });
});
