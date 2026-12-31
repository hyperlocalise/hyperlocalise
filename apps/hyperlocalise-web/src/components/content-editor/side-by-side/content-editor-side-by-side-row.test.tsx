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

import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState, type ComponentProps, type ReactNode } from "react";
import { ContentEditorSourceReviewContext } from "@/packages/strings/describing-strings/source-review";
import { describe, expect, it, vi } from "vite-plus/test";

import { createContentEditorWorkspaceState } from "@/components/content-editor/shared/content-editor.fixture";
import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";
import { ContentEditorWorkspaceContext } from "@/components/content-editor/workspace/content-editor-workspace-context";
import { createCatWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-orchestrator";
import { AiSuggestionStore } from "@/packages/content-editor/suggesting-translations/suggestion-store";

import { ContentEditorWorkspaceSideBySideRow } from "./content-editor-workspace-side-by-side-row";

function renderRow(
  overrides: Partial<ComponentProps<typeof ContentEditorWorkspaceSideBySideRow>> = {},
  wrap: (row: ReactNode) => ReactNode = (row) => row,
) {
  const state = createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" });
  const workspace = createCatWorkspace(state);
  const segment = state.segments!.find((item) => item.id === "seg-02")!;

  const props: ComponentProps<typeof ContentEditorWorkspaceSideBySideRow> = {
    segment,
    isFocused: true,
    isHovered: false,
    isDirty: true,
    canEdit: true,
    isTargetLoading: false,
    onFocus: vi.fn(),
    onTargetChange: vi.fn(),
    onApprove: vi.fn(),
    onSaveDraft: vi.fn(),
    ...overrides,
  };

  return {
    props,
    workspace,
    ...renderWithContentEditorProviders(
      <ContentEditorWorkspaceContext.Provider value={workspace}>
        {wrap(<ContentEditorWorkspaceSideBySideRow {...props} />)}
      </ContentEditorWorkspaceContext.Provider>,
    ),
  };
}

/** A row that opens when it asks to, as the list does. */
function OpeningRow(props: ComponentProps<typeof ContentEditorWorkspaceSideBySideRow>) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setIsOpen(true)}>
        Next string
      </button>
      <ContentEditorWorkspaceSideBySideRow
        {...props}
        isFocused={isOpen}
        onFocus={() => setIsOpen(true)}
      />
    </>
  );
}

function renderOpeningRow(density: "compact" | "comfortable") {
  const { props, workspace, unmount } = renderRow({ isDirty: false, density });
  unmount();
  renderWithContentEditorProviders(
    <ContentEditorWorkspaceContext.Provider value={workspace}>
      <OpeningRow {...props} />
    </ContentEditorWorkspaceContext.Provider>,
  );
  return props;
}

describe("ContentEditorSideBySideRow", () => {
  it.each(["compact", "comfortable"] as const)(
    "puts the caret in the input when the translation is clicked (%s)",
    async (density) => {
      const user = userEvent.setup();
      const { segment } = renderOpeningRow(density);

      await user.click(screen.getByRole("button", { name: segment.targetText }));

      await waitFor(() =>
        expect(screen.getByRole("textbox", { name: "Target translation" })).toHaveFocus(),
      );
    },
  );

  it("leaves the focus where it is when the row is opened another way", async () => {
    const user = userEvent.setup();
    renderOpeningRow("compact");

    await user.click(screen.getByRole("button", { name: "Next string" }));
    await screen.findByRole("textbox", { name: "Target translation" });
    // The editor takes the focus on the next frame, if at all.
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(screen.getByRole("button", { name: "Next string" })).toHaveFocus();
  });

  it("shows no tick box outside Select mode", () => {
    renderRow({ isFocused: false });

    expect(screen.queryByRole("checkbox", { name: /^Select / })).not.toBeInTheDocument();
  });

  it("ticks the string in Select mode without opening it", async () => {
    const user = userEvent.setup();
    const onCheckedChange = vi.fn();
    const { props } = renderRow({ isFocused: false, isDirty: false, onCheckedChange });

    const checkbox = screen.getByRole("checkbox", { name: `Select ${props.segment.key}` });
    expect(checkbox).not.toBeChecked();

    await user.click(checkbox);

    expect(onCheckedChange).toHaveBeenCalledWith(true, false);
    expect(props.onFocus).not.toHaveBeenCalled();
  });

  it("toggles the tick box from the keyboard without opening the string", async () => {
    const user = userEvent.setup();
    const onCheckedChange = vi.fn();
    const { props } = renderRow({
      isFocused: false,
      isDirty: false,
      checkedSegmentIds: new Set(["seg-02"]),
      onCheckedChange,
    });

    await user.tab();
    const checkbox = screen.getByRole("checkbox", { name: `Select ${props.segment.key}` });
    expect(checkbox).toHaveFocus();
    expect(checkbox).toBeChecked();

    await user.keyboard(" ");

    expect(onCheckedChange).toHaveBeenCalledWith(false, false);
    expect(props.onFocus).not.toHaveBeenCalled();
  });

  it("still opens the string when the row is clicked in Select mode", async () => {
    const user = userEvent.setup();
    const onCheckedChange = vi.fn();
    const { props } = renderRow({ isFocused: false, isDirty: false, onCheckedChange });

    await user.click(screen.getByRole("button", { name: props.segment.targetText }));

    expect(props.onFocus).toHaveBeenCalled();
    expect(onCheckedChange).not.toHaveBeenCalled();
  });

  it("shows approve and save draft when the focused row is dirty", () => {
    renderRow();

    expect(screen.getByRole("button", { name: /Approve/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Draft/i })).toBeInTheDocument();
  });

  it("shows save draft on its own when approving is not offered, as on a post-edit task", async () => {
    const user = userEvent.setup();
    const { props } = renderRow({ onApprove: undefined });

    expect(screen.queryByRole("button", { name: /Approve/i })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Draft/i }));
    expect(props.onSaveDraft).toHaveBeenCalledTimes(1);
  });

  it("uses the provider primary action label when provided", () => {
    renderRow({ primaryActionLabel: "Save to provider" });

    expect(screen.getByRole("button", { name: /Save to provider/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Approve$/i })).not.toBeInTheDocument();
  });

  it("shows status badge and segment tags in the row chrome", () => {
    renderRow({ isDirty: false });

    expect(screen.getByText("Needs review")).toBeInTheDocument();
    expect(screen.getByText("dashboard")).toBeInTheDocument();
    expect(screen.getByText("card")).toBeInTheDocument();
    expect(screen.getByText("high impact")).toBeInTheDocument();
  });

  it("hides the status badge while the target is loading", () => {
    const state = createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" });
    const segment = {
      ...state.segments!.find((item) => item.id === "seg-02")!,
      status: "pending" as const,
      targetText: "",
    };

    renderRow({ segment, isDirty: false, isTargetLoading: true });

    expect(screen.queryByText("Untranslated")).not.toBeInTheDocument();
    expect(screen.queryByText("Needs review")).not.toBeInTheDocument();
  });

  it("shows Hidden instead of Untranslated for hidden pending segments", () => {
    const state = createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" });
    const segment = {
      ...state.segments!.find((item) => item.id === "seg-02")!,
      status: "pending" as const,
      targetText: "",
      isHidden: true,
    };

    renderRow({ segment, isDirty: false });

    expect(screen.getByText("Hidden")).toBeInTheDocument();
    expect(screen.queryByText("Untranslated")).not.toBeInTheDocument();
  });

  it("copies the string link from the string actions menu when focused", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });

    renderRow({ segmentShareUrl: "https://example.com/segments/seg-02" });

    await user.click(screen.getByRole("button", { name: "String actions" }));
    await user.click(screen.getByRole("menuitem", { name: /Copy link to this string/i }));
    expect(writeText).toHaveBeenCalledWith("https://example.com/segments/seg-02");
  });

  it("hides the string actions menu when the row is not focused", () => {
    renderRow({
      isFocused: false,
      segmentShareUrl: "https://example.com/segments/seg-02",
    });

    expect(screen.queryByRole("button", { name: "String actions" })).not.toBeInTheDocument();
  });

  it("shows approve actions when the focused row has a target and is clean", () => {
    renderRow({ isDirty: false });

    expect(screen.getByRole("button", { name: /Approve/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Draft/i })).toBeInTheDocument();
  });

  it("hides approve actions when the focused row has no target text", () => {
    const state = createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" });
    const segment = {
      ...state.segments!.find((item) => item.id === "seg-02")!,
      status: "pending" as const,
      targetText: "",
    };

    renderRow({ segment, isDirty: false });

    expect(screen.queryByRole("button", { name: /Approve/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Draft/i })).not.toBeInTheDocument();
  });

  it("hides approve actions when the row is not focused", () => {
    renderRow({ isFocused: false });

    expect(screen.queryByRole("button", { name: /Approve/i })).not.toBeInTheDocument();
  });

  it("calls onApprove when Approve is clicked", async () => {
    const user = userEvent.setup();
    const onApprove = vi.fn();

    renderRow({ onApprove });

    await user.click(screen.getByRole("button", { name: /Approve/i }));
    expect(onApprove).toHaveBeenCalledTimes(1);
  });

  it("approves with Ctrl+Enter while the target editor is focused", async () => {
    const user = userEvent.setup();
    const onApprove = vi.fn();

    renderRow({ onApprove });

    const targetEditor = await waitFor(() => {
      const editor = document.querySelector(
        '[aria-label="Target translation"][contenteditable="true"]',
      );
      expect(editor).toBeTruthy();
      return editor as HTMLElement;
    });
    await user.click(targetEditor);
    await user.keyboard("{Control>}{Enter}{/Control}");

    expect(onApprove).toHaveBeenCalledTimes(1);
  });

  it("does not approve the open string with Ctrl+Enter while its tick box has focus", async () => {
    const user = userEvent.setup();
    const onApprove = vi.fn();
    const { props } = renderRow({ onApprove, onCheckedChange: vi.fn() });

    await user.click(screen.getByRole("checkbox", { name: `Select ${props.segment.key}` }));
    await user.keyboard("{Control>}{Enter}{/Control}");

    expect(onApprove).not.toHaveBeenCalled();
  });

  it("saves a draft with Ctrl+S while the target editor is focused", async () => {
    const user = userEvent.setup();
    const onSaveDraft = vi.fn();

    renderRow({ onSaveDraft });

    const targetEditor = await waitFor(() => {
      const editor = document.querySelector(
        '[aria-label="Target translation"][contenteditable="true"]',
      );
      expect(editor).toBeTruthy();
      return editor as HTMLElement;
    });
    await user.click(targetEditor);
    await user.keyboard("{Control>}s{/Control}");

    expect(onSaveDraft).toHaveBeenCalledTimes(1);
  });

  it("does not save with Ctrl+S when the row is not open", async () => {
    const user = userEvent.setup();
    const onSaveDraft = vi.fn();

    renderRow({ onSaveDraft, isFocused: false });
    await user.keyboard("{Control>}s{/Control}");

    expect(onSaveDraft).not.toHaveBeenCalled();
  });

  it("calls onSaveDraft when Draft is clicked", async () => {
    const user = userEvent.setup();
    const onSaveDraft = vi.fn();

    renderRow({ onSaveDraft });

    await user.click(screen.getByRole("button", { name: /Draft/i }));
    expect(onSaveDraft).toHaveBeenCalledTimes(1);
  });

  it("omits save draft when onSaveDraft is not provided", () => {
    renderRow({ onSaveDraft: undefined });

    expect(screen.getByRole("button", { name: /Approve/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Draft/i })).not.toBeInTheDocument();
  });

  it("hides approve when the target is empty even if the row is dirty", () => {
    const state = createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" });
    const segment = {
      ...state.segments!.find((item) => item.id === "seg-02")!,
      targetText: "",
    };

    renderRow({ segment, isDirty: true });

    expect(screen.queryByRole("button", { name: /Approve/i })).not.toBeInTheDocument();
  });

  it.each([
    { isPostingComment: true },
    { isLookingUpContext: true },
    { isFormatChecksLoading: true },
  ])("allows saving while advisory work runs %j", (pending) => {
    renderRow(pending);
    expect(screen.getByRole("button", { name: /Approve/i })).not.toBeDisabled();
    expect(screen.getByRole("button", { name: /Draft/i })).not.toBeDisabled();
  });

  it("shows copy source and clear for focused text rows", async () => {
    const user = userEvent.setup();
    const onTargetChange = vi.fn();
    const state = createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" });
    const segment = state.segments!.find((item) => item.id === "seg-02")!;

    renderRow({ segment, onTargetChange });

    expect(screen.getByRole("button", { name: /Copy source/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Clear target/i })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Copy source/i }));
    expect(onTargetChange).toHaveBeenCalledWith(segment.sourceText);

    await user.click(screen.getByRole("button", { name: /Clear target/i }));
    expect(onTargetChange).toHaveBeenCalledWith("");
  });

  it("keeps copy source and clear visible when a text row is not focused", () => {
    renderRow({ isFocused: false });

    expect(screen.getByRole("button", { name: /Copy source/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Clear target/i })).toBeInTheDocument();
  });

  it("shows treat as image for image-url rows even when not focused", () => {
    const state = createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" });
    const segment = {
      ...state.segments!.find((item) => item.id === "seg-02")!,
      contentKind: "image_url" as const,
      sourceText: "https://placehold.co/640x360/png",
      sourceAssetUrl: "https://placehold.co/640x360/png",
      targetText: "",
    };

    renderRow({
      isFocused: false,
      segment,
      onTreatAsImage: vi.fn(),
    });

    expect(
      screen.getByRole("button", { name: /Treat as image|Treat as text/i }),
    ).toBeInTheDocument();
  });

  it("offers the best 100% translation memory match right in the row", async () => {
    const user = userEvent.setup();
    const onUseTmMatch = vi.fn();
    const state = createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" });
    const match = {
      id: "tm-full",
      sourceText: "Review queue",
      targetText: "Hàng đợi duyệt",
      matchPercent: 100,
      matchKind: "exact" as const,
    };

    renderRow({
      intelligence: { ...state.intelligence!, translationMemoryMatches: [match] },
      onUseTmMatch,
    });

    const strip = screen.getByRole("group", { name: "Translation memory" });
    expect(strip).toHaveTextContent("100%");
    expect(strip).toHaveTextContent("Hàng đợi duyệt");

    await user.click(within(strip).getByRole("button", { name: /^Use/ }));
    expect(onUseTmMatch).toHaveBeenCalledWith(match);
  });

  it("offers TM for the form being edited in an Android plural row", async () => {
    const user = userEvent.setup();
    const onUseTmMatch = vi.fn();
    const state = createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" });
    const base = state.segments!.find((item) => item.id === "seg-02")!;
    const forms = ["one", "other"].map((category) => ({
      ...base,
      id: `files-${category}`,
      key: `files.${category}`,
      sourceText: category === "one" ? "%d file" : "%d files",
      targetText: "",
      pluralBase: "files",
      pluralCategory: category,
    }));
    const match = {
      id: "tm-other",
      sourceText: "%d files",
      targetText: "%d tệp",
      matchPercent: 100,
      matchKind: "exact" as const,
    };

    renderRow({
      segment: forms[1]!,
      pluralForms: forms,
      onPluralFormFocus: vi.fn(),
      onPluralFormChange: vi.fn(),
      intelligence: { ...state.intelligence!, translationMemoryMatches: [match] },
      onUseTmMatch,
    });

    expect(screen.getByText("Suggestions for the other form")).toBeInTheDocument();
    const strip = screen.getByRole("group", { name: "Translation memory" });
    await user.click(within(strip).getByRole("button", { name: /^Use/ }));
    expect(onUseTmMatch).toHaveBeenCalledWith(match);
  });

  it("opens an Android plural row from the keyboard", async () => {
    const user = userEvent.setup();
    const onFocus = vi.fn();
    const state = createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" });
    const base = state.segments!.find((item) => item.id === "seg-02")!;
    const forms = ["one", "other"].map((category) => ({
      ...base,
      id: `files-${category}`,
      targetText: `target ${category}`,
      pluralBase: "files",
      pluralCategory: category,
    }));

    renderRow({ segment: forms[1]!, pluralForms: forms, isFocused: false, onFocus });

    const preview = screen.getByRole("button", { name: /target other/ });
    preview.focus();
    onFocus.mockClear();
    await user.keyboard("{Enter}");
    expect(onFocus).toHaveBeenCalledTimes(1);
  });

  it("says which plural forms a match fills", () => {
    const state = createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" });
    const base = state.segments!.find((item) => item.id === "seg-02")!;

    renderRow({
      segment: {
        ...base,
        sourceText: "{count, plural, one {# item} other {# items}}",
        messageFormat: "icu",
        targetLocale: "pl-PL",
      },
      intelligence: {
        ...state.intelligence!,
        translationMemoryMatches: [
          {
            id: "tm-en-shaped",
            sourceText: "{count, plural, one {# item} other {# items}}",
            targetText: "{count, plural, one {# element} other {# elementu}}",
            matchPercent: 100,
            matchKind: "exact",
          },
        ],
      },
      onUseTmMatch: vi.fn(),
    });

    expect(screen.getByRole("group", { name: "Translation memory" })).toHaveTextContent(
      "Fills one, other only. Using it keeps the text already in few, many.",
    );
  });

  it("does not offer a fuzzy translation memory match in the row", () => {
    const state = createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" });

    renderRow({
      intelligence: {
        ...state.intelligence!,
        translationMemoryMatches: [
          { id: "tm-f", sourceText: "a", targetText: "b", matchPercent: 92, matchKind: "fuzzy" },
        ],
      },
      onUseTmMatch: vi.fn(),
    });

    expect(screen.queryByRole("group", { name: "Translation memory" })).not.toBeInTheDocument();
  });

  it("keeps AI suggestion collapsed until the reviewer requests it", async () => {
    const user = userEvent.setup();
    const onUseAiSuggestion = vi.fn();
    const onGenerateAiRecommendation = vi.fn();
    const state = createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" });
    const intelligence = state.intelligence!;

    renderRow({
      canUseAiRecommendation: true,
      intelligence,
      onUseAiSuggestion,
      onGenerateAiRecommendation,
    });

    expect(screen.queryByRole("group", { name: "AI suggestion" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Show AI suggestion" }));
    expect(onGenerateAiRecommendation).not.toHaveBeenCalled();
    const card = screen.getByRole("group", { name: "AI suggestion" });
    expect(card.textContent).toContain(intelligence.aiReasoning);

    await user.click(within(card).getByRole("button", { name: /^Replace mine/ }));
    expect(onUseAiSuggestion).toHaveBeenCalledTimes(1);
  });

  it.each(["compact", "comfortable"] as const)(
    "says why there is no suggestion, and offers to try again (%s)",
    async (density) => {
      const user = userEvent.setup();
      const state = createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" });
      const aiSuggestions = new AiSuggestionStore();
      const onGenerateAiRecommendation = vi.fn();
      renderRow({
        density,
        aiSuggestions,
        canUseAiRecommendation: true,
        intelligence: { ...state.intelligence!, aiSuggestion: undefined },
        onUseAiSuggestion: vi.fn(),
        onGenerateAiRecommendation,
      });

      await user.click(screen.getByRole("button", { name: "Generate AI suggestion" }));
      expect(onGenerateAiRecommendation).toHaveBeenCalledTimes(1);
      act(() => aiSuggestions.start("seg-02", "lookingUp"));
      const card = screen.getByRole("group", { name: "AI suggestion" });
      expect(within(card).getByRole("status")).toHaveTextContent("Checking TM and glossary");

      act(() => {
        aiSuggestions.fail("seg-02", { message: "Model unavailable." });
        aiSuggestions.finish("seg-02");
      });
      expect(card).toHaveTextContent("Couldn't get an AI suggestion");
      expect(card).toHaveTextContent("Your translation is unchanged. Model unavailable.");
      await user.click(within(card).getByRole("button", { name: "Try again" }));
      expect(onGenerateAiRecommendation).toHaveBeenCalledTimes(2);

      // Trying again can't help without credit.
      act(() => aiSuggestions.fail("seg-02", { message: "No credit.", creditExhausted: true }));
      expect(within(card).queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
    },
  );

  it("hides the AI suggestion action when not focused", () => {
    const state = createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" });

    renderRow({
      isFocused: false,
      canUseAiRecommendation: true,
      intelligence: state.intelligence!,
      onUseAiSuggestion: vi.fn(),
      onGenerateAiRecommendation: vi.fn(),
    });

    expect(screen.getByRole("button", { name: /Copy source/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /AI suggestion/i })).not.toBeInTheDocument();
  });

  it("shows character count for focused text rows", () => {
    const state = createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" });
    const segment = {
      ...state.segments!.find((item) => item.id === "seg-02")!,
      maxLength: 80,
      targetText: "Hello",
    };

    renderRow({ segment });

    expect(screen.getByText("75 left")).toBeInTheDocument();
    expect(screen.getByText("5 / 80")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "5 of 80 characters used" })).toBeInTheDocument();
  });

  it("says at once on a closed row how far it is over its limit, and marks the letters", () => {
    const state = createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" });
    const segment = {
      ...state.segments!.find((item) => item.id === "seg-02")!,
      sourceText: "Try it",
      maxLength: 5,
      targetText: "Probieren 👋",
    };

    const { container } = renderRow({
      segment,
      isFocused: false,
      density: "compact",
      formatChecks: [],
    });

    expect(
      screen.getByRole("button", { name: /6 characters over the limit of 5\./ }),
    ).toHaveTextContent("6 over");
    expect(container.querySelector("[data-over-limit]")).toHaveTextContent("eren 👋");
  });

  it("keeps the character count line on an empty translation and Generate AI next to Query", () => {
    const state = createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" });
    const segment = {
      ...state.segments!.find((item) => item.id === "seg-02")!,
      maxLength: undefined,
      targetText: "",
    };

    renderRow({
      segment,
      canUseAiRecommendation: true,
      intelligence: state.intelligence!,
      onUseAiSuggestion: vi.fn(),
      onGenerateAiRecommendation: vi.fn(),
      onAddToIssueSheet: vi.fn(),
    });

    // The line stays at zero, so the first keystroke does not push the row down.
    expect(screen.getByText(/0 characters/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show AI suggestion" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "String actions" })).toBeInTheDocument();
  });

  it("shows a clean row's check over the editor without adding a line", () => {
    renderRow({ isFormatChecksLoading: true, formatChecks: [] });

    const status = screen.getByRole("status", { name: /Checking format & QA/i });
    expect(status).toHaveClass("absolute");
  });

  it("shows a loading status instead of a stale Fix action while format checks reload", () => {
    renderRow({
      isFormatChecksLoading: true,
      segment: {
        ...createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" }).segments!.find(
          (item) => item.id === "seg-02",
        )!,
        targetText: "Drive the product",
      },
      formatChecks: [
        {
          id: "spelling",
          label: "Spelling",
          status: "warn",
          message: '"Drive" may be misspelled. Suggestions: Diverse.',
          category: "spelling",
          relatedTokens: ["Drive", "Diverse"],
        },
      ],
    });

    expect(screen.getByRole("status", { name: /Checking format & QA/i })).toBeInTheDocument();
    // The stale issue keeps its space but is hidden from sight and from assistive tech.
    expect(screen.queryByRole("button", { name: /^Fix$/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/Spelling:/)).not.toBeInTheDocument();
  });

  it("replaces a missing glossary term only as a whole word", async () => {
    const onTargetChange = vi.fn();
    const segment = {
      ...createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" }).segments!.find(
        (item) => item.id === "seg-02",
      )!,
      targetText: "Saved. Please Save now.",
    };
    const formatChecks = [
      {
        id: "glossary-missing-term-1",
        label: "Glossary",
        status: "warn" as const,
        message: 'Glossary term "Save" requires "Speichern".',
        category: "glossary" as const,
        relatedTokens: ["Save", "Speichern"],
      },
    ];

    const { unmount } = renderRow({ onTargetChange, segment, formatChecks });

    await userEvent.setup().click(screen.getByRole("button", { name: /^Fix$/i }));
    expect(onTargetChange).toHaveBeenCalledWith("Saved. Please Speichern now.");

    unmount();
    onTargetChange.mockClear();
    renderRow({
      onTargetChange,
      segment: { ...segment, targetText: "Please Saved the file" },
      formatChecks,
    });

    expect(screen.getByText("Glossary")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Fix$/i })).not.toBeInTheDocument();
  });

  it("colors the highlighted token with the first issue, not a later failure", () => {
    const state = createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" });
    const segment = {
      ...state.segments!.find((item) => item.id === "seg-02")!,
      targetText: "Drive the product",
    };

    renderRow({
      isFocused: false,
      segment,
      formatChecks: [
        {
          id: "spelling",
          label: "Spelling",
          status: "warn",
          message: '"Drive" may be misspelled.',
          category: "spelling",
          relatedTokens: ["Drive", "Diverse"],
        },
        {
          id: "length",
          label: "Length",
          status: "fail",
          message: "Too long",
          category: "length",
        },
      ],
    });

    const mark = document.querySelector("[data-qa-highlight]");
    expect(mark).toHaveTextContent("Drive");
    expect(mark?.className).toContain("bg-warning-muted");
    expect(mark?.className).not.toContain("bg-destructive-muted");
  });

  it("highlights a token that follows a blank line in the target editor", async () => {
    const state = createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" });
    const segment = {
      ...state.segments!.find((item) => item.id === "seg-02")!,
      targetText: "Before\n\nAfter the gap",
    };

    renderRow({
      segment,
      formatChecks: [
        {
          id: "spelling",
          label: "Spelling",
          status: "fail",
          message: '"After" may be misspelled.',
          category: "spelling",
          relatedTokens: ["After"],
        },
      ],
    });

    const mark = await waitFor(() => {
      const highlighted = document.querySelector(".tiptap [data-qa-highlight]");
      expect(highlighted).toBeTruthy();
      return highlighted as HTMLElement;
    });
    expect(mark.textContent).toBe("After");
    expect(mark.className).toContain("bg-destructive-muted");
  });

  it("highlights a glossary source term only when it is a whole word", () => {
    const state = createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" });
    const segment = {
      ...state.segments!.find((item) => item.id === "seg-02")!,
      targetText: "Saved. Please Save now.",
    };

    renderRow({
      isFocused: false,
      segment,
      formatChecks: [
        {
          id: "glossary-missing-term-1",
          label: "Glossary",
          status: "warn",
          message: 'Glossary term "Save" requires "Speichern".',
          category: "glossary",
          relatedTokens: ["Save", "Speichern"],
        },
      ],
    });

    const marks = document.querySelectorAll("[data-qa-highlight]");
    expect(marks).toHaveLength(1);
    expect(marks[0]).toHaveTextContent("Save");
    expect(marks[0]?.previousSibling?.textContent).toBe("Saved. Please ");
  });

  it("shows the first spelling issue inline on focused text rows", async () => {
    const onTargetChange = vi.fn();

    renderRow({
      onTargetChange,
      segment: {
        ...createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" }).segments!.find(
          (item) => item.id === "seg-02",
        )!,
        targetText: "Drive the product",
      },
      formatChecks: [
        {
          id: "format-parity",
          label: "Placeholders & markup",
          status: "pass",
          message: "No placeholders required.",
          category: "placeholder",
        },
        {
          id: "spelling",
          label: "Spelling",
          status: "warn",
          message: '"Drive" may be misspelled. Suggestions: Diverse.',
          category: "spelling",
          relatedTokens: ["Drive", "Diverse"],
        },
      ],
    });

    expect(screen.getByText("Spelling")).toBeInTheDocument();
    expect(screen.getByText(/"Drive" may be misspelled/)).toBeInTheDocument();
    expect(screen.getByText(/Suggested: “Diverse”/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Format & QA warning/i })).not.toBeInTheDocument();

    await userEvent.setup().click(screen.getByRole("button", { name: /^Fix$/i }));
    expect(onTargetChange).toHaveBeenCalledWith("Diverse the product");
  });

  it("does not offer Fix when related tokens are a placeholder list", () => {
    renderRow({
      segment: {
        ...createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" }).segments!.find(
          (item) => item.id === "seg-02",
        )!,
        targetText: "Hello {name} {count}",
      },
      formatChecks: [
        {
          id: "scan-placeholder-mismatch",
          label: "Placeholders",
          status: "fail",
          message: "Target is missing placeholders ({name}).",
          category: "placeholder",
          relatedTokens: ["{name}", "{count}"],
        },
      ],
    });

    expect(screen.getByText("Placeholders")).toBeInTheDocument();
    expect(screen.queryByText(/Suggested:/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Fix$/i })).not.toBeInTheDocument();
  });

  it("shows every QA issue, errors before warnings", () => {
    renderRow({
      formatChecks: [
        {
          id: "spelling",
          label: "Spelling",
          status: "warn",
          message: '"Drive" may be misspelled.',
          category: "spelling",
          relatedTokens: ["Drive"],
        },
        {
          id: "check-terminology",
          label: "Terminology consistency",
          status: "warn",
          message: "Ambiguous noun: review",
          category: "terminology",
        },
        {
          id: "length",
          label: "Length",
          status: "fail",
          message: "Too long",
          category: "length",
        },
      ],
    });

    expect(screen.getByTestId("content-editor-inline-qa").textContent).toMatch(
      /Too long.*Spelling.*Ambiguous noun: review/,
    );
  });

  it("shows the issue text on collapsed rows", () => {
    renderRow({
      isFocused: false,
      isHovered: false,
      formatChecks: [
        {
          id: "check-terminology",
          label: "Terminology consistency",
          status: "fail",
          message: "Ambiguous noun: review",
          category: "terminology",
        },
      ],
    });

    const status = screen.getByRole("button", { name: /Format & QA failed/i });
    expect(status).toHaveTextContent("Ambiguous noun: review");
  });

  it("shows a clear QA mark on collapsed rows when every check passed", () => {
    renderRow({
      isFocused: false,
      formatChecks: [
        {
          id: "check-placeholders",
          label: "Placeholders & markup",
          status: "pass",
          message: "No placeholders required.",
          category: "placeholder",
        },
      ],
    });

    expect(screen.getByRole("button", { name: /No QA issues/i })).toBeInTheDocument();
  });

  it("does not open the QA box on hovered rows", () => {
    renderRow({
      isFocused: false,
      isHovered: true,
      formatChecks: [
        {
          id: "check-terminology",
          label: "Terminology consistency",
          status: "warn",
          message: "Ambiguous noun: review",
          category: "terminology",
        },
      ],
    });

    expect(screen.getByRole("button", { name: /Format & QA warning/i })).toBeInTheDocument();
    expect(screen.queryByTestId("content-editor-inline-qa")).not.toBeInTheDocument();
  });

  it("prefers the loading status over a stale format check result on collapsed rows", () => {
    renderRow({
      isFocused: false,
      isFormatChecksLoading: true,
      formatChecks: [
        {
          id: "check-terminology",
          label: "Terminology consistency",
          status: "warn",
          message: "Ambiguous noun: review",
          category: "terminology",
        },
      ],
    });

    expect(screen.getByRole("status", { name: /Checking format & QA/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Format & QA warning/i })).not.toBeInTheDocument();
  });

  it("hides QA status when there are no checks", () => {
    renderRow({ isFocused: false, formatChecks: [] });

    expect(screen.queryByRole("button", { name: /Format & QA/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /No QA issues/i })).not.toBeInTheDocument();
  });

  it("hides inline QA when every check passed on a focused row", () => {
    renderRow({
      formatChecks: [
        {
          id: "check-placeholders",
          label: "Placeholders & markup",
          status: "pass",
          message: "No placeholders required.",
          category: "placeholder",
        },
      ],
    });

    expect(screen.queryByText("Placeholders & markup")).not.toBeInTheDocument();
  });

  it("hides ICU structure summary when the source has no ICU blocks", () => {
    renderRow();

    expect(screen.queryByText(/ICU structure/i)).not.toBeInTheDocument();
  });

  it("omits structural markdown tokens from the required-token strip", async () => {
    const md0 = "\u001eHLMDPH_8E6DFE8F53EA_0\u001f";
    const md1 = "\u001eHLMDPH_0EB5FD589564_1\u001f";
    const md2 = "\u001eHLMDPH_AAAAAAAAAAAA_2\u001f";
    const md3 = "\u001eHLMDPH_BBBBBBBBBBBB_3\u001f";
    const state = createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" });
    const segment = {
      ...state.segments!.find((item) => item.id === "seg-02")!,
      key: "md.List[0]/ListItem[2]/Paragraph[0]/line[0]",
      sourceText: `${md0}Customize your Help Center${md1} or use ${md2}Multi Help Center${md3}`,
      targetText:
        "[Hilfe-Center](https://www.intercom.com/help/en/articles/56644) oder [Multi](https://www.intercom.com/help/en/articles/8170953)",
    };

    renderRow({ segment });

    await waitFor(() => {
      expect(screen.getByRole("link", { name: "Hilfe-Center" })).toBeInTheDocument();
    });
    expect(screen.queryByText("Required tokens")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "MD#0" })).not.toBeInTheDocument();
  });

  it("still shows ICU required tokens on markdown rows", async () => {
    const state = createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" });
    const segment = {
      ...state.segments!.find((item) => item.id === "seg-02")!,
      key: "md.Paragraph[0]/line[0]",
      sourceText: "Hello {name}, see [docs](https://example.com/docs)",
      targetText: "Hallo {name}, siehe [docs](https://example.com/docs)",
    };

    renderRow({ segment });

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "{name}" })).toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: "MD#0" })).not.toBeInTheDocument();
  });

  it("shows required tokens and ICU structure for focused ICU rows", () => {
    const state = createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" });
    const segment = {
      ...state.segments!.find((item) => item.id === "seg-02")!,
      sourceText: "Hello {name}, you have {count, plural, one {# review} other {# reviews}}.",
      targetText: "Xin chào {name}.",
    };

    renderRow({ segment });

    expect(screen.getByText(/Required tokens/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "{name}" })).toBeInTheDocument();
    expect(screen.getByText(/ICU structure/i)).toBeInTheDocument();
  });

  it("shows issues action when provided for focused text rows", async () => {
    const user = userEvent.setup();
    const onAddToIssueSheet = vi.fn();

    renderRow({ isDirty: false, onAddToIssueSheet });

    expect(screen.getByRole("button", { name: /Approve/i })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "String actions" }));
    await user.click(screen.getByRole("menuitem", { name: /^Manage queries$/i }));
    expect(onAddToIssueSheet).toHaveBeenCalledTimes(1);
  });

  it("renders image upload controls for image segments", () => {
    const state = createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" });
    const segment = {
      ...state.segments!.find((item) => item.id === "seg-02")!,
      contentKind: "image_url" as const,
      sourceText: "https://example.com/source.png",
      sourceAssetUrl: "https://example.com/source.png",
      targetText: "",
      targetAssetUrl: undefined,
    };

    renderRow({
      segment,
      isDirty: false,
      onUploadImage: vi.fn(),
      onTreatAsImage: vi.fn(),
    });

    expect(screen.getByText(/Upload/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Approve/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Draft/i })).not.toBeInTheDocument();
  });

  it("enables approve for image segments with a target asset", () => {
    const state = createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" });
    const segment = {
      ...state.segments!.find((item) => item.id === "seg-02")!,
      contentKind: "image_file" as const,
      sourceAssetUrl: "https://example.com/source.png",
      targetAssetUrl: "https://example.com/target.png",
      targetText: "",
    };

    renderRow({ segment, isDirty: false, onUploadImage: vi.fn() });

    expect(screen.getByRole("button", { name: /Approve/i })).toBeEnabled();
  });

  it("shows treat as video for video-url rows even when not focused", () => {
    const state = createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" });
    const segment = {
      ...state.segments!.find((item) => item.id === "seg-02")!,
      contentKind: "video_url" as const,
      sourceText: "https://cdn.example.com/clip.mp4",
      sourceAssetUrl: "https://cdn.example.com/clip.mp4",
      targetText: "",
    };

    renderRow({
      isFocused: false,
      segment,
      onTreatAsVideo: vi.fn(),
    });

    expect(
      screen.getByRole("button", { name: /Treat as video|Treat as text/i }),
    ).toBeInTheDocument();
  });

  it("renders video upload controls for video segments", () => {
    const state = createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" });
    const segment = {
      ...state.segments!.find((item) => item.id === "seg-02")!,
      contentKind: "video_url" as const,
      sourceText: "https://example.com/source.mp4",
      sourceAssetUrl: "https://example.com/source.mp4",
      targetText: "",
      targetAssetUrl: undefined,
    };

    renderRow({
      segment,
      isDirty: false,
      onUploadImage: vi.fn(),
      onTreatAsVideo: vi.fn(),
    });

    expect(screen.getByText(/Upload/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Approve/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Draft/i })).not.toBeInTheDocument();
  });

  it("enables approve for video segments with a target asset", () => {
    const state = createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" });
    const segment = {
      ...state.segments!.find((item) => item.id === "seg-02")!,
      contentKind: "video_file" as const,
      sourceAssetUrl: "https://example.com/source.mp4",
      targetAssetUrl: "https://example.com/target.mp4",
      targetText: "",
    };

    renderRow({ segment, isDirty: false, onUploadImage: vi.fn() });

    expect(screen.getByRole("button", { name: /Approve/i })).toBeEnabled();
  });

  it.each([{ isSavingDraft: true }, { isTargetLoading: true }, { isImageBusy: true }] as const)(
    "disables approve during busy state %j",
    (busyState) => {
      renderRow(busyState);

      expect(screen.getByRole("button", { name: /Approve/i })).toBeDisabled();
    },
  );

  it("marks approve busy while approving", () => {
    renderRow({ isApproving: true });

    const approve = screen.getByRole("button", { name: /Approve/i });
    expect(approve).toHaveAttribute("aria-busy", "true");
    expect(approve).toHaveAttribute("aria-disabled", "true");
  });

  it("locks the focused row from the target toolbar", async () => {
    const user = userEvent.setup();
    const onToggleLocked = vi.fn();
    renderRow({ onToggleLocked });

    const lockButton = screen.getByRole("button", { name: "Lock string to prevent edits" });
    expect(lockButton).toHaveAttribute("aria-pressed", "false");

    await user.click(lockButton);

    expect(onToggleLocked).toHaveBeenCalledTimes(1);
  });

  it("shows a locked row read-only and offers unlock", async () => {
    const user = userEvent.setup();
    const onToggleLocked = vi.fn();
    const state = createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" });
    const segment = { ...state.segments!.find((item) => item.id === "seg-02")!, isLocked: true };

    renderRow({ segment, isDirty: false, onToggleLocked });

    expect(screen.getByText("This string is locked. Unlock it to edit.")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Approve/i })).not.toBeInTheDocument();

    const unlockButton = screen.getByRole("button", { name: "Unlock string to allow edits" });
    expect(unlockButton).toHaveAttribute("aria-pressed", "true");

    await user.click(unlockButton);

    expect(onToggleLocked).toHaveBeenCalledTimes(1);
  });

  it("shows a string outside the translator's task read-only, saying why", () => {
    const state = createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" });
    const segment = {
      ...state.segments!.find((item) => item.id === "seg-02")!,
      outsideTask: true,
    };

    renderRow({ segment, isDirty: false, onToggleLocked: vi.fn() });

    expect(
      screen.getByText("This string isn't in your job for this language, so you can only read it."),
    ).toBeInTheDocument();
    expect(screen.getByText("Not in your job")).toBeInTheDocument();
    expect(screen.queryByText("Locked")).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Approve/i })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Unlock string to allow edits" }),
    ).not.toBeInTheDocument();
  });

  it("holds back a string whose source text waits for review, and lets a reviewer approve it", async () => {
    const user = userEvent.setup();
    const approve = vi.fn(async () => undefined);
    const state = createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" });
    const segment = {
      ...state.segments!.find((item) => item.id === "seg-02")!,
      sourceReviewPending: true,
    };

    const { unmount } = renderRow({ segment, isDirty: false });
    expect(
      screen.getByText(
        "The source text waits for review. You can translate it once it's approved.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("Source to review")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    // Someone who may not approve source text is offered no button for it.
    expect(screen.queryByRole("button", { name: /Approve/i })).not.toBeInTheDocument();
    unmount();

    renderRow({ segment, isDirty: false }, (row) => (
      <ContentEditorSourceReviewContext.Provider value={{ isPending: false, approve }}>
        {row}
      </ContentEditorSourceReviewContext.Provider>
    ));
    await user.click(screen.getByRole("button", { name: "Approve source" }));
    expect(approve).toHaveBeenCalledWith(["seg-02"]);
  });

  it("hides the lock toggle when the user cannot edit", () => {
    renderRow({ canEdit: false, onToggleLocked: vi.fn() });

    expect(
      screen.queryByRole("button", { name: "Lock string to prevent edits" }),
    ).not.toBeInTheDocument();
  });
});

describe("ContentEditorSideBySideRow in Compact density", () => {
  it("says that a string waits for source review, open or closed, and approves it in one click", async () => {
    const user = userEvent.setup();
    const approve = vi.fn(async () => undefined);
    const state = createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" });
    const segment = {
      ...state.segments!.find((item) => item.id === "seg-02")!,
      targetText: "",
      sourceReviewPending: true,
    };
    const { unmount } = renderRow({
      segment,
      density: "compact",
      isDirty: false,
      isFocused: false,
    });
    expect(screen.getByRole("button", { name: "Source to review" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /The source text waits for review/ })).toBeVisible();
    expect(screen.queryByText("Click to translate")).not.toBeInTheDocument();
    unmount();

    renderRow({ segment, density: "compact", isDirty: false }, (row) => (
      <ContentEditorSourceReviewContext.Provider value={{ isPending: false, approve }}>
        {row}
      </ContentEditorSourceReviewContext.Provider>
    ));
    expect(screen.getByText(/The source text waits for review/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Approve source" }));
    expect(approve).toHaveBeenCalledWith(["seg-02"]);
  });

  it("says who locked an open string, and unlocks it there", async () => {
    const user = userEvent.setup();
    const onToggleLocked = vi.fn();
    const state = createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" });
    const segment = {
      ...state.segments!.find((item) => item.id === "seg-02")!,
      isLocked: true,
      lockedBy: { name: "Mai Tran", at: "2026-12-18T09:00:00.000Z" },
    };
    renderRow({
      segment,
      density: "compact",
      isDirty: false,
      onToggleLocked,
    });

    expect(screen.getByText(/Locked by Mai Tran on Dec 18/)).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Approve/i })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Unlock/ }));

    expect(onToggleLocked).toHaveBeenCalledTimes(1);
  });

  it("doesn't tell people without the Unlock button to unlock a string", () => {
    const state = createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" });
    const segment = { ...state.segments!.find((item) => item.id === "seg-02")!, isLocked: true };
    renderRow({ segment, density: "compact", isDirty: false, onToggleLocked: undefined });

    const reason = "This string is locked. An admin or localization manager can unlock it.";
    expect(screen.getByRole("img", { name: reason })).toBeInTheDocument();
    expect(screen.getByText(reason)).toBeInTheDocument();
    expect(screen.queryByText(/Unlock it to edit/)).not.toBeInTheDocument();
  });

  it("says on the padlock who locked a string", () => {
    const state = createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" });
    const segment = {
      ...state.segments!.find((item) => item.id === "seg-02")!,
      isLocked: true,
      lockedBy: { name: "Mai Tran", at: "2026-12-18T09:00:00.000Z" },
    };
    renderRow({ segment, density: "compact", isDirty: false, onToggleLocked: undefined });

    expect(screen.getByRole("img", { name: "Locked by Mai Tran on Dec 18" })).toBeInTheDocument();
  });

  it("keeps the unlock button for a locked plural message", () => {
    const state = createContentEditorWorkspaceState({ selectedSegmentId: "seg-06" });
    const segment = { ...state.segments!.find((item) => item.id === "seg-06")!, isLocked: true };
    renderRow({ segment, density: "compact", isDirty: false, onToggleLocked: vi.fn() });

    expect(screen.getAllByRole("button", { name: "Unlock string to allow edits" })).toHaveLength(1);
  });

  it("says why a string outside the translator's task is read-only", () => {
    const state = createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" });
    const segment = { ...state.segments!.find((item) => item.id === "seg-02")!, outsideTask: true };
    renderRow({ segment, density: "compact", isDirty: false, onToggleLocked: vi.fn() });

    expect(
      screen.getByRole("img", {
        name: "This string isn't in your job for this language, so you can only read it.",
      }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Unlock string to allow edits" }),
    ).not.toBeInTheDocument();
  });

  it("edits the focused row in its cell, with Approve and a menu at the end of the row", async () => {
    const user = userEvent.setup();
    const { container } = renderRow({ density: "compact" });

    // No action line or floating toolbar under the editor; what is left of the limit
    // and the character count stay, on one line.
    expect(container.querySelector('[data-slot="target-toolbar"]')).toBeNull();
    expect(container.querySelector('[data-slot="row-toolbar"]')).toBeNull();
    const meter = container.querySelector<HTMLElement>("[role='group'][data-state]");
    expect(meter?.textContent).toMatch(/^\d+ left\d+ \/ \d+$/);
    const actions = container.querySelector<HTMLElement>('[data-slot="cell-actions"]');
    expect(actions).not.toBeNull();
    expect(within(actions!).getByRole("button", { name: /Approve/i })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Approve/i })).toHaveLength(1);

    // Draft, copy and clear move into the string's menu.
    await user.click(within(actions!).getByRole("button", { name: "String actions" }));
    expect(await screen.findByRole("menuitem", { name: /Draft/i })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /Copy source/i })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /Clear target/i })).toBeInTheDocument();
  });

  it("drops the source cell footer and shows the status as a dot", () => {
    const { container } = renderRow({ density: "compact", isDirty: false, isFocused: false });

    expect(container.querySelector("[data-density='compact']")).not.toBeNull();
    // Tags and the key live in the Key details panel; the badge moves to the dot's tooltip.
    expect(screen.queryByText("high impact")).not.toBeInTheDocument();
    expect(screen.queryByText("Needs review")).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: /Needs review/i })).toBeInTheDocument();
  });

  it("says in the status dot's tooltip that the source changed after the translation", async () => {
    const user = userEvent.setup();
    const state = createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" });
    const segment = {
      ...state.segments!.find((item) => item.id === "seg-02")!,
      sourceOutdated: true,
    };
    renderRow({ density: "compact", segment, isDirty: false, isFocused: false });

    expect(screen.queryByText(/Source changed/)).not.toBeInTheDocument();
    await user.hover(screen.getByRole("img", { name: /Needs review/i }));

    expect(await screen.findByText("Needs review · Source changed")).toBeInTheDocument();
  });

  it("keeps the focused row's source to its text", () => {
    renderRow({ density: "compact", isDirty: false });

    expect(screen.queryByText("high impact")).not.toBeInTheDocument();
  });

  it("shows the focused row's QA issues as the row's status mark, not under the editor", () => {
    renderRow({
      density: "compact",
      formatChecks: [
        {
          id: "check-terminology",
          label: "Terminology consistency",
          status: "warn",
          message: "Ambiguous noun: review",
          category: "terminology",
        },
      ],
    });

    expect(screen.queryByText(/Ambiguous noun: review/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /1/ })).toHaveAttribute("data-status", "warn");
  });

  it("asks for a suggestion and uses it with one key", async () => {
    const user = userEvent.setup();
    const onUseAiSuggestion = vi.fn();
    const onGenerateAiRecommendation = vi.fn();
    const state = createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" });
    const props = {
      density: "compact" as const,
      canUseAiRecommendation: true,
      onUseAiSuggestion,
      onGenerateAiRecommendation,
    };
    const asked = renderRow({
      ...props,
      intelligence: { ...state.intelligence!, aiSuggestion: undefined },
    });
    await user.keyboard("{Alt>}0{/Alt}");
    expect(onGenerateAiRecommendation).toHaveBeenCalledTimes(1);
    asked.unmount();

    const { props: row } = renderRow({ ...props, intelligence: state.intelligence! });
    await user.keyboard("{Alt>}0{/Alt}");
    expect(screen.getByRole("group", { name: "AI suggestion" })).toBeInTheDocument();
    expect(onUseAiSuggestion).not.toHaveBeenCalled();
    await user.keyboard("{Alt>}0{/Alt}");
    expect(onUseAiSuggestion).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("group", { name: "AI suggestion" })).not.toBeInTheDocument();

    expect(screen.getByText("AI suggestion used")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(row.onTargetChange).toHaveBeenCalledWith(row.segment.targetText);
    expect(onGenerateAiRecommendation).toHaveBeenCalledTimes(1);
  });

  it("closes the suggestion with Escape and keeps it", async () => {
    const user = userEvent.setup();
    const state = createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" });
    renderRow({
      density: "compact",
      canUseAiRecommendation: true,
      intelligence: state.intelligence!,
      onUseAiSuggestion: vi.fn(),
      onGenerateAiRecommendation: vi.fn(),
    });

    await user.click(screen.getByRole("button", { name: "Show AI suggestion" }));
    screen.getByRole("textbox", { name: "Target translation" }).focus();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("group", { name: "AI suggestion" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show AI suggestion" })).toBeInTheDocument();
  });

  it("opens the QA panel from the row's QA mark", async () => {
    const user = userEvent.setup();
    const { workspace } = renderRow({
      density: "compact",
      formatChecks: [
        {
          id: "check-terminology",
          label: "Terminology consistency",
          status: "warn",
          message: "Ambiguous noun: review",
          category: "terminology",
        },
      ],
    });

    await user.click(screen.getByRole("button", { name: /Format & QA warning/i }));
    expect(workspace.ui.detailsTab).toBe("qa");
  });

  it("shows only copy and clear on a row that is not focused", () => {
    const { container } = renderRow({ density: "compact", isFocused: false });

    const toolbar = container.querySelector<HTMLElement>('[data-slot="row-toolbar"]');
    expect(toolbar).not.toBeNull();
    expect(within(toolbar!).getByRole("button", { name: /Copy source/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Approve/i })).not.toBeInTheDocument();
  });

  it("keeps the comfortable footer and no floating toolbar by default", () => {
    const { container } = renderRow({ isDirty: false });

    expect(container.querySelector('[data-slot="row-toolbar"]')).toBeNull();
    expect(screen.getByText("high impact")).toBeInTheDocument();
  });

  it("marks the text that One line per segment clips, and which row is open", () => {
    const { container, rerender, props, workspace } = renderRow({ isFocused: false });

    const row = container.querySelector("[data-segment-row]");
    expect(row).not.toHaveAttribute("data-focused");
    const texts = container.querySelectorAll('[data-slot="segment-text"]');
    expect(texts.length).toBeGreaterThanOrEqual(1);
    expect(texts[0]).toHaveTextContent(props.segment.sourceText);

    rerender(
      <ContentEditorWorkspaceContext.Provider value={workspace}>
        <ContentEditorWorkspaceSideBySideRow {...props} isFocused />
      </ContentEditorWorkspaceContext.Provider>,
    );

    expect(container.querySelector("[data-segment-row]")).toHaveAttribute("data-focused", "true");
  });

  it("shows the best TM match % pill when the Match column is on", () => {
    const { container } = renderRow({ showTmMatch: true, tmMatchPercent: 92 });

    const cell = container.querySelector('[data-slot="tm-match"]');
    expect(cell).not.toBeNull();
    expect(cell).toHaveTextContent("92%");
  });

  it("keeps the Match cell empty when a string has no TM match", () => {
    const { container } = renderRow({ showTmMatch: true });

    const cell = container.querySelector('[data-slot="tm-match"]');
    expect(cell).not.toBeNull();
    expect(cell).toHaveTextContent("");
  });

  it("omits the Match cell when the Match column is off", () => {
    const { container } = renderRow({ showTmMatch: false, tmMatchPercent: 100 });

    expect(container.querySelector('[data-slot="tm-match"]')).toBeNull();
  });

  it("opens how a string was translated from the AI mark under the match %", async () => {
    const user = userEvent.setup();
    const onShowHowTranslated = vi.fn();
    const { container } = renderRow({
      showTmMatch: true,
      tmMatchPercent: 92,
      aiMark: "check",
      onShowHowTranslated,
    });

    const cell = container.querySelector<HTMLElement>('[data-slot="tm-match"]')!;
    await user.click(
      within(cell).getByRole("button", {
        name: "AI, something to check. Show how it was translated",
      }),
    );

    expect(onShowHowTranslated).toHaveBeenCalledOnce();
  });
});
