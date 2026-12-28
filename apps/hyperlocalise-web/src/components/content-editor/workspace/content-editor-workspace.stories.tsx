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
import { useMemo, useState } from "react";
import { fn } from "storybook/test";
import { http, HttpResponse } from "msw";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import {
  ContentEditorStringQuestionsContext,
  type ContentEditorStringQuestions,
} from "@/components/content-editor/intelligence/content-editor-string-questions-context";
import { ContentEditorTaskScopeProvider } from "@/components/content-editor/shared/content-editor-task-scope-context";
import { writeContentEditorDensity } from "@/components/content-editor/workspace/content-editor-density";
import {
  issueSheetEmptyMswHandlers,
  issueSheetMswHandlers,
} from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/issue-sheet/_components/issue-sheet-msw-handlers";

import { ContentEditorWorkspaceContainer } from "./content-editor-workspace-container";
import { writeLastString } from "./last-string-storage";
import { markContentEditorFirstRunSeen } from "./store/content-editor-guidance-store.fixture";
import {
  contentEditorIntelligenceFixture,
  contentEditorSegmentsFixture,
  createContentEditorWorkspaceState,
  mockValidateFormat,
} from "@/components/content-editor/shared/content-editor.fixture";
import type { ContentEditorFormatCheck } from "@/packages/strings/describing-strings/string-types";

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
      <div className="flex h-svh flex-col bg-background text-foreground">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ContentEditorWorkspaceContainer>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Comfortable rows show a QA box under the translation, which Compact ones leave out. */
function showComfortableRows() {
  writeContentEditorDensity("comfortable");
  return () => writeContentEditorDensity("compact");
}

/** The default layout for strings: the grid, with the tools docked beside it. Leaves this browser's saved layouts alone. */
export const Default: Story = {
  args: {
    layoutPreset: "sidebars",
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

const reviewOfManager = {
  onApprove: fn(),
  onBulkApprove: fn(),
  onBulkHide: fn(),
  onBulkUnhide: fn(),
  onBulkLock: fn(),
  onBulkUnlock: fn(),
  onSetLocked: fn(),
  onEditKeyTags: fn(),
  onEditKeyLimits: fn(),
  onDeleteComments: fn(),
  onCreateKeyTask: fn(),
};

/** A right-click on a string opens what the person can do with it, and says its status. */
export const RightClickOnString: Story = {
  args: {
    layoutPreset: "sidebars",
    initialState: createContentEditorWorkspaceState(),
    services: { validateFormat: mockValidateFormat },
    review: reviewOfManager,
  },
  play: async ({ canvas, userEvent: user }) => {
    await user.pointer({
      keys: "[MouseRight]",
      target: await canvas.findByText(/ready for localization/),
    });
    const menu = await screen.findByRole("menu", { name: "String actions" });
    await waitFor(() =>
      expect(within(menu).getByRole("menuitem", { name: /^Approve Needs review/ })).toBeVisible(),
    );
    await user.click(within(menu).getByRole("menuitem", { name: "Hide string" }));
    await waitFor(() =>
      expect(reviewOfManager.onBulkHide).toHaveBeenCalledWith(["seg-06"], expect.anything()),
    );
  },
};

/** The button of the open string offers the same to people who manage strings. */
export const ManageFromTheButton: Story = {
  args: RightClickOnString.args,
  play: async ({ canvas, userEvent: user }) => {
    await user.click(await canvas.findByRole("button", { name: "String actions" }));
    await user.click(await screen.findByRole("menuitem", { name: "Labels…" }));
    await expect(reviewOfManager.onEditKeyTags).toHaveBeenCalledWith(
      ["seg-02"],
      expect.any(Function),
    );
  },
};

/** Right-clicking a ticked string sets one character limit on all of them. */
export const LimitForSeveralStrings: Story = {
  args: RightClickOnString.args,
  play: async ({ canvas, userEvent: user }) => {
    await user.click(await canvas.findByRole("button", { name: "Select" }));
    await user.click(await canvas.findByRole("button", { name: /^Select all loaded/ }));
    await user.pointer({
      keys: "[MouseRight]",
      target: await canvas.findByText(/ready for localization/),
    });
    await user.click(await screen.findByRole("menuitem", { name: /^Character limit…/ }));
    await waitFor(() => expect(reviewOfManager.onEditKeyLimits).toHaveBeenCalled());
    const [ids] = reviewOfManager.onEditKeyLimits.mock.lastCall!;
    await expect(ids.length).toBeGreaterThan(1);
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
    await expect(canvas.getByRole("tab", { name: "Edit" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  },
};

export const MobileEmptyQueue: Story = {
  globals: { viewport: { value: "mobile1", isRotated: false } },
  args: {
    initialState: createContentEditorWorkspaceState({ segments: [], selectedSegmentId: "" }),
  },
  play: async ({ canvasElement }) => {
    window.resizeTo(390, 844);
    window.dispatchEvent(new Event("resize"));

    const canvas = within(canvasElement);

    await expect(canvas.getByText("No strings in queue.")).toBeInTheDocument();
  },
};

export const InteractiveReview: Story = {
  args: {
    layoutPreset: "sidebars",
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
  beforeEach: showComfortableRows,
  args: {
    layoutPreset: "sidebars",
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

    await expect(await canvas.findByText("ICU structure")).toBeInTheDocument();
    await expect((await canvas.findAllByText("count")).at(0)).toBeInTheDocument();
    await expect(await canvas.findByText(/^·\s*plural$/)).toBeInTheDocument();
    await expect((await canvas.findAllByText("one")).at(0)).toBeInTheDocument();
    await expect((await canvas.findAllByText("other")).at(0)).toBeInTheDocument();
    await expect(
      await canvas.findByRole("button", { name: "{count, plural}" }),
    ).toBeInTheDocument();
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
  beforeEach: showComfortableRows,
  args: {
    layoutPreset: "sidebars",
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

    await expect(await canvas.findByText("Required tokens")).toBeInTheDocument();
    await expect(await canvas.findByRole("button", { name: "{name}" })).toBeInTheDocument();
    await expect(await canvas.findByText("Missing placeholders")).toBeInTheDocument();
    await expect(
      await canvas.findByText("Target is missing {name} from the source string"),
    ).toBeInTheDocument();
  },
};

const ISSUE_SHEET_PATH = "*/v1/orgs/:organizationSlug/projects/:projectId/issue-sheet";

/** Keeps the queries people create, so the panel sees them when it reads the list again. */
function askQuestionHandlers() {
  const created: unknown[] = [];
  return [
    http.get(ISSUE_SHEET_PATH, () =>
      HttpResponse.json({ issues: created, total: created.length, columns: [] }),
    ),
    http.post(ISSUE_SHEET_PATH, async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>;
      const issue = {
        ...body,
        id: "issue-1",
        identifier: "ACME-1",
        status: "open",
        assignee: null,
        assigneeUserId: null,
        updatedAt: "2026-12-24T00:00:00.000Z",
      };
      created.push(issue);
      return HttpResponse.json({ issue }, { status: 201 });
    }),
    ...issueSheetMswHandlers,
    ...issueSheetEmptyMswHandlers,
  ];
}

const VENDOR_QUERIES: ContentEditorStringQuestions = {
  scope: ["workspace-story"],
  load: async () => ({
    canAsk: true,
    questions: [
      {
        id: "query-2",
        identifier: "WEB-42",
        text: "Is this card only for managers?",
        status: "open",
        createdAt: new Date(Date.now() - 12 * 60_000).toISOString(),
        answers: [],
      },
      {
        id: "query-1",
        identifier: "WEB-38",
        text: "Does “reviews” mean ratings or approvals?",
        status: "in_progress",
        createdAt: new Date(Date.now() - 26 * 3_600_000).toISOString(),
        answers: [
          {
            id: "answer-1",
            author: "Sofia Marino",
            fromAgent: false,
            text: "Approvals. These are translations waiting for a reviewer.",
            createdAt: new Date(Date.now() - 3 * 3_600_000).toISOString(),
          },
        ],
      },
    ],
  }),
  ask: async () => Promise.reject(new Error("not used in this story")),
};

/** A string that nothing explains: ask the team from Key details, then find the open query there. */
export const AskQuestionFromKeyDetails: Story = {
  args: {
    lazySegment: {
      organizationSlug: "acme",
      projectId: "project",
      sourcePath: "src/locales/en-US.json",
      targetLocale: "vi",
      contentEditorFile: undefined,
      enabled: false,
    },
    nativeIssuesEnabled: true,
    layoutPreset: "sidebars",
    initialState: createContentEditorWorkspaceState({
      segmentIntelligence: {
        "seg-02": {
          ...contentEditorIntelligenceFixture,
          productMeaning: undefined,
          agentContext: undefined,
        },
      },
    }),
    services: { validateFormat: mockValidateFormat },
  },
  parameters: {
    nextjs: { appDirectory: true },
    msw: { handlers: askQuestionHandlers() },
  },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("tab", { name: "Key details" }));
    await userEvent.click(await canvas.findByRole("button", { name: "New query" }));

    const dialog = await screen.findByRole("dialog", { name: "New query" });
    // The Queries panel stays closed behind it.
    await expect(screen.queryByRole("heading", { name: "Queries" })).not.toBeInTheDocument();
    const create = await within(dialog).findByRole("button", { name: "Create query" });
    await waitFor(() => expect(create).toBeEnabled());
    await userEvent.click(create);

    await userEvent.click(await canvas.findByRole("button", { name: "1 open query" }));
    await expect(await screen.findByRole("heading", { name: "Queries" })).toBeInTheDocument();
  },
};

/**
 * A vendor's own queries beside the string, in the side by side grid with condensed rows. Queries
 * itself is closed to them.
 */
export const VendorQueriesInKeyDetails: Story = {
  args: {
    layoutPreset: "sidebars",
    initialState: createContentEditorWorkspaceState({
      segmentIntelligence: {
        "seg-02": {
          ...contentEditorIntelligenceFixture,
          productMeaning: undefined,
          agentContext: undefined,
        },
      },
    }),
    services: { validateFormat: mockValidateFormat },
  },
  decorators: [
    (Story) => (
      <ContentEditorTaskScopeProvider value={{ taskScoped: true }}>
        <ContentEditorStringQuestionsContext.Provider value={VENDOR_QUERIES}>
          <Story />
        </ContentEditorStringQuestionsContext.Provider>
      </ContentEditorTaskScopeProvider>
    ),
  ],
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("tab", { name: "Key details" }));
    await expect(await canvas.findByText("Waiting for an answer")).toBeInTheDocument();
    await expect(canvas.getByText("Answered")).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "New query" })).toBeEnabled();
  },
};

const LONG_FILE_ROWS = 200;
const LONG_FILE_PAGE = 50;
const LAST_STRING_ROW = 119;
const LAST_STRING_STORY_KEY = "content-editor-last-string:story";

/** The first rows of a long file, as the queue holds them after some pages. */
function longFileState(rows: number) {
  return createContentEditorWorkspaceState({
    selectedSegmentId: "long-0",
    segments: Array.from({ length: rows }, (_, index) => ({
      ...contentEditorSegmentsFixture[0],
      id: `long-${index}`,
      index: index + 1,
      key: `settings.row.${index + 1}`,
      sourceText: `Setting number ${index + 1}`,
    })),
  });
}

function LongFileEditor() {
  const [rows, setRows] = useState(LONG_FILE_PAGE);
  const [isReading, setIsReading] = useState(false);
  const state = useMemo(() => longFileState(rows), [rows]);
  const loadMoreRows = () => {
    if (isReading || rows >= LONG_FILE_ROWS) return false;
    setIsReading(true);
    setTimeout(() => {
      setRows((current) => current + LONG_FILE_PAGE);
      setIsReading(false);
    }, 50);
    return true;
  };
  return (
    <ContentEditorWorkspaceContainer
      layoutPreset="sidebars"
      initialState={state}
      queueSnapshot={state}
      hasMoreQueue={rows < LONG_FILE_ROWS}
      isQueueFetchingPage={isReading}
      onLoadMoreQueue={loadMoreRows}
      lastString={{
        storageKey: LAST_STRING_STORY_KEY,
        place: "settings.json",
        list: "all",
        opensLink: false,
        isOpeningLink: false,
        isListReady: !isReading,
        hasMoreRows: rows < LONG_FILE_ROWS,
        loadMoreRows,
      }}
    />
  );
}

/** A file opens on the string that was open last in it, also when it is some pages down. */
export const OpensOnTheLastString: Story = {
  parameters: {
    a11y: {
      // Translations of later pages never arrive here, and a row still loading has no text to name it.
      config: { rules: [{ id: "button-name", enabled: false }] },
    },
  },
  args: { initialState: createContentEditorWorkspaceState() },
  beforeEach: () => {
    writeLastString(LAST_STRING_STORY_KEY, {
      place: "settings.json",
      segmentId: `long-${LAST_STRING_ROW}`,
      list: "all",
      row: LAST_STRING_ROW,
    });
    return () => window.localStorage.removeItem(LAST_STRING_STORY_KEY);
  },
  render: () => <LongFileEditor />,
  play: async ({ canvasElement }) => {
    const openRow = () =>
      canvasElement.querySelector<HTMLElement>("[data-segment-row][data-focused]");
    await waitFor(
      () => expect(openRow()).toHaveTextContent(`Setting number ${LAST_STRING_ROW + 1}`),
      { timeout: 5_000 },
    );
    // In the list's view, not only among the rows drawn just outside it.
    await waitFor(() => {
      const row = openRow()!;
      const { left, top, height } = row.getBoundingClientRect();
      void expect(row.contains(document.elementFromPoint(left + 40, top + height / 2))).toBe(true);
    });
  },
};
