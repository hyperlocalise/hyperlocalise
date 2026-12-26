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

import { act, fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { observable } from "mobx";
import { describe, expect, it, vi } from "vite-plus/test";

import { createContentEditorWorkspaceState } from "@/components/content-editor/shared/content-editor.fixture";
import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";
import type { ContentEditorSegmentStatus } from "@/packages/strings/describing-strings/string-types";
import type { ContentEditorEditorPanelProps } from "@/components/content-editor/editor/content-editor-editor-panel.types";

import { ContentEditorEditorPanel } from "./content-editor-editor-panel";

function renderEditorPanel(overrides: Partial<ContentEditorEditorPanelProps> = {}) {
  const state = createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" });
  const segment = state.segments!.find((item) => item.id === "seg-02")!;

  const props: ContentEditorEditorPanelProps = {
    segment,
    segmentPosition: 2,
    totalSegments: state.segments!.length,
    formatChecks: state.formatChecks,
    intelligence: state.intelligence,
    canApprove: true,
    canEditTranslations: true,
    canLookupContext: true,
    canUseAiRecommendation: true,
    onTargetChange: vi.fn(),
    onCopySource: vi.fn(),
    onClearTarget: vi.fn(),
    onUseAiSuggestion: vi.fn(),
    onApprove: vi.fn(),
    onAskQuestion: vi.fn(),
    onGenerateAiRecommendation: vi.fn(),
    onPrevious: vi.fn(),
    onNext: vi.fn(),
    hasPreviousSegment: true,
    hasNextSegment: true,
    ...overrides,
  };

  return {
    props,
    ...renderWithContentEditorProviders(<ContentEditorEditorPanel {...props} />),
  };
}

describe("ContentEditorEditorPanel UI", () => {
  it("disables approve while another action is in flight", () => {
    renderEditorPanel({ isApproving: true });

    expect(screen.getByRole("button", { name: /Approve/i })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("disables approve when the target string is empty", () => {
    renderEditorPanel({
      segment: {
        ...createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" }).segments!.find(
          (item) => item.id === "seg-02",
        )!,
        targetText: "",
      },
    });

    expect(screen.getByRole("button", { name: /Approve/i })).toBeDisabled();
  });

  it("shows save draft when draft saving is supported", async () => {
    const user = userEvent.setup();
    const onSaveDraft = vi.fn();

    renderEditorPanel({ onSaveDraft });

    await user.click(screen.getByRole("button", { name: /Save draft/i }));
    expect(onSaveDraft).toHaveBeenCalled();
  });

  it("lets someone who cannot approve save a draft, with the button and Mod+S", async () => {
    const user = userEvent.setup();
    const onSaveDraft = vi.fn();

    renderEditorPanel({ canApprove: false, onSaveDraft });

    expect(screen.getByRole("button", { name: /Approve/i })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: /Save draft/i }));
    expect(onSaveDraft).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document, { key: "s", code: "KeyS", ctrlKey: true });
    expect(onSaveDraft).toHaveBeenCalledTimes(2);
  });

  it("does not save a draft of blank text", async () => {
    const onSaveDraft = vi.fn();
    const segment = createContentEditorWorkspaceState({
      selectedSegmentId: "seg-02",
    }).segments!.find((item) => item.id === "seg-02")!;

    renderEditorPanel({
      canApprove: false,
      onSaveDraft,
      segment: { ...segment, targetText: "   " },
    });

    expect(screen.getByRole("button", { name: /Save draft/i })).toBeDisabled();
    fireEvent.keyDown(document, { key: "s", code: "KeyS", ctrlKey: true });
    expect(onSaveDraft).not.toHaveBeenCalled();
  });

  it("shows a translation and status that reach the store while the string stays open", () => {
    const state = createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" });
    const segment = state.segments!.find((item) => item.id === "seg-02")!;
    const store = observable({ targetText: "", status: "pending" as ContentEditorSegmentStatus });
    // As the workspace's own view: one object whose getters read the store.
    const view = Object.defineProperties(
      { ...segment },
      {
        targetText: { get: () => store.targetText },
        status: { get: () => store.status },
      },
    );
    renderEditorPanel({ segment: view });
    expect(screen.getByRole("button", { name: /Approve/i })).toBeDisabled();
    act(() => {
      store.targetText = "Votre panier";
      store.status = "reviewed";
    });
    expect(screen.getByRole("textbox", { name: /target/i })).toHaveTextContent("Votre panier");
    expect(screen.getByText("Approved")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Approve/i })).toBeEnabled();
  });

  it("offers Save draft once text is typed into a segment that keeps its identity", () => {
    const segment = createContentEditorWorkspaceState({
      selectedSegmentId: "seg-02",
    }).segments!.find((item) => item.id === "seg-02")!;
    // The workspace passes a cached view whose targetText reads the live draft.
    const view = { ...segment, targetText: "" };
    const { props, rerender } = renderEditorPanel({
      canApprove: false,
      onSaveDraft: vi.fn(),
      segment: view,
    });
    expect(screen.getByRole("button", { name: /Save draft/i })).toBeDisabled();

    view.targetText = "Bonjour";
    rerender(<ContentEditorEditorPanel {...props} />);

    expect(screen.getByRole("button", { name: /Save draft/i })).toBeEnabled();
  });

  it("surfaces comment post errors in the comments section", () => {
    renderEditorPanel({
      canAddComment: true,
      providerKind: "crowdin",
      commentPostError: "Couldn't post the comment.",
    });

    expect(screen.getByText("Couldn't post the comment.")).toBeInTheDocument();
  });

  it("opens the linked Issue Sheet from Crowdin comments section", async () => {
    const user = userEvent.setup();
    const onAddToIssueSheet = vi.fn();

    renderEditorPanel({
      canAddComment: true,
      providerKind: "crowdin",
      onAddToIssueSheet,
      segment: {
        ...createContentEditorWorkspaceState({ selectedSegmentId: "seg-02" }).segments!.find(
          (item) => item.id === "seg-02",
        )!,
        comments: [
          {
            id: "issue-open-1",
            type: "issue",
            status: "unresolved",
            text: "Needs clarification.",
            createdAt: "2026-06-11T14:30:00.000Z",
            locale: "ja-JP",
            author: "Reviewer",
          },
        ],
      },
    });

    const commentsSection = screen.getByText("Comments").closest("section");
    expect(commentsSection).not.toBeNull();

    await user.click(within(commentsSection!).getByRole("button", { name: "Manage queries" }));

    expect(onAddToIssueSheet).toHaveBeenCalledTimes(1);
  });

  it("does not show Issue tab for native projects", () => {
    renderEditorPanel({
      canAddComment: true,
      providerKind: null,
      onAddToIssueSheet: vi.fn(),
    });

    const commentsSection = screen.getByText("Comments").closest("section");
    expect(commentsSection).not.toBeNull();
    expect(within(commentsSection!).queryByRole("tab", { name: "Issue" })).toBeNull();
  });

  it("invokes navigation handlers from the action bar", async () => {
    const user = userEvent.setup();
    const onPrevious = vi.fn();
    const onNext = vi.fn();

    renderEditorPanel({ onPrevious, onNext });

    await user.click(screen.getByRole("button", { name: "Previous segment" }));
    await user.click(screen.getByRole("button", { name: "Next segment" }));

    expect(onPrevious).toHaveBeenCalled();
    expect(onNext).toHaveBeenCalled();
  });

  it("keeps approval available while context lookup is running", () => {
    renderEditorPanel({ isLookingUpContext: true });

    expect(screen.getByRole("button", { name: /Approve/i })).not.toBeDisabled();
  });

  it("renders format check failures for the active segment", () => {
    renderEditorPanel({
      formatChecks: [
        {
          id: "check-length",
          label: "Length on mobile",
          status: "fail",
          message: "Translation exceeds 80 characters.",
          category: "length",
        },
      ],
    });

    expect(screen.getByText("Length on mobile")).toBeInTheDocument();
    expect(screen.getByText("Translation exceeds 80 characters.")).toBeInTheDocument();
  });

  it("renders spelling warnings for the active segment", () => {
    renderEditorPanel({
      formatChecks: [
        {
          id: "spelling",
          label: "Spelling",
          status: "warn",
          message: "Possible misspelling: recieve.",
          category: "spelling",
          relatedTokens: ["recieve"],
        },
      ],
    });

    expect(screen.getByText("Spelling")).toBeInTheDocument();
    expect(screen.getByText("Possible misspelling: recieve.")).toBeInTheDocument();
    expect(screen.getByText("Check")).toBeInTheDocument();
  });

  it("shows the segment key above the source heading", () => {
    renderEditorPanel();

    expect(screen.getByText("dashboard.reviews.pending.card")).toBeInTheDocument();
  });
});

describe("ContentEditorEditorPanel MQM errors", () => {
  it("lets a reviewer mark an error on a translation with no finding", async () => {
    const user = userEvent.setup();
    const onMarkMqmError = vi.fn().mockResolvedValue(undefined);
    const { props } = renderEditorPanel({ formatChecks: [], onMarkMqmError });

    await user.click(screen.getByRole("button", { name: "Mark an error" }));
    const form = screen.getByRole("form", { name: "Mark an error in this translation" });
    const text = within(form).getByText(props.segment.targetText);
    const range = document.createRange();
    range.setStart(text.firstChild!, 0);
    range.setEnd(text.firstChild!, props.segment.targetText.split(" ")[0]!.length);
    document.getSelection()!.removeAllRanges();
    document.getSelection()!.addRange(range);
    fireEvent.mouseUp(text);
    await user.click(within(form).getByRole("radio", { name: /Major/ }));
    await user.click(within(form).getByRole("button", { name: /^Add error/ }));

    expect(onMarkMqmError).toHaveBeenCalledOnce();
    expect(onMarkMqmError.mock.calls[0]![0]).toMatchObject({
      dimension: "accuracy",
      severity: "major",
      spanStart: 0,
    });
    expect(screen.queryByRole("form", { name: "Mark an error in this translation" })).toBeNull();
  });

  it("keeps the form open when the error is refused", async () => {
    const user = userEvent.setup();
    const onMarkMqmError = vi.fn().mockRejectedValue(new Error("qa_segment_not_scanned"));
    renderEditorPanel({ onMarkMqmError });

    await user.click(screen.getByRole("button", { name: "Mark an error" }));
    await user.click(screen.getByRole("button", { name: /^Add error/ }));

    expect(onMarkMqmError).toHaveBeenCalledOnce();
    expect(screen.getByRole("form", { name: "Mark an error in this translation" })).toBeVisible();
  });

  it("does not offer marking errors without a reviewer, a saved translation, or with unsaved edits", () => {
    const segment = createContentEditorWorkspaceState({
      selectedSegmentId: "seg-02",
    }).segments!.find((item) => item.id === "seg-02")!;
    const onMarkMqmError = vi.fn();

    const { unmount } = renderEditorPanel();
    expect(screen.queryByRole("button", { name: "Mark an error" })).toBeNull();
    unmount();

    const empty = renderEditorPanel({ onMarkMqmError, segment: { ...segment, targetText: " " } });
    expect(screen.queryByRole("button", { name: "Mark an error" })).toBeNull();
    empty.unmount();

    renderEditorPanel({ onMarkMqmError, isTargetDirty: true });
    expect(screen.queryByRole("button", { name: "Mark an error" })).toBeNull();
  });

  it("fires copySource and clearTarget shortcuts while focused in a contenteditable textbox", () => {
    const onCopySource = vi.fn();
    const onClearTarget = vi.fn();
    renderEditorPanel({ onCopySource, onClearTarget });

    const textbox = screen.getByRole("textbox", { name: "Target translation" });
    textbox.focus();

    fireEvent.keyDown(textbox, { key: "v", code: "KeyV", ctrlKey: true, shiftKey: true });
    expect(onCopySource).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(textbox, {
      key: "Backspace",
      code: "Backspace",
      ctrlKey: true,
      shiftKey: true,
    });
    expect(onClearTarget).toHaveBeenCalledTimes(1);
  });
});
