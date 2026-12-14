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
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { ContentEditorWorkspaceContainer } from "./content-editor-workspace-container";
import { markContentEditorFirstRunSeen } from "./store/content-editor-guidance-store.fixture";
import {
  contentEditorIntelligenceFixture,
  contentEditorSegmentsFixture,
  createContentEditorWorkspaceState,
  mockValidateFormat,
} from "@/components/content-editor/shared/content-editor.fixture";
import type { ContentEditorFormatCheck } from "@/components/content-editor/shared/types";

const meta = {
  title: "CAT/Workspace",
  component: ContentEditorWorkspaceContainer,
  parameters: {
    layout: "fullscreen",
  },
  // The first-run card is a modal; these stories are about the workspace behind it.
  beforeEach: () => markContentEditorFirstRunSeen(),
  decorators: [
    (Story) => (
      <div className="h-svh bg-background text-foreground">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ContentEditorWorkspaceContainer>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The one-string editor on the Focus layout, which leaves this browser's saved layouts alone. */
export const Default: Story = {
  args: {
    layoutPreset: "focus",
    initialState: createContentEditorWorkspaceState({
      segmentIntelligence: {
        "seg-02": {
          ...contentEditorIntelligenceFixture,
          agentContext:
            "Cached repository context: this card is rendered in the dashboard overview after a project sync.",
        },
      },
    }),
    navigation: {
      onSelectSegment: fn(),
      onPreviousSegment: fn(),
      onNextSegment: fn(),
      onReviewInSequence: fn(),
    },
    editing: {
      onTargetChange: fn(),
      onUseAiSuggestion: fn(),
      onSetMaxLength: fn(),
    },
    review: {
      onApprove: fn(),
      onAskQuestion: fn(),
    },
    services: {
      validateFormat: mockValidateFormat,
      lookupSegmentContext: async (_segment, options) =>
        options?.forceRefresh
          ? "Refreshed repository context: the card lives in the dashboard review summary widget."
          : "Cached repository context: this card is rendered in the dashboard overview after a project sync.",
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // Focus: one string in the editor, with the tools open on the right.
    await expect(await canvas.findByRole("region", { name: "Editor panels" })).toBeInTheDocument();
    await expect(
      await canvas.findByRole("textbox", { name: "Target translation" }),
    ).toBeInTheDocument();
    await expect(canvas.getByRole("tab", { name: /Translation memory|TM/ })).toBeInTheDocument();
    await expect(
      canvas.getAllByText("Dashboard card showing how many reviews still need approval.").length,
    ).toBeGreaterThan(0);
    await expect(canvas.getByRole("button", { name: "Approve" })).toBeInTheDocument();
  },
};

/** The default layout for strings: the grid, with the tools docked beside it. */
export const Docked: Story = {
  args: {
    ...Default.args,
    layoutPreset: "sidebars",
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByRole("region", { name: "Editor panels" })).toBeInTheDocument();
    await expect(canvas.getByRole("tab", { name: /Translation memory|TM/ })).toBeInTheDocument();
    // Reviewers and PMs keep QA checks and comments.
    await expect(canvas.getByRole("tab", { name: /^QA checks\b/ })).toBeInTheDocument();
    await expect(canvas.getByRole("tab", { name: "Comments" })).toBeInTheDocument();
    await expect(canvas.getAllByRole("button", { name: "Collapse panel" }).length).toBeGreaterThan(
      0,
    );
    // The open panel's ⋯ menu (Move to, Collapse, Hide).
    await expect(canvas.getAllByRole("button", { name: / options$/ }).length).toBeGreaterThan(0);
  },
};

export const EmptyQueue: Story = {
  args: {
    initialState: createContentEditorWorkspaceState({ segments: [], selectedSegmentId: "" }),
  },
};

export const MobileReview: Story = {
  // The phone layout follows the viewport, which play functions can't resize.
  globals: { viewport: { value: "mobile1", isRotated: false } },
  args: {
    initialState: createContentEditorWorkspaceState(),
    services: {
      validateFormat: mockValidateFormat,
      lookupSegmentContext: async () => "Found this string in the dashboard review card.",
      // The AI suggestion, and its Use button, show only where the editor can generate one.
      generateAiRecommendation: async () => ({
        aiSuggestion: "Thẻ trên bảng điều khiển hiển thị số lượng đánh giá cần phê duyệt.",
        aiReasoning: "Matches the source meaning and dashboard tone.",
      }),
    },
    review: { onApprove: fn() },
    editing: { onUseAiSuggestion: fn(), onSetMaxLength: fn() },
  },
  play: async ({ args, canvasElement }) => {
    window.resizeTo(390, 844);
    window.dispatchEvent(new Event("resize"));

    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByRole("tab", { name: "Edit" })).toBeInTheDocument());
    await expect(canvas.getByRole("tab", { name: "Queue" })).toBeInTheDocument();
    await expect(canvas.getByRole("tab", { name: "AI" })).toBeInTheDocument();

    await userEvent.click(canvas.getByRole("tab", { name: "AI" }));
    // The AI tab looks up the string's context on its own.
    await expect(
      await canvas.findByText("Found this string in the dashboard review card."),
    ).toBeInTheDocument();

    await userEvent.click(canvas.getByRole("tab", { name: "Edit" }));
    await userEvent.click(canvas.getByRole("button", { name: "Use" }));
    await expect(args.editing?.onUseAiSuggestion).toHaveBeenCalled();

    await userEvent.click(canvas.getByRole("button", { name: "Approve" }));
    await expect(args.review?.onApprove).toHaveBeenCalled();

    await userEvent.click(canvas.getByRole("tab", { name: "Queue" }));
    await userEvent.click(canvas.getByText("dashboard.reviews.pending.card"));
    await expect(canvas.getByRole("tab", { name: "Edit" })).toHaveAttribute("data-active");
  },
};

export const MobileEmptyQueue: Story = {
  parameters: {
    viewport: {
      defaultViewport: "mobile1",
    },
  },
  args: {
    initialState: createContentEditorWorkspaceState({ segments: [], selectedSegmentId: "" }),
  },
  play: async ({ canvasElement }) => {
    window.resizeTo(390, 844);
    window.dispatchEvent(new Event("resize"));

    const canvas = within(canvasElement);

    await expect(canvas.getByText("No segments in queue.")).toBeInTheDocument();
  },
};

export const InteractiveReview: Story = {
  args: {
    layoutPreset: "focus",
    initialState: createContentEditorWorkspaceState(),
    services: { validateFormat: mockValidateFormat },
    review: { onApprove: fn() },
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const approveButton = canvas.getByRole("button", { name: "Approve" });
    const onApprove = args.review?.onApprove;
    if (!onApprove) {
      throw new Error("InteractiveReview requires an onApprove spy.");
    }

    const targetEditor = canvas.getByRole("textbox", { name: "Target translation" });
    await expect(targetEditor).toHaveTextContent(
      "Thẻ bảng điều khiển hiển thị số đánh giá còn cần phê duyệt.",
    );

    await userEvent.click(approveButton);
    await expect(onApprove).toHaveBeenCalled();
    await waitFor(() =>
      expect(canvas.getAllByText("Your review is ready for approval").length).toBeGreaterThan(0),
    );
    await waitFor(() =>
      expect(
        canvas.getByRole("textbox", { name: "Target translation" }).textContent?.trim(),
      ).not.toContain("Thẻ bảng điều khiển hiển thị số đánh giá còn cần phê duyệt."),
    );
  },
};

export const PluralIcuSegment: Story = {
  args: {
    layoutPreset: "focus",
    initialState: createContentEditorWorkspaceState({
      selectedSegmentId: "seg-06",
      formatChecks: [
        {
          id: "check-icu",
          label: "Placeholders & ICU",
          status: "pass",
          message: "Target keeps the required placeholders and ICU structure.",
          category: "icu",
          relatedTokens: ["{count, plural}"],
        } satisfies ContentEditorFormatCheck,
      ],
    }),
    services: { validateFormat: mockValidateFormat },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByText("ICU structure")).toBeInTheDocument();
    await expect(canvas.getAllByText("count").at(0)).toBeInTheDocument();
    await expect(canvas.getByText(/^·\s*plural$/)).toBeInTheDocument();
    await expect(canvas.getAllByText("one").at(0)).toBeInTheDocument();
    await expect(canvas.getAllByText("other").at(0)).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "{count, plural}" })).toBeInTheDocument();
  },
};

const placeholderSegments = contentEditorSegmentsFixture.map((segment) =>
  segment.id === "seg-13"
    ? {
        ...segment,
        targetText: "Bản dịch thiếu biến giữ chỗ.",
      }
    : segment,
);

export const MissingPlaceholderSegment: Story = {
  args: {
    layoutPreset: "focus",
    initialState: createContentEditorWorkspaceState({
      segments: placeholderSegments,
      selectedSegmentId: "seg-13",
      formatChecks: [
        {
          id: "check-format-missing-token",
          label: "Missing placeholders",
          status: "fail",
          message: "Target is missing {name} from the source string.",
          category: "placeholder",
          relatedTokens: ["{name}"],
        } satisfies ContentEditorFormatCheck,
      ],
    }),
    services: { validateFormat: mockValidateFormat },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByText("Required tokens")).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "{name}" })).toBeInTheDocument();
    await expect(canvas.getByText("Missing placeholders")).toBeInTheDocument();
    await expect(
      canvas.getByText("Target is missing {name} from the source string."),
    ).toBeInTheDocument();
  },
};
