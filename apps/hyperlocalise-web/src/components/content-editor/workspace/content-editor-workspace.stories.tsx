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

export const Default: Story = {
  args: {
    initialViewMode: "comfortable",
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

    await expect(canvas.getByText("Queue")).toBeInTheDocument();
    await expect(canvas.getByText("Translation Intelligence")).toBeInTheDocument();
    await expect(canvas.getByRole("separator", { name: "Resize queue panel" })).toBeInTheDocument();
    await expect(
      canvas.getByRole("separator", { name: "Resize translation intelligence panel" }),
    ).toBeInTheDocument();
    await expect(canvas.getByText("Translation memory")).toBeInTheDocument();
    await expect(
      canvas.getByText("Dashboard card showing how many reviews still need approval."),
    ).toBeInTheDocument();
    await expect(
      canvas.getByText(
        "“Review” refers to a human approval step for translated content, not a product rating.",
      ),
    ).toBeInTheDocument();
    await expect(
      canvas.getByText(
        "Cached repository context: this card is rendered in the dashboard overview after a project sync.",
      ),
    ).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: /Refresh context/ })).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Approve" })).toBeInTheDocument();
    await expect(canvasElement.querySelectorAll('[data-slot="kbd"]')).toHaveLength(10);
  },
};

/** The release-content-editor-docking-workspace flag on: the editor renders through the host. */
export const Docked: Story = {
  args: {
    ...Default.args,
    initialViewMode: "side-by-side",
    dockingWorkspaceEnabled: true,
  },
  // The first-run card is a modal; this story is about the workspace behind it.
  beforeEach: () => markContentEditorFirstRunSeen(),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByRole("region", { name: "Editor panels" })).toBeInTheDocument();
    await expect(canvas.getByRole("tab", { name: /Translation memory|TM/ })).toBeInTheDocument();
    // Reviewers and PMs keep QA checks and comments with the flag on.
    await expect(canvas.getByRole("tab", { name: "QA checks" })).toBeInTheDocument();
    await expect(canvas.getByRole("tab", { name: "Comments" })).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Collapse panel" })).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Layout options" })).toBeInTheDocument();
  },
};

export const EmptyQueue: Story = {
  args: {
    initialState: createContentEditorWorkspaceState({ segments: [], selectedSegmentId: "" }),
  },
};

export const MobileReview: Story = {
  parameters: {
    viewport: {
      defaultViewport: "mobile1",
    },
  },
  args: {
    initialState: createContentEditorWorkspaceState(),
    services: {
      validateFormat: mockValidateFormat,
      lookupSegmentContext: async () => "Found this string in the dashboard review card.",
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
    await userEvent.click(await canvas.findByRole("button", { name: /Find context/ }));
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
    initialViewMode: "comfortable",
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
    await expect(canvas.getByText("50 total · 32 reviewed")).toBeInTheDocument();
    await waitFor(() =>
      expect(canvas.getByText("Your review is ready for approval")).toBeInTheDocument(),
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
    initialViewMode: "comfortable",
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
    await expect(canvas.getByText("plural")).toBeInTheDocument();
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
    initialViewMode: "comfortable",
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
