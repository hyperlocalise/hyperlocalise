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

import { toast } from "sonner";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import {
  contentEditorSegmentsFixture,
  createContentEditorWorkspaceState,
  mockValidateFormat,
} from "@/components/content-editor/shared/content-editor.fixture";
import { ContentEditorTestProviders } from "@/components/content-editor/shared/content-editor-test-utils";
import type { ContentEditorSegmentConcordanceResult } from "@/components/content-editor/shared/dependencies";
import type { ContentEditorFormatCheck } from "@/packages/strings/describing-strings/string-types";

import { createCatWorkspace } from "./content-editor-workspace-orchestrator";
import { findAdjacentSegmentIdMatching } from "./controllers/content-editor-navigation-controller";
import { useContentEditorWorkspaceRuntime } from "./use-content-editor-workspace-runtime";

function createDeferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });

  return { promise, reject, resolve };
}

/** Puts the Details stack on screen, the way the narrow workspace's AI tab does. */
function showDetailsStack(store: ReturnType<typeof createCatWorkspace>) {
  store.viewInputs.showCompactPanel("ai");
}

function renderController(
  initialState = createContentEditorWorkspaceState({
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
  }),
  overrides: Record<string, unknown> = {},
) {
  const store = createCatWorkspace(initialState);
  // Only the strings list is on screen until a test shows the Details stack.
  store.viewInputs.setCompact(true);
  store.viewInputs.showCompactPanel("queue");
  const { services: servicesOverride, review, editing, navigation, ...rest } = overrides;

  return {
    store,
    ...renderHook(
      () =>
        useContentEditorWorkspaceRuntime({
          store,
          services: {
            validateFormat: mockValidateFormat,
            ...(servicesOverride as object),
          },
          review: review as never,
          editing: editing as never,
          navigation: navigation as never,
          ...rest,
        }),
      { wrapper: ContentEditorTestProviders },
    ),
  };
}

afterEach(() => {
  vi.clearAllMocks();
});

describe("findAdjacentSegmentIdMatching", () => {
  const segments = ["a", "b", "c", "d"].map((id) => ({ id, key: id }));
  const untranslated = new Set(["a", "d"]);

  it("skips segments that do not match in either direction", () => {
    const matches = (id: string) => untranslated.has(id);

    expect(findAdjacentSegmentIdMatching(segments, "b", 1, matches)).toBe("d");
    expect(findAdjacentSegmentIdMatching(segments, "c", -1, matches)).toBe("a");
  });

  it("returns undefined when no later segment matches", () => {
    expect(
      findAdjacentSegmentIdMatching(segments, "d", 1, (id) => untranslated.has(id)),
    ).toBeUndefined();
  });
});

describe("useContentEditorWorkspaceRuntime", () => {
  it("debounces format checks and validates the latest target text", async () => {
    const validateFormat = vi.fn(mockValidateFormat);
    const { result, store } = renderController(undefined, {
      services: { validateFormat },
    });

    await waitFor(() => expect(validateFormat).toHaveBeenCalled());
    validateFormat.mockClear();

    act(() => {
      result.current.dependencies.editing.onTargetChange("seg-02", "Deux");
      result.current.dependencies.editing.onTargetChange("seg-02", "Deuxième");
    });

    expect(validateFormat).not.toHaveBeenCalled();
    await waitFor(() => expect(validateFormat).toHaveBeenCalledTimes(1));
    expect(validateFormat).toHaveBeenCalledWith(
      expect.objectContaining({ id: "seg-02" }),
      "Deuxième",
      expect.any(Array),
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(store.getSegmentView("seg-02")?.targetText).toBe("Deuxième");
  });

  it("cancels the previous segment debounce when selection triggers direct validation", async () => {
    const validateFormat = vi.fn(mockValidateFormat);
    const { result, rerender, store } = renderController(undefined, {
      services: { validateFormat },
    });

    await waitFor(() => expect(validateFormat).toHaveBeenCalled());
    validateFormat.mockClear();

    act(() => {
      result.current.dependencies.editing.onTargetChange("seg-02", "Deuxième");
      store.setSelectedSegmentId("seg-03");
    });
    rerender();

    await waitFor(() =>
      expect(validateFormat).toHaveBeenCalledWith(
        expect.objectContaining({ id: "seg-03" }),
        "Troisième",
        expect.any(Array),
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      ),
    );
    await new Promise((resolve) => setTimeout(resolve, 350));

    expect(validateFormat).not.toHaveBeenCalledWith(
      expect.objectContaining({ id: "seg-02" }),
      "Deuxième",
      expect.any(Array),
      expect.any(Object),
    );
  });

  it("applies AI suggestions through the editing pipeline", () => {
    const initialState = createContentEditorWorkspaceState({
      selectedSegmentId: "seg-02",
      segmentIntelligence: {
        "seg-02": {
          ...createContentEditorWorkspaceState().intelligence,
          aiSuggestion: "Suggestion IA",
        },
      },
    });
    const { result, store } = renderController(initialState);

    act(() => {
      result.current.dependencies.editing.onUseAiSuggestion("seg-02");
    });

    expect(store.getSegmentView("seg-02")?.targetText).toBe("Suggestion IA");
  });

  it("keeps plural forms the translator wrote that a TM match lacks", () => {
    const initialState = createContentEditorWorkspaceState({
      fileContext: { targetLocale: "pl-PL" },
      segments: contentEditorSegmentsFixture.map((segment) =>
        segment.id === "seg-02"
          ? {
              ...segment,
              sourceText: "{count, plural, one {# item} other {# items}}",
              messageFormat: "icu",
              targetLocale: "pl-PL",
              targetText: "{count, plural, few {# elementy} other {stare}}",
            }
          : segment,
      ),
    });
    const { result, store } = renderController(initialState);

    act(() => {
      result.current.dependencies.editing.onUseTmMatch("seg-02", {
        id: "tm-1",
        sourceText: "{count, plural, one {# item} other {# items}}",
        targetText: "{count, plural, one {# element} other {# elementu}}",
        matchPercent: 100,
      });
    });

    expect(store.getSegmentView("seg-02")?.targetText).toBe(
      "{count, plural, one {# element} few {# elementy} other {# elementu}}",
    );
  });

  it("does not write a TM match to the hidden single-target draft while variant editors are expected", () => {
    const { result, store } = renderController();
    store.groupVariants.expect("seg-02", "vi");

    act(() => {
      result.current.dependencies.editing.onUseTmMatch("seg-02", {
        id: "tm-1",
        sourceText: "Second",
        targetText: "Deuxième",
        matchPercent: 100,
      });
    });

    expect(store.getSegmentView("seg-02")?.targetText).toBe("");
    expect(store.segments.dirtySegmentIds.has("seg-02")).toBe(false);
    expect(store.groupVariants.takeHeldText("seg-02", "vi")).toBe("Deuxième");
  });

  it("forwards onSetMaxLength from editing overrides", () => {
    const onSetMaxLength = vi.fn();
    const { result } = renderController(undefined, {
      editing: { onSetMaxLength },
    });

    expect(result.current.dependencies.editing.onSetMaxLength).toBe(onSetMaxLength);
    void result.current.dependencies.editing.onSetMaxLength?.("seg-02", 32);
    expect(onSetMaxLength).toHaveBeenCalledWith("seg-02", 32);
  });

  it("waits for the intelligence panel before running concordance lookup", async () => {
    const lookupSegmentConcordance = vi.fn().mockResolvedValue({
      glossaryTerms: [],
      translationMemoryMatches: [],
    } satisfies ContentEditorSegmentConcordanceResult);

    const { store } = renderController(undefined, {
      services: {
        lookupSegmentConcordance,
      },
    });

    await waitFor(() =>
      expect(store.intelligenceState.segmentFormatChecks["seg-02"]?.length).toBeGreaterThan(0),
    );
    expect(lookupSegmentConcordance).not.toHaveBeenCalled();
  });

  it("loads TM matches into intelligence without prefilling the target", async () => {
    const concordance: ContentEditorSegmentConcordanceResult = {
      glossaryTerms: [],
      translationMemoryMatches: [
        {
          id: "tm-1",
          sourceText: "Second",
          targetText: "Deuxième",
          matchPercent: 100,
          contextLabel: "Settings",
        },
      ],
    };

    const { store } = renderController(undefined, {
      services: {
        lookupSegmentConcordance: vi.fn().mockResolvedValue(concordance),
      },
    });

    act(() => {
      showDetailsStack(store);
    });

    await waitFor(() =>
      expect(store.intelligenceState.bySegment["seg-02"]?.translationMemoryMatches).toEqual([
        expect.objectContaining({ id: "tm-1", targetText: "Deuxième" }),
      ]),
    );
    expect(store.getSegmentView("seg-02")?.targetText).toBe("");
    expect(store.segments.dirtySegmentIds.has("seg-02")).toBe(false);
    expect(store.isLoadingConcordance).toBe(false);
  });

  it("clears concordance loading when AI review runs during an in-flight lookup", async () => {
    let resolveConcordance: ((value: ContentEditorSegmentConcordanceResult) => void) | undefined;
    const concordancePromise = new Promise<ContentEditorSegmentConcordanceResult>((resolve) => {
      resolveConcordance = resolve;
    });

    const lookupSegmentConcordance = vi.fn().mockReturnValue(concordancePromise);
    const { result, store } = renderController(undefined, {
      services: {
        lookupSegmentConcordance,
      },
    });

    act(() => {
      showDetailsStack(store);
    });

    expect(store.isLoadingConcordance).toBe(true);

    await act(async () => {
      const reviewPromise = result.current.dependencies.review.onReviewWithAi("seg-02");
      resolveConcordance?.({
        glossaryTerms: [
          {
            id: "term-1",
            source: "Second",
            target: "Deuxième",
            approved: true,
            forbidden: false,
          },
        ],
        translationMemoryMatches: [],
      });
      await concordancePromise;
      await reviewPromise;
    });

    await waitFor(() => expect(store.isLoadingConcordance).toBe(false));
    expect(store.intelligenceState.bySegment["seg-02"]?.glossaryTerms).toEqual([
      expect.objectContaining({ id: "term-1", target: "Deuxième" }),
    ]);
  });

  it("keeps concordance results while format checks run in parallel", async () => {
    let resolveConcordance: ((value: ContentEditorSegmentConcordanceResult) => void) | undefined;
    const concordancePromise = new Promise<ContentEditorSegmentConcordanceResult>((resolve) => {
      resolveConcordance = resolve;
    });

    const lookupSegmentConcordance = vi.fn().mockReturnValue(concordancePromise);
    const validateFormat = vi
      .fn()
      .mockImplementation(
        () =>
          new Promise<ContentEditorFormatCheck[]>((resolve) => setTimeout(() => resolve([]), 50)),
      );
    const { store } = renderController(undefined, {
      services: {
        lookupSegmentConcordance,
        validateFormat,
      },
    });

    act(() => {
      showDetailsStack(store);
    });

    expect(store.isLoadingConcordance).toBe(true);
    await waitFor(() => expect(lookupSegmentConcordance).toHaveBeenCalledTimes(1));

    await act(async () => {
      resolveConcordance?.({
        glossaryTerms: [],
        translationMemoryMatches: [
          {
            id: "tm-1",
            sourceText: "Second",
            targetText: "Deuxième",
            matchPercent: 100,
            contextLabel: "Settings",
          },
        ],
      });
      await concordancePromise;
    });

    await waitFor(() =>
      expect(store.intelligenceState.bySegment["seg-02"]?.translationMemoryMatches).toEqual([
        expect.objectContaining({ id: "tm-1", targetText: "Deuxième" }),
      ]),
    );
  });

  it("does not prefill the target when intelligence panel joins an in-flight AI review concordance lookup", async () => {
    let resolveConcordance: ((value: ContentEditorSegmentConcordanceResult) => void) | undefined;
    const concordancePromise = new Promise<ContentEditorSegmentConcordanceResult>((resolve) => {
      resolveConcordance = resolve;
    });

    const lookupSegmentConcordance = vi.fn().mockReturnValue(concordancePromise);
    const generateAiRecommendation = vi.fn().mockResolvedValue({
      aiSuggestion: "Suggestion IA",
      aiReasoning: "Because TM",
      formatChecks: [],
    });

    const { result, store } = renderController(undefined, {
      services: {
        lookupSegmentConcordance,
        generateAiRecommendation,
      },
    });

    await act(async () => {
      const reviewPromise = result.current.dependencies.review.onReviewWithAi("seg-02");
      showDetailsStack(store);
      resolveConcordance?.({
        glossaryTerms: [],
        translationMemoryMatches: [
          {
            id: "tm-1",
            sourceText: "Second",
            targetText: "Deuxième",
            matchPercent: 100,
            contextLabel: "Settings",
          },
        ],
      });
      await concordancePromise;
      await reviewPromise;
    });

    expect(lookupSegmentConcordance).toHaveBeenCalledTimes(1);
    expect(store.getSegmentView("seg-02")?.targetText).toBe("");
    expect(store.segments.dirtySegmentIds.has("seg-02")).toBe(false);
    expect(store.intelligenceState.bySegment["seg-02"]?.translationMemoryMatches).toEqual([
      expect.objectContaining({ id: "tm-1", targetText: "Deuxième" }),
    ]);
  });

  it("does not start a duplicate concordance lookup when AI review runs during an in-flight lookup", async () => {
    let resolveConcordance: ((value: ContentEditorSegmentConcordanceResult) => void) | undefined;
    const concordancePromise = new Promise<ContentEditorSegmentConcordanceResult>((resolve) => {
      resolveConcordance = resolve;
    });

    const lookupSegmentConcordance = vi.fn().mockReturnValue(concordancePromise);
    const generateAiRecommendation = vi.fn().mockResolvedValue({
      aiSuggestion: "Suggestion IA",
      aiReasoning: "Because TM",
      formatChecks: [],
    });

    const { result, store } = renderController(undefined, {
      services: {
        lookupSegmentConcordance,
        generateAiRecommendation,
      },
    });

    act(() => {
      showDetailsStack(store);
    });

    expect(store.isLoadingConcordance).toBe(true);

    await act(async () => {
      const reviewPromise = result.current.dependencies.review.onReviewWithAi("seg-02");
      resolveConcordance?.({
        glossaryTerms: [],
        translationMemoryMatches: [],
      });
      await concordancePromise;
      await reviewPromise;
    });

    expect(lookupSegmentConcordance).toHaveBeenCalledTimes(1);
  });

  it("invokes the onReviewWithAi review override before AI review", async () => {
    const onReviewWithAi = vi.fn();
    const generateAiRecommendation = vi.fn().mockResolvedValue({
      aiSuggestion: "Suggestion IA",
      aiReasoning: "Because TM",
      formatChecks: [],
    });
    const { result } = renderController(undefined, {
      review: { onReviewWithAi },
      services: { generateAiRecommendation },
    });

    await act(async () => {
      await result.current.dependencies.review.onReviewWithAi("seg-02");
    });

    expect(onReviewWithAi).toHaveBeenCalledWith("seg-02");
    expect(generateAiRecommendation).toHaveBeenCalledTimes(1);
  });

  it("aborts superseded format validation during AI review", async () => {
    const signals: AbortSignal[] = [];
    const resolvers: Array<(checks: ContentEditorFormatCheck[]) => void> = [];
    const validateFormat = vi.fn(
      (
        _segment,
        _value,
        _glossaryTerms,
        options?: {
          signal?: AbortSignal;
        },
      ) =>
        new Promise<ContentEditorFormatCheck[]>((resolve) => {
          const signal = options?.signal;
          if (signal) {
            signals.push(signal);
            signal.addEventListener("abort", () => resolve([]), { once: true });
          }
          resolvers.push(resolve);
        }),
    );
    const { result } = renderController(undefined, {
      services: { validateFormat },
    });

    await waitFor(() => expect(validateFormat).toHaveBeenCalled());
    resolvers.shift()?.([]);
    validateFormat.mockClear();
    signals.length = 0;

    let firstReview: Promise<void> | undefined;
    act(() => {
      firstReview = result.current.dependencies.review.onReviewWithAi("seg-02") as Promise<void>;
    });
    await waitFor(() => expect(validateFormat).toHaveBeenCalledTimes(1));

    let secondReview: Promise<void> | undefined;
    act(() => {
      secondReview = result.current.dependencies.review.onReviewWithAi("seg-02") as Promise<void>;
    });
    await waitFor(() => expect(validateFormat).toHaveBeenCalledTimes(2));

    expect(signals[0]?.aborted).toBe(true);
    expect(signals[1]?.aborted).toBe(false);

    resolvers.at(-1)?.([]);
    await act(async () => {
      await Promise.all([firstReview, secondReview]);
    });
  });

  it("runs generateAiRecommendation once when Review with AI is triggered twice during concordance", async () => {
    let resolveConcordance: ((value: ContentEditorSegmentConcordanceResult) => void) | undefined;
    const concordancePromise = new Promise<ContentEditorSegmentConcordanceResult>((resolve) => {
      resolveConcordance = resolve;
    });

    const lookupSegmentConcordance = vi.fn().mockReturnValue(concordancePromise);
    const generateAiRecommendation = vi.fn().mockResolvedValue({
      aiSuggestion: "Suggestion IA",
      aiReasoning: "Because TM",
      formatChecks: [],
    });

    const { result, store } = renderController(undefined, {
      services: {
        lookupSegmentConcordance,
        generateAiRecommendation,
      },
    });

    act(() => {
      showDetailsStack(store);
    });

    await waitFor(() => expect(lookupSegmentConcordance).toHaveBeenCalledTimes(1));

    await act(async () => {
      const firstReview = result.current.dependencies.review.onReviewWithAi("seg-02");
      const secondReview = result.current.dependencies.review.onReviewWithAi("seg-02");
      resolveConcordance?.({
        glossaryTerms: [],
        translationMemoryMatches: [],
      });
      await concordancePromise;
      await Promise.all([firstReview, secondReview]);
    });

    expect(generateAiRecommendation).toHaveBeenCalledTimes(1);
  });

  it("does not refetch concordance when AI review runs after intelligence panel loaded it", async () => {
    const lookupSegmentConcordance = vi.fn().mockResolvedValue({
      glossaryTerms: [
        {
          id: "term-1",
          source: "Second",
          target: "Deuxième",
          approved: true,
          forbidden: false,
        },
      ],
      translationMemoryMatches: [],
    } satisfies ContentEditorSegmentConcordanceResult);
    const generateAiRecommendation = vi.fn().mockResolvedValue({
      aiSuggestion: "Suggestion IA",
      aiReasoning: "Because TM",
      formatChecks: [],
    });

    const { result, store } = renderController(undefined, {
      services: {
        lookupSegmentConcordance,
        generateAiRecommendation,
      },
    });

    act(() => {
      showDetailsStack(store);
    });

    await waitFor(() => expect(lookupSegmentConcordance).toHaveBeenCalledTimes(1));

    await act(async () => {
      await result.current.dependencies.review.onReviewWithAi("seg-02");
    });

    expect(lookupSegmentConcordance).toHaveBeenCalledTimes(1);
    expect(generateAiRecommendation).toHaveBeenCalledTimes(1);
  });

  it("records concordance lookup failures as format checks after intelligence loads", async () => {
    const { store } = renderController(undefined, {
      services: {
        validateFormat: undefined,
        lookupSegmentConcordance: vi.fn().mockRejectedValue(new Error("TM unavailable")),
      },
    });

    act(() => {
      showDetailsStack(store);
    });

    await waitFor(() =>
      expect(store.intelligenceState.segmentFormatChecks["seg-02"]).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: "concordance-failed-seg-02",
            message: "TM unavailable",
          }),
        ]),
      ),
    );
  });

  it("records AI recommendation failures as format checks", async () => {
    const { result, store } = renderController(undefined, {
      services: {
        generateAiRecommendation: vi.fn().mockRejectedValue(new Error("Model overloaded")),
      },
    });

    await act(async () => {
      await result.current.dependencies.review.onReviewWithAi("seg-02");
    });

    expect(store.intelligenceState.segmentFormatChecks["seg-02"]).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "ai-recommendation-failed-seg-02",
          message: "Model overloaded",
        }),
      ]),
    );
  });

  it("advances to the next segment after a successful approve", async () => {
    const onApprove = vi.fn().mockResolvedValue("reviewed");
    const { result, store } = renderController(undefined, {
      review: { onApprove },
    });

    const formatChecks = store.intelligenceState.segmentFormatChecks["seg-02"];
    await act(async () => {
      await result.current.dependencies.review.onApprove("seg-02", "Deuxième");
    });

    expect(onApprove).toHaveBeenCalledWith("seg-02", "Deuxième", { formatChecks });
    expect(store.queue.selectedSegmentId).toBe("seg-03");
    expect(store.getSegmentView("seg-02")?.status).toBe("reviewed");
  });

  it("does not move the user when an earlier segment approval finishes after navigation", async () => {
    const approval = createDeferred<"reviewed">();
    const onApprove = vi.fn().mockReturnValue(approval.promise);
    const { result, store } = renderController(undefined, {
      review: { onApprove },
    });
    let approvePromise!: Promise<unknown>;

    act(() => {
      approvePromise = Promise.resolve(
        result.current.dependencies.review.onApprove("seg-02", "Deuxième"),
      );
    });
    expect(store.isApproving).toBe(true);

    act(() => {
      store.setSelectedSegmentId("seg-01");
    });
    approval.resolve("reviewed");
    await act(async () => {
      await approvePromise;
    });

    expect(store.queue.selectedSegmentId).toBe("seg-01");
    expect(store.getSegmentView("seg-02")?.status).toBe("reviewed");
    expect(store.isApproving).toBe(false);
  });

  it("adds save failure checks when approve fails", async () => {
    const { result, store } = renderController(undefined, {
      review: {
        onApprove: vi.fn().mockRejectedValue(new Error("Provider rejected the update.")),
      },
    });

    await waitFor(() =>
      expect(store.intelligenceState.segmentFormatChecks["seg-02"]?.length).toBeGreaterThan(0),
    );

    await act(async () => {
      await result.current.dependencies.review.onApprove("seg-02", "Deuxième");
    });

    expect(store.intelligenceState.segmentFormatChecks["seg-02"]).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "save-failed-seg-02",
          message: "Provider rejected the update.",
        }),
      ]),
    );
    expect(store.queue.selectedSegmentId).toBe("seg-02");
  });

  it("stores comment post errors without losing the current segment", async () => {
    const { result, store } = renderController(undefined, {
      review: {
        onAddComment: vi.fn().mockRejectedValue(new Error("Couldn't post the comment.")),
      },
    });

    await expect(
      act(async () => {
        await result.current.dependencies.review.onAddComment?.("seg-02", {
          text: "Needs context",
          type: "comment",
        });
      }),
    ).rejects.toThrow("Couldn't post the comment.");

    expect(store.segments.commentPostError).toBe("Couldn't post the comment.");
    expect(store.queue.selectedSegmentId).toBe("seg-02");
  });

  it("switches segments without prompting when the current segment is dirty", () => {
    const onSelectSegment = vi.fn();
    const { result, store } = renderController(undefined, {
      navigation: { onSelectSegment },
    });

    act(() => {
      result.current.dependencies.editing.onTargetChange("seg-02", "Unsaved edit");
    });

    act(() => {
      result.current.dependencies.navigation.onSelectSegment("seg-03");
    });

    expect(store.unsavedNavigationPrompt).toBeNull();
    expect(onSelectSegment).toHaveBeenCalledWith("seg-03");
    expect(store.queue.selectedSegmentId).toBe("seg-03");
    expect(store.segments.dirtySegmentIds.has("seg-02")).toBe(true);
  });

  it("loads the next queue page when Next is pressed at the loaded boundary", () => {
    const firstPage = createContentEditorWorkspaceState({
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
      ],
    });
    const store = createCatWorkspace(firstPage);
    const onLoadMoreQueue = vi.fn(() => {
      store.ingestQueue(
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
        }),
      );
    });

    const { result } = renderHook(
      () =>
        useContentEditorWorkspaceRuntime({
          store,
          services: { validateFormat: mockValidateFormat },
          hasMoreQueue: true,
          onLoadMoreQueue,
        }),
      { wrapper: ContentEditorTestProviders },
    );

    act(() => {
      result.current.dependencies.navigation.onNextSegment();
    });

    expect(onLoadMoreQueue).toHaveBeenCalledTimes(1);
    expect(store.queue.selectedSegmentId).toBe("seg-03");
  });

  it("does not call load-more when a next loaded segment already exists", () => {
    const onLoadMoreQueue = vi.fn();
    const { result, store } = renderController(undefined, {
      hasMoreQueue: true,
      onLoadMoreQueue,
    });

    act(() => {
      result.current.dependencies.navigation.onNextSegment();
    });

    expect(onLoadMoreQueue).not.toHaveBeenCalled();
    expect(store.queue.selectedSegmentId).toBe("seg-03");
  });

  it("offers the untranslated list when the next untranslated string is too far down", async () => {
    // Without the page on screen the result falls back to a toast.
    const told = vi.spyOn(toast, "warning");
    const onQueueFilterChange = vi.fn();
    const { result, store } = renderController(undefined, {
      hasMoreQueue: true,
      onLoadMoreQueue: vi.fn(),
      findNextUntranslated: async () => ({ segmentId: "seg-far", rowsAhead: 52_000 }),
      onQueueFilterChange,
    });
    const lastId = store.filteredQueueSegments.at(-1)!.id;

    await act(async () => {
      result.current.dependencies.navigation.onSelectSegment(lastId);
      result.current.dependencies.navigation.onNextUntranslatedSegment?.();
    });

    expect(told).toHaveBeenCalledWith(
      "The next untranslated string is 52,000 strings further down",
      expect.objectContaining({ action: expect.objectContaining({ label: "Show untranslated" }) }),
    );
    const { action } = told.mock.lastCall![1] as unknown as { action: { onClick: () => void } };
    action.onClick();
    expect(onQueueFilterChange).toHaveBeenCalledWith("untranslated");
    told.mockRestore();
  });

  it("does not re-select when focusing the current dirty segment", () => {
    const onSelectSegment = vi.fn();
    const { result, store } = renderController(undefined, {
      navigation: { onSelectSegment },
    });

    act(() => {
      result.current.dependencies.editing.onTargetChange("seg-02", "Unsaved edit");
    });

    act(() => {
      result.current.dependencies.navigation.onSelectSegment("seg-02");
    });

    expect(store.unsavedNavigationPrompt).toBeNull();
    expect(onSelectSegment).not.toHaveBeenCalled();
    expect(store.queue.selectedSegmentId).toBe("seg-02");
    expect(store.segments.dirtySegmentIds.has("seg-02")).toBe(true);
  });

  it("prompts before route navigation when any segment is dirty", () => {
    const { result, store } = renderController();
    const proceed = vi.fn();

    act(() => {
      result.current.dependencies.editing.onTargetChange("seg-02", "Unsaved edit");
    });

    act(() => {
      store.attemptPageNavigation(proceed);
    });

    expect(store.unsavedNavigationPrompt).not.toBeNull();
    expect(proceed).not.toHaveBeenCalled();

    act(() => {
      store.confirmUnsavedNavigation();
    });

    expect(proceed).toHaveBeenCalledTimes(1);
    expect(store.unsavedNavigationPrompt).toBeNull();
  });

  it("bulk approves checked segments through the review handler", async () => {
    const onApprove = vi.fn().mockResolvedValue("reviewed");
    const { result, store } = renderController(undefined, {
      review: { onApprove },
    });

    act(() => {
      // Bulk approve skips untranslated rows, so both ticked rows get text.
      store.setTargetText("seg-02", "Deuxième");
      store.toggleSegmentChecked("seg-02", true);
      store.toggleSegmentChecked("seg-03", true);
    });

    await act(async () => {
      await result.current.handleBulkApprove();
    });

    expect(onApprove).toHaveBeenCalledTimes(2);
    expect(store.queue.checkedSegmentIds.size).toBe(0);
  });

  it("delegates queue filter changes to the parent when server filtering is enabled", () => {
    const onQueueFilterChange = vi.fn();
    const { result } = renderController(undefined, {
      queueFilter: "all",
      onQueueFilterChange,
    });

    act(() => {
      result.current.handleQueueFilterChange("needs_review");
    });

    expect(onQueueFilterChange).toHaveBeenCalledWith("needs_review");
  });

  it("reveals agent context after a successful lookup", async () => {
    const lookupSegmentContext = vi.fn().mockImplementation((_segment, options) => {
      if (options?.cachedOnly) {
        return Promise.resolve(null);
      }
      return Promise.resolve("Hero title on the sign-in page.");
    });
    const { result, store } = renderController(undefined, {
      services: {
        lookupSegmentContext,
      },
    });

    await waitFor(() =>
      expect(store.intelligenceState.segmentFormatChecks["seg-02"]?.length).toBeGreaterThan(0),
    );

    await act(async () => {
      await result.current.dependencies.review.onAskQuestion("seg-02");
    });

    expect(store.intelligenceState.revealedAgentContextSegmentIds.has("seg-02")).toBe(true);
    expect(store.intelligenceState.bySegment["seg-02"]?.agentContext).toBe(
      "Hero title on the sign-in page.",
    );
  });

  it("requests an AI recommendation after a fresh context lookup", async () => {
    const lookupSegmentContext = vi.fn().mockImplementation((_segment, options) => {
      if (options?.cachedOnly) {
        return Promise.resolve(null);
      }
      return Promise.resolve("Hero title on the sign-in page.");
    });
    const generateAiRecommendation = vi.fn().mockResolvedValue({
      aiSuggestion: "Titre héros",
      aiReasoning: "Sign-in hero headline.",
      formatChecks: [],
    });
    const { result } = renderController(undefined, {
      services: {
        lookupSegmentContext,
        generateAiRecommendation,
      },
    });

    await act(async () => {
      await result.current.dependencies.review.onAskQuestion("seg-02");
    });

    expect(generateAiRecommendation).toHaveBeenCalledTimes(1);
  });

  it("does not request an AI recommendation when context is loaded via panel visibility", async () => {
    const lookupSegmentContext = vi.fn().mockResolvedValue("Cached context from the repository.");
    const generateAiRecommendation = vi.fn();
    const { store } = renderController(undefined, {
      services: {
        lookupSegmentContext,
        generateAiRecommendation,
      },
    });

    act(() => {
      showDetailsStack(store);
    });

    await waitFor(() => expect(lookupSegmentContext).toHaveBeenCalledTimes(1));

    expect(generateAiRecommendation).not.toHaveBeenCalled();
  });

  it("does not request an AI recommendation when revealing existing context", async () => {
    const initialState = createContentEditorWorkspaceState({
      selectedSegmentId: "seg-02",
      segmentIntelligence: {
        "seg-02": {
          ...createContentEditorWorkspaceState().intelligence,
          agentContext: "Existing context.",
        },
      },
    });
    const lookupSegmentContext = vi.fn();
    const generateAiRecommendation = vi.fn();
    const { result } = renderController(initialState, {
      services: {
        lookupSegmentContext,
        generateAiRecommendation,
      },
    });

    await act(async () => {
      await result.current.dependencies.review.onAskQuestion("seg-02");
    });

    expect(lookupSegmentContext).not.toHaveBeenCalled();
    expect(generateAiRecommendation).not.toHaveBeenCalled();
  });

  it("keeps context loading scoped to the selected segment across concurrent lookups", async () => {
    const secondSegmentLookup = createDeferred<string>();
    const thirdSegmentLookup = createDeferred<string>();
    const lookupSegmentContext = vi.fn((segment: { id: string }) =>
      segment.id === "seg-02" ? secondSegmentLookup.promise : thirdSegmentLookup.promise,
    );
    const { result, store } = renderController(undefined, {
      services: {
        lookupSegmentContext,
      },
    });
    let secondSegmentPromise!: Promise<unknown>;
    let thirdSegmentPromise!: Promise<unknown>;

    act(() => {
      secondSegmentPromise = Promise.resolve(
        result.current.dependencies.review.onAskQuestion("seg-02"),
      );
    });
    await waitFor(() => expect(lookupSegmentContext).toHaveBeenCalledTimes(1));

    act(() => {
      store.setSelectedSegmentId("seg-03");
      thirdSegmentPromise = Promise.resolve(
        result.current.dependencies.review.onAskQuestion("seg-03"),
      );
    });
    await waitFor(() => expect(lookupSegmentContext).toHaveBeenCalledTimes(2));
    expect(store.isLookingUpContext).toBe(true);

    secondSegmentLookup.resolve("Second segment context");
    await act(async () => {
      await secondSegmentPromise;
    });
    expect(store.isLookingUpContext).toBe(true);

    thirdSegmentLookup.resolve("Third segment context");
    await act(async () => {
      await thirdSegmentPromise;
    });
    expect(store.isLookingUpContext).toBe(false);
  });

  it("lazy-loads cached agent context for the selected segment", async () => {
    const lookupSegmentContext = vi.fn().mockResolvedValue("Cached context from the repository.");
    const { store } = renderController(undefined, {
      services: {
        lookupSegmentContext,
      },
    });

    act(() => {
      showDetailsStack(store);
    });

    await waitFor(() =>
      expect(store.intelligenceState.bySegment["seg-02"]?.agentContext).toBe(
        "Cached context from the repository.",
      ),
    );
    expect(store.intelligenceState.revealedAgentContextSegmentIds.has("seg-02")).toBe(true);
    expect(lookupSegmentContext).toHaveBeenCalledWith(expect.objectContaining({ id: "seg-02" }), {
      cachedOnly: true,
    });
  });

  it("disables fresh context lookup while still loading cached context", async () => {
    const lookupSegmentContext = vi.fn().mockResolvedValue("Cached context from the repository.");
    const { result, store } = renderController(undefined, {
      services: {
        lookupSegmentContext,
      },
      canLookupFreshContext: false,
    });

    expect(result.current.canLookupContext).toBe(false);

    act(() => {
      showDetailsStack(store);
    });

    await waitFor(() => expect(lookupSegmentContext).toHaveBeenCalledTimes(1));
    expect(lookupSegmentContext).toHaveBeenCalledWith(expect.objectContaining({ id: "seg-02" }), {
      cachedOnly: true,
    });
  });

  it("retries cached agent context lookup when the lookup function changes", async () => {
    const lookupSegmentContext = vi.fn().mockResolvedValue(null);
    const nextLookupSegmentContext = vi.fn().mockResolvedValue("Cached context from another repo.");
    const services = { lookupSegmentContext };
    const { rerender, store } = renderController(undefined, { services });

    act(() => {
      showDetailsStack(store);
    });

    await waitFor(() => expect(lookupSegmentContext).toHaveBeenCalledTimes(1));

    services.lookupSegmentContext = nextLookupSegmentContext;
    rerender();

    act(() => {
      showDetailsStack(store);
    });

    await waitFor(() =>
      expect(store.intelligenceState.bySegment["seg-02"]?.agentContext).toBe(
        "Cached context from another repo.",
      ),
    );
    expect(nextLookupSegmentContext).toHaveBeenCalledWith(
      expect.objectContaining({ id: "seg-02" }),
      {
        cachedOnly: true,
      },
    );
  });

  it("stores null from full context lookups and reloads cached context when the service changes", async () => {
    const lookupSegmentContext = vi.fn().mockResolvedValue(null);
    const nextLookupSegmentContext = vi
      .fn()
      .mockResolvedValue("Cached context from the repository.");
    const services = { lookupSegmentContext };
    const { result, rerender, store } = renderController(undefined, { services });
    // A new repository's context is fetched again only while a view shows it.
    act(() => {
      showDetailsStack(store);
    });

    await act(async () => {
      await result.current.dependencies.review.onAskQuestion("seg-02");
    });

    expect(store.intelligenceState.bySegment["seg-02"]?.agentContext).toBeNull();

    services.lookupSegmentContext = nextLookupSegmentContext;
    rerender();

    await waitFor(() =>
      expect(store.intelligenceState.bySegment["seg-02"]?.agentContext).toBe(
        "Cached context from the repository.",
      ),
    );
    expect(nextLookupSegmentContext).toHaveBeenCalledWith(
      expect.objectContaining({ id: "seg-02" }),
      { cachedOnly: true },
    );
  });

  it("refreshes existing agent context when requested", async () => {
    const initialState = createContentEditorWorkspaceState({
      selectedSegmentId: "seg-02",
      segmentIntelligence: {
        "seg-02": {
          ...createContentEditorWorkspaceState().intelligence,
          agentContext: "Old context.",
        },
      },
    });
    const lookupSegmentContext = vi.fn().mockResolvedValue("Updated context.");
    const { result, store } = renderController(initialState, {
      services: {
        lookupSegmentContext,
      },
    });

    await act(async () => {
      await result.current.dependencies.review.onAskQuestion("seg-02", { forceRefresh: true });
    });

    expect(lookupSegmentContext).toHaveBeenCalledWith(expect.objectContaining({ id: "seg-02" }), {
      forceRefresh: true,
    });
    expect(store.intelligenceState.bySegment["seg-02"]?.agentContext).toBe("Updated context.");
  });

  it("records context lookup failures as format checks", async () => {
    const lookupSegmentContext = vi.fn().mockImplementation((_segment, options) => {
      if (options?.cachedOnly) {
        return Promise.resolve(null);
      }
      return Promise.reject(new Error("Repository not selected."));
    });
    const { result, store } = renderController(undefined, {
      services: {
        lookupSegmentContext,
      },
    });

    await waitFor(() =>
      expect(store.intelligenceState.segmentFormatChecks["seg-02"]?.length).toBeGreaterThan(0),
    );

    await act(async () => {
      await result.current.dependencies.review.onAskQuestion("seg-02");
    });

    await waitFor(() =>
      expect(store.intelligenceState.segmentFormatChecks["seg-02"]).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: "context-lookup-failed-seg-02",
            message: "Repository not selected.",
          }),
        ]),
      ),
    );
  });
});
