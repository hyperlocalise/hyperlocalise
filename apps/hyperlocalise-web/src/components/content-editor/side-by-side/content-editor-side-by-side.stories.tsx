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
import {
  ContentEditorCommentThreadsProvider,
  type ContentEditorCommentThreads,
} from "@/packages/content-editor/commenting-on-strings/comment-threads-context";
import { MentionReaderProvider } from "@/packages/documents/editing-markdown/mention-reader";
import type { ContentEditorSegmentComment } from "@/packages/strings/describing-strings/string-types";
import { useState } from "react";
import type { Decorator, Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";

import { AppShellSessionProvider } from "@/components/app-shell/store/app-shell-session-context";
import type { ContentEditorLiveSync } from "@/components/content-editor/project-file/live-sync/content-editor-live-sync";
import { ContentEditorLiveSyncProvider } from "@/components/content-editor/project-file/live-sync/content-editor-live-sync-context";
import { ContentEditorEditsStore } from "@/components/content-editor/project-file/live-sync/content-editor-edits-store";
import { ContentEditorPresenceStore } from "@/packages/content-editor/working-together/presence-store";
import { segmentKeyText } from "@/packages/strings/describing-strings/string-key-text.story-helpers";
import type {
  ContentEditorNearbyStrings,
  ContentEditorStringScreenshots,
} from "@/components/content-editor/shared/dependencies";
import { Box } from "@/components/ui/layout/box";
import { ContentEditorWorkspaceContainer } from "@/components/content-editor/workspace/content-editor-workspace-container";
import {
  contentEditorIntelligenceFixture,
  createContentEditorWorkspaceState,
  mockValidateFormat,
} from "@/components/content-editor/shared/content-editor.fixture";
import { stringScreenshotsFixture } from "@/packages/content-editor/previewing-strings/string-screenshot.fixture";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";
import { toQueueSegment } from "@/components/content-editor/workspace/store/content-editor-segment-view";
import { markContentEditorFirstRunSeen } from "@/components/content-editor/workspace/store/content-editor-guidance-store.fixture";
import {
  CONTENT_EDITOR_NEARBY_STRINGS_STORAGE_KEY,
  CONTENT_EDITOR_SCREENSHOT_COLUMN_STORAGE_KEY,
  CONTENT_EDITOR_SEGMENT_NUMBERS_STORAGE_KEY,
  DEFAULT_CONTENT_EDITOR_DENSITY,
  writeContentEditorDensity,
  writeContentEditorSegmentNumbers,
} from "@/components/content-editor/workspace/content-editor-density";
import { type ContentEditorDensity } from "@/packages/content-editor/browsing-strings/row-density";

const meta = {
  title: "CAT/Side by side",
  component: ContentEditorWorkspaceContainer,
  parameters: {
    // Drawn at the width of a computer.
    phone: { disable: true },
    layout: "fullscreen",
  },
  // The first-run card is a modal; these stories are about the workspace behind it.
  beforeEach: () => {
    markContentEditorFirstRunSeen();
    window.localStorage.removeItem(CONTENT_EDITOR_SCREENSHOT_COLUMN_STORAGE_KEY);
    window.localStorage.removeItem(CONTENT_EDITOR_NEARBY_STRINGS_STORAGE_KEY);
  },
  decorators: [
    (Story) => {
      writeContentEditorDensity("comfortable");
      // The # column follows the density unless a story picks.
      window.localStorage.removeItem(CONTENT_EDITOR_SEGMENT_NUMBERS_STORAGE_KEY);
      return (
        <div className="h-svh min-w-[1400px] bg-background text-foreground">
          <Story />
        </div>
      );
    },
  ],
} satisfies Meta<typeof ContentEditorWorkspaceContainer>;

export default meta;
type Story = StoryObj<typeof meta>;

const treatAsImageSegment: ContentEditorSegment = {
  id: "seg-image-url",
  index: 3,
  key: "assets.dashboard.hero",
  sourceText: "https://placehold.co/640x360/png",
  targetText: "",
  sourceLocale: "en-US",
  targetLocale: "vi",
  status: "pending",
  contextLabel: "Hero image URL",
  tags: ["image", "url"],
  looksLikeImageUrl: true,
};

function createSideBySideState() {
  const base = createContentEditorWorkspaceState({
    segmentIntelligence: {
      "seg-02": {
        ...contentEditorIntelligenceFixture,
        agentContext:
          "Cached repository context: this card is rendered in the dashboard overview after a project sync.",
      },
    },
  });
  const segments = [...(base.segments ?? [])].map((segment) =>
    segment.id === "seg-02"
      ? {
          ...segment,
          comments: [
            {
              id: "comment-1",
              type: "comment" as const,
              status: null,
              text: "Keep this card short on mobile.",
              createdAt: "2026-06-10T09:15:00.000Z",
              locale: "vi",
              author: "Alex Reviewer",
            },
            {
              id: "comment-2",
              type: "comment" as const,
              status: null,
              text: "“Review” means approval, not a rating.",
              createdAt: "2026-06-11T14:30:00.000Z",
              locale: "vi",
              author: "Mina Translator",
            },
          ],
        }
      : segment,
  );
  const insertAt = Math.max(segments.findIndex((segment) => segment.id === "seg-02") + 1, 0);
  segments.splice(insertAt, 0, treatAsImageSegment);
  const indexedSegments = segments.map((segment, index) => ({
    ...segment,
    index: index + 1,
  }));

  return {
    ...base,
    segments: indexedSegments,
    queueSegments: indexedSegments.map(toQueueSegment),
    formatChecks: [],
    segmentFormatChecks: {},
  };
}

async function delayedMockValidateFormat(
  ...args: Parameters<typeof mockValidateFormat>
): ReturnType<typeof mockValidateFormat> {
  const delayMs = 350 + Math.floor(Math.random() * 650);
  await new Promise((resolve) => {
    setTimeout(resolve, delayMs);
  });
  return mockValidateFormat(...args);
}

const sideBySideArgs = {
  // The grid, with the tools docked beside it, whatever this browser saved.
  layoutPreset: "sidebars",
  initialState: createSideBySideState(),
  navigation: {
    onSelectSegment: fn(),
    onPreviousSegment: fn(),
    onNextSegment: fn(),
    onReviewInSequence: fn(),
  },
  editing: {
    onTargetChange: fn(),
    onUseAiSuggestion: fn(),
    onTreatAsImage: fn(),
    onTreatAsVideo: fn(),
    onSetMaxLength: fn(),
  },
  review: {
    onApprove: fn(),
    onSaveDraft: fn(),
    onAskQuestion: fn(),
    onAddToIssueSheet: fn(),
  },
  services: {
    validateFormat: delayedMockValidateFormat,
    lookupSegmentContext: async () =>
      "Cached repository context: this card is rendered in the dashboard overview after a project sync.",
    generateAiRecommendation: async () => ({
      aiSuggestion: "Thẻ trên bảng điều khiển hiển thị số lượng đánh giá cần phê duyệt.",
      aiReasoning: "Matches the source meaning and dashboard tone.",
    }),
  },
} satisfies Story["args"];

/** What people see until they pick a row size: Compact rows. */
export const Default: Story = {
  args: sideBySideArgs,
  decorators: [
    (Story) => {
      writeContentEditorDensity(DEFAULT_CONTENT_EDITOR_DENSITY);
      return <Story />;
    },
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByText("Source")).toBeInTheDocument();
    await expect(await canvas.findByText("Translation")).toBeInTheDocument();
    await expect(await canvas.findByText("en-US")).toBeInTheDocument();
    await expect(await canvas.findByText("vi")).toBeInTheDocument();
    await expect(canvas.queryByText("Key & context")).not.toBeInTheDocument();
    await expect(await canvas.findByRole("region", { name: "Editor panels" })).toBeInTheDocument();
    await expect(
      await canvas.findByText(segmentKeyText("dashboard.reviews.pending.card")),
    ).toBeInTheDocument();
    await expect(
      await canvas.findByRole("textbox", { name: "Target translation" }),
    ).toBeInTheDocument();
    // The focused row's actions (the row and its toolbar can both show them).
    await expect(
      (await canvas.findAllByRole("button", { name: /Copy source/i })).length,
    ).toBeGreaterThan(0);
    await expect(
      (await canvas.findAllByRole("button", { name: /Clear target/i })).length,
    ).toBeGreaterThan(0);
    // The tools dock beside the grid: TM open, the rest in the right rail.
    await expect(await canvas.findByRole("tab", { name: /^Comments\b/ })).toBeInTheDocument();
    await expect(await canvas.findByRole("tab", { name: /^QA checks\b/ })).toBeInTheDocument();

    const imageKey = await canvas.findByText(segmentKeyText("assets.dashboard.hero"));
    const imageRow = imageKey.closest("[data-segment-row]");
    await expect(imageRow).not.toBeNull();
    await userEvent.click(
      within(imageRow as HTMLElement).getByRole("button", { name: /Click to translate/i }),
    );
    await waitFor(() =>
      expect(canvas.getByRole("button", { name: /Treat as image/i })).toBeInTheDocument(),
    );
    await expect(await canvas.findByText("https://placehold.co/640x360/png")).toBeInTheDocument();
  },
};

const MINA = "11111111-1111-4111-8111-111111111111";

const threadComments: ContentEditorSegmentComment[] = [
  {
    id: "fit",
    type: "comment",
    status: null,
    text: `Too long for the card on phones. [@Mina Chen](mention:user:${MINA}) can it be shorter?`,
    createdAt: "2026-06-10T09:15:00.000Z",
    locale: "vi",
    author: "Alex Moreau",
    authorUserId: "alex",
  },
  {
    id: "fit-reply",
    type: "comment",
    status: null,
    text: "Shorter now. [@Everyone](mention:everyone) please use the same words in the app.",
    createdAt: "2026-06-10T10:20:00.000Z",
    locale: "vi",
    author: "Mina Chen",
    authorUserId: MINA,
    parentId: "fit",
    canEdit: true,
    canDelete: true,
    editedAt: "2026-06-10T10:22:00.000Z",
  },
  {
    id: "meaning",
    type: "comment",
    status: null,
    text: "Is “review” an approval or a rating?",
    createdAt: "2026-06-09T14:30:00.000Z",
    locale: "vi",
    author: "Mina Chen",
    authorUserId: MINA,
    resolvedAt: "2026-06-09T16:00:00.000Z",
    resolvedBy: "Alex Moreau",
  },
];

const commentThreads: ContentEditorCommentThreads = {
  writer: { userId: MINA, name: "Mina Chen" },
  mentions: { search: async () => ({ users: [], issues: [] }) },
  imagesFor: () => ({ upload: async () => ({ url: "/images/claude.png" }) }),
  following: { list: async () => [], set: async () => {} },
  changing: { edit: async () => {}, delete: async (_segment, _comment, onDeleted) => onDeleted() },
  onReopenComment: async () => {},
  canResolve: () => true,
};

/** The comments of the open string beside the grid, in threads as projects of our own have them. */
export const CommentsPanel: Story = {
  args: {
    ...sideBySideArgs,
    initialState: {
      ...sideBySideArgs.initialState,
      fileContext: { ...sideBySideArgs.initialState.fileContext, canAddComments: true },
      segments: sideBySideArgs.initialState.segments.map((segment) =>
        segment.id === "seg-02" ? { ...segment, comments: threadComments } : segment,
      ),
    },
    review: { ...sideBySideArgs.review, onAddComment: fn(), onResolveComment: fn() },
  },
  decorators: [
    (Story) => {
      writeContentEditorDensity(DEFAULT_CONTENT_EDITOR_DENSITY);
      return (
        <MentionReaderProvider userId={MINA}>
          <ContentEditorCommentThreadsProvider value={commentThreads}>
            <Story />
          </ContentEditorCommentThreadsProvider>
        </MentionReaderProvider>
      );
    },
  ],
  play: async ({ canvas, userEvent: user }) => {
    await user.click(await canvas.findByRole("tab", { name: /^Comments\b/ }));
    await expect(await canvas.findByRole("button", { name: "Reply…" })).toBeVisible();
    await expect(canvas.getByRole("button", { name: /Resolved by Alex Moreau/ })).toBeVisible();
  },
};

/**
 * A translator's first visit: four things to try, above the strings. Each ticks once it has
 * really happened, and the layout question no longer opens.
 */
export const FirstVisit: Story = {
  args: {
    ...sideBySideArgs,
    initialState: {
      ...sideBySideArgs.initialState,
      fileContext: { ...sideBySideArgs.initialState.fileContext, canAddComments: true },
    },
    nativeIssuesEnabled: true,
  },
  beforeEach: () => window.localStorage.clear(),
  decorators: [
    (Story) => {
      writeContentEditorDensity(DEFAULT_CONTENT_EDITOR_DENSITY);
      return (
        <AppShellSessionProvider
          canDeleteQueries={false}
          currentUser={{ name: "Mina Tran", email: "mina@example.com", avatarUrl: null }}
        >
          <Box display="flex" flexDirection="column" height="full">
            <Story />
          </Box>
        </AppShellSessionProvider>
      );
    },
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const bar = within(await canvas.findByRole("region", { name: "Your first strings" }));
    await expect(bar.getByRole("status")).toHaveTextContent("0 of 4");
    await expect(
      within(canvasElement.ownerDocument.body).queryByRole("dialog"),
    ).not.toBeInTheDocument();

    // The panel's own button, beside the best match.
    const [useMatch] = await canvas.findAllByRole("button", { name: "Use" });
    await userEvent.click(useMatch!);
    await waitFor(() => expect(bar.getByRole("status")).toHaveTextContent("1 of 4"));
  },
};

function sideBySideRows(canvasElement: HTMLElement) {
  return Array.from(canvasElement.querySelectorAll<HTMLElement>("[data-index] [data-segment-row]"));
}

export const ComfortableDensity: Story = {
  args: sideBySideArgs,
  // Keep the grid narrow enough for status to sit above the two text cells.
  decorators: [
    (Story) => (
      <div className="h-full w-[1100px]">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(sideBySideRows(canvasElement).length).toBeGreaterThan(1));

    const rows = sideBySideRows(canvasElement);
    await expect(rows.every((row) => row.dataset.density === "comfortable")).toBe(true);
    const focused = rows.find((row) => row.dataset.focused === "true")!;
    const cells = Array.from(focused.children);
    const source = cells.find((cell) => getComputedStyle(cell).gridArea === "source")!;
    const target = cells.find((cell) => getComputedStyle(cell).gridArea === "target")!;
    await expect(source.getBoundingClientRect().top).toBe(target.getBoundingClientRect().top);
    // Comfortable keeps the per-cell footer with the key and has no floating toolbar.
    await expect(
      await canvas.findByText(segmentKeyText("dashboard.reviews.pending.card")),
    ).toBeInTheDocument();
    await expect(canvasElement.querySelector('[data-slot="row-toolbar"]')).toBeNull();
    await expect(
      (await canvas.findAllByRole("button", { name: /AI suggestion/i })).length,
    ).toBeGreaterThan(0);
  },
};

export const CompactDensity: Story = {
  args: sideBySideArgs,
  decorators: [
    (Story) => {
      writeContentEditorDensity("compact");
      return (
        <div className="h-svh min-w-[1400px] bg-background text-foreground">
          <Story />
        </div>
      );
    },
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(sideBySideRows(canvasElement).length).toBeGreaterThan(1));

    const rows = sideBySideRows(canvasElement);
    await expect(rows.every((row) => row.dataset.density === "compact")).toBe(true);
    // A one-line string and its key fit in about 51px.
    const shortestRow = Math.min(...rows.map((row) => row.getBoundingClientRect().height));
    await expect(shortestRow).toBeLessThanOrEqual(52);

    // The focused row floats one toolbar; its buttons keep a 24px target.
    const toolbar = canvasElement.querySelector<HTMLElement>('[data-slot="row-toolbar"]');
    await expect(toolbar).not.toBeNull();
    const copyButton = within(toolbar as HTMLElement).getByRole("button", {
      name: /Copy source/i,
    });
    await expect(copyButton.getBoundingClientRect().height).toBeGreaterThanOrEqual(24);
    await expect(copyButton.getBoundingClientRect().width).toBeGreaterThanOrEqual(24);

    // The key stays under the source text, so a row is as tall before and after it is opened.
    await expect(
      canvas.getByText(segmentKeyText("dashboard.reviews.pending.card")),
    ).toBeInTheDocument();
    await expect(
      await canvas.findByRole("textbox", { name: "Target translation" }),
    ).toBeInTheDocument();
  },
};

/** Where the first row ends, and the row under it starts. */
function rowPlace(canvasElement: HTMLElement) {
  const [first, second] = sideBySideRows(canvasElement);
  return {
    height: first.getBoundingClientRect().height,
    nextRowTop: second.getBoundingClientRect().top,
  };
}

const ROW_WITH_QA_ISSUE = "seg-01";

function createQaIssueState() {
  const state = createSideBySideState();
  const segments = state.segments.map((segment) =>
    // Too long, so its check fails once the string is open.
    segment.id === ROW_WITH_QA_ISSUE ? { ...segment, maxLength: 10 } : segment,
  );
  return { ...state, segments, queueSegments: segments.map(toQueueSegment) };
}

/** Every string is on the same screenshot. It arrives when the story says so. */
let screenshotsShown = Promise.withResolvers<void>();
const stringScreenshots: ContentEditorStringScreenshots = {
  scope: ["story"],
  load: async (externalStringIds) => {
    await screenshotsShown.promise;
    const { id, name, imageUrl, marker, count } = stringScreenshotsFixture.pay;
    return {
      screenshots: [{ id, name, imageUrl }],
      strings: externalStringIds.map((externalStringId) => ({
        externalStringId,
        screenshotId: id,
        marker,
        count,
      })),
    };
  },
};

/**
 * Nothing extra makes a Compact row taller or moves the rows under it (DESIGN.md, Spacing & layout).
 * Something new that a row can show gets a step here.
 */
export const CompactKeepsRowHeight: Story = {
  args: { ...sideBySideArgs, initialState: createQaIssueState() },
  decorators: CompactDensity.decorators,
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(sideBySideRows(canvasElement).length).toBeGreaterThan(1));
    // The list redraws its rows, so each look finds them again.
    const row = () => sideBySideRows(canvasElement)[0];
    const place = () => rowPlace(canvasElement);
    const closed = place();
    await expect(row().dataset.focused).toBeUndefined();
    await expect(closed.height).toBeLessThanOrEqual(52);

    await step("Open the string", async () => {
      await userEvent.click(within(row()).getByText(/^Các đánh/));
      await waitFor(() => expect(row().dataset.focused).toBe("true"));
      await within(row()).findByRole("textbox", { name: "Target translation" });
      await expect(place()).toEqual(closed);
    });

    await step("Show a failed check", async () => {
      await waitFor(
        () => expect(row().querySelector('button[data-status="fail"]')).toBeInTheDocument(),
        { timeout: 5000 },
      );
      await expect(place()).toEqual(closed);
    });

    await step("Read the check in the side panel", async () => {
      await userEvent.click(row().querySelector('button[data-status="fail"]')!);
      await waitFor(() =>
        expect(canvas.getByRole("tab", { name: /^QA checks\b/ })).toHaveAttribute(
          "aria-selected",
          "true",
        ),
      );
      await expect(place()).toEqual(closed);
    });
  },
};

const suggestionWritten: { resolve: () => void } = { resolve: () => undefined };

/** A string without a suggestion yet, whose AI answers when the story says so. */
const askingForSuggestion = {
  ...sideBySideArgs,
  initialState: {
    ...createSideBySideState(),
    intelligence: { ...contentEditorIntelligenceFixture, aiSuggestion: undefined },
    segmentIntelligence: undefined,
  },
  services: {
    ...sideBySideArgs.services,
    generateAiRecommendation: async () => {
      await new Promise<void>((resolve) => (suggestionWritten.resolve = resolve));
      return sideBySideArgs.services.generateAiRecommendation();
    },
  },
} satisfies Story["args"];

/**
 * From asking for an AI suggestion to using it and taking it back. The card floats over the next
 * rows, and waits while people type.
 */
export const CompactAiSuggestion: Story = {
  args: askingForSuggestion,
  decorators: CompactDensity.decorators,
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(sideBySideRows(canvasElement).length).toBeGreaterThan(1));
    const place = () =>
      sideBySideRows(canvasElement).map((row) => Math.round(row.getBoundingClientRect().top));
    const field = () => canvas.findByRole("textbox", { name: "Target translation" });
    const card = () => canvas.findByRole("group", { name: "AI suggestion" });
    await field();
    const before = place();

    await step("Ask", async () => {
      await userEvent.click(await canvas.findByRole("button", { name: "Generate AI suggestion" }));
      await expect(await card()).toHaveTextContent(/Writing the Vietnamese translation/);
      await expect(place()).toEqual(before);
    });

    await step("Type while it is written", async () => {
      await userEvent.click(await field());
      await userEvent.keyboard("!");
      suggestionWritten.resolve();
      await within(await card()).findByRole("button", { name: /^Replace mine/ });
      await expect(place()).toEqual(before);
    });

    await step("Close it, and open it again", async () => {
      await userEvent.keyboard("{Escape}");
      await waitFor(() =>
        expect(canvas.queryByRole("group", { name: "AI suggestion" })).toBeNull(),
      );
      await userEvent.keyboard("{Alt>}0{/Alt}");
      await card();
    });

    await step("Use it, and take it back", async () => {
      const typed = (await field()).textContent!;
      await userEvent.keyboard("{Alt>}0{/Alt}");
      await waitFor(async () =>
        expect(await field()).toHaveTextContent(
          "Thẻ trên bảng điều khiển hiển thị số lượng đánh giá cần phê duyệt.",
        ),
      );
      await expect(canvas.queryByRole("group", { name: "AI suggestion" })).toBeNull();
      // It fades in.
      await waitFor(() => expect(canvas.getByText("AI suggestion used")).toBeVisible());
      await expect(place()).toEqual(before);
      await userEvent.click(canvas.getByRole("button", { name: "Undo" }));
      await waitFor(async () => expect((await field()).textContent).toBe(typed));
    });
  },
};

/** The strings that "review" finds, among them one that has it only in its context note. */
function createSearchState() {
  const base = createSideBySideState();
  const segments = base.segments
    .map((segment) =>
      segment.key === "job.status.waitingForTm"
        ? {
            ...segment,
            contextLabel:
              "A short note under the progress bar. It is shown to the reviewer while matches load.",
          }
        : segment,
    )
    .filter((segment) =>
      /review/i.test([segment.key, segment.sourceText, segment.contextLabel].join(" ")),
    )
    .map((segment, index) => ({ ...segment, index: index + 1 }));
  return { ...base, segments, queueSegments: segments.map(toQueueSegment) };
}

/** What a search found is marked in every row, also in the open one, and no row grows for it. */
export const SearchMatches: Story = {
  args: { ...sideBySideArgs, initialState: createSearchState(), queueSearch: "review" },
  decorators: CompactDensity.decorators,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(sideBySideRows(canvasElement).length).toBeGreaterThan(3));
    const rows = () => sideBySideRows(canvasElement);
    const marks = (row: HTMLElement) =>
      Array.from(row.querySelectorAll("mark[data-slot=search-match]"), (mark) => mark.textContent);
    await expect(marks(rows()[0])).toEqual(["Review", "review"]);
    const byContext = rows().find((row) => row.querySelector("[data-slot=match-place]"))!;
    await expect(byContext).toHaveTextContent("In context …shown to the reviewer while");
    await expect(marks(byContext)).toEqual(["review"]);
    await expect(byContext.getBoundingClientRect().height).toBeLessThanOrEqual(52);
  },
};

/** Comfortable rows have the room to say it on a line of its own. */
/** Nothing matches: the grid says what was searched, and clears the search or the filters. */
export const SearchFindsNothing: Story = {
  args: {
    ...sideBySideArgs,
    initialState: {
      ...sideBySideArgs.initialState,
      segments: [],
      queueSegments: [],
      selectedSegmentId: "",
    },
    queueSearch: "refund polcy",
    queueFilter: "untranslated",
    onQueueSearchChange: fn(),
    onQueueFilterChange: fn(),
  },
  decorators: CompactDensity.decorators,
  play: async ({ canvas, args }) => {
    await expect(await canvas.findByText("No strings match “refund polcy”")).toBeInTheDocument();
    await userEvent.click(canvas.getAllByRole("button", { name: "Clear search" }).at(-1)!);
    await expect(args.onQueueSearchChange).toHaveBeenLastCalledWith("");
    await userEvent.click(canvas.getByRole("button", { name: "Clear filters" }));
    await expect(args.onQueueFilterChange).toHaveBeenLastCalledWith("all");
  },
};

export const SearchMatchesComfortable: Story = {
  args: SearchMatches.args,
  decorators: ComfortableDensity.decorators,
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelector("[data-slot=match-place] mark")).toBeInTheDocument(),
    );
  },
};

const LIMITED_STRINGS = [
  ["cart.checkout", "Checkout", "Zur Kasse", 20],
  ["account.notifications.title", "Notification settings", "Benachrichtigungseinstellungen", 24],
  ["hero.cta", "Try it for free", "Jetzt kostenlos ausprobieren 👋", 20],
  ["product.returns", "Free returns within 30 days", "Kostenlose Rückgabe in 30 Tagen", undefined],
  [
    "cart.items",
    "{count, plural, one {# item in cart} other {# items in cart}}",
    "{count, plural, one {# Artikel im Korb} other {# Artikel im Warenkorb}}",
    20,
  ],
] as const;

function createLimitedState() {
  const base = createSideBySideState();
  const segments = LIMITED_STRINGS.map(
    ([key, sourceText, targetText, maxLength], index): ContentEditorSegment => ({
      id: key,
      index: index + 1,
      key,
      sourceText,
      targetText,
      maxLength,
      sourceLocale: "en-US",
      targetLocale: "de-DE",
      status: "needs_review",
    }),
  );
  return {
    ...base,
    fileContext: { ...base.fileContext, targetLocale: "de-DE" },
    selectedSegmentId: "account.notifications.title",
    segments,
    queueSegments: segments.map(toQueueSegment),
    segmentIntelligence: Object.fromEntries(
      segments.map(({ id, maxLength }) => [id, { ...contentEditorIntelligenceFixture, maxLength }]),
    ),
  };
}

/** The open row counts down, and closed rows over their limit say so before any check ran. */
export const CompactLengthLimits: Story = {
  args: { ...sideBySideArgs, initialState: createLimitedState() },
  decorators: CompactDensity.decorators,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect((await canvas.findAllByText("6 over")).length).toBeGreaterThan(0);
    await expect(await canvas.findByText("10 over")).toBeVisible();
  },
};

/** The screenshot column, turned on under View options. Its pictures move nothing when they arrive. */
export const CompactScreenshotColumn: Story = {
  args: {
    ...sideBySideArgs,
    services: { ...sideBySideArgs.services, stringScreenshots },
  },
  beforeEach: () => {
    screenshotsShown = Promise.withResolvers();
  },
  decorators: CompactDensity.decorators,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(sideBySideRows(canvasElement).length).toBeGreaterThan(1));
    await userEvent.click(canvas.getByRole("button", { name: "View options" }));
    await userEvent.click(await screen.findByRole("switch", { name: "Screenshot column" }));
    await userEvent.keyboard("{Escape}");
    // The texts get less room, so they may wrap already.
    await canvas.findByRole("img", { name: "Screenshot" });
    const empty = rowPlace(canvasElement);
    screenshotsShown.resolve();
    await within(sideBySideRows(canvasElement)[0]).findByRole("button", {
      name: /^Open screenshot/,
    });
    await expect(rowPlace(canvasElement)).toEqual(empty);
  },
};

/** Every string has the same string before it. */
const nearbyStrings: ContentEditorNearbyStrings = {
  scope: ["story"],
  load: async (externalStringIds) => ({
    nearby: [
      {
        externalStringId: "nearby",
        key: "review.heading",
        sourceText: "Your reviews",
        targetText: "Đánh giá của bạn",
        targetStatus: "approved",
      },
    ],
    strings: externalStringIds.map((externalStringId) => ({
      externalStringId,
      before: ["nearby"],
      after: [],
    })),
  }),
};

/** Turned on under View options, nearby strings show only while something narrows the list. */
export const CompactNearbyStrings: Story = {
  args: {
    ...sideBySideArgs,
    services: { ...sideBySideArgs.services, nearbyStrings },
  },
  render: function Searchable(args) {
    const [queueSearch, setQueueSearch] = useState("");
    return (
      <ContentEditorWorkspaceContainer
        {...args}
        queueSearch={queueSearch}
        onQueueSearchChange={setQueueSearch}
      />
    );
  },
  decorators: CompactDensity.decorators,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(sideBySideRows(canvasElement).length).toBeGreaterThan(1));
    await userEvent.click(canvas.getByRole("button", { name: "View options" }));
    await userEvent.click(await screen.findByRole("switch", { name: "Nearby strings" }));
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(sideBySideRows(canvasElement).length).toBeGreaterThan(1));
    await expect(canvas.queryByText("Your reviews")).toBeNull();

    const search = canvas.getByRole("searchbox");
    await userEvent.type(search, "review");
    await waitFor(() => expect(canvas.getAllByText("Your reviews").length).toBeGreaterThan(0));
    await userEvent.clear(search);
    await waitFor(() => expect(canvas.queryByText("Your reviews")).toBeNull());
  },
};

const LOCKED_STRING = "seg-01";

function createLockedState() {
  const state = createSideBySideState();
  const segments = state.segments.map((segment) =>
    segment.id === LOCKED_STRING
      ? {
          ...segment,
          isLocked: true,
          lockedBy: { name: "Mai Tran", at: "2026-12-18T12:00:00.000Z" },
        }
      : segment,
  );
  return { ...state, segments, queueSegments: segments.map(toQueueSegment) };
}

/**
 * A locked string has a padlock at the end of its row. Opening it says who locked it in a note that
 * floats, so the row keeps its height.
 */
export const CompactLockedString: Story = {
  args: {
    ...sideBySideArgs,
    initialState: createLockedState(),
    review: { ...sideBySideArgs.review, onSetLocked: fn() },
  },
  decorators: CompactDensity.decorators,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(sideBySideRows(canvasElement).length).toBeGreaterThan(1));
    const row = () => sideBySideRows(canvasElement)[0];
    const place = () => rowPlace(canvasElement);
    const closed = place();
    // The first string is open from the start, so look at the padlock from another one.
    await userEvent.click(within(sideBySideRows(canvasElement)[4]).getByText(/Thông báo/));
    await waitFor(() => expect(row().dataset.focused).not.toBe("true"));
    await expect(within(row()).getByRole("img", { name: /^Locked/ })).toBeInTheDocument();

    await userEvent.click(within(row()).getByText("Các đánh giá đang chờ phê duyệt"));
    await waitFor(() => expect(row().dataset.focused).toBe("true"));
    await expect(await within(row()).findByRole("button", { name: /^Unlock/ })).toBeInTheDocument();
    await expect(within(row()).getByText(/Locked by Mai Tran on Dec 18/)).toBeInTheDocument();
    await expect(place()).toEqual(closed);
  },
};

/** Every reason a string can't be translated: locked, source to review, and not in your task. */
export const CompactStringsYouCannotEdit: Story = {
  args: {
    ...CompactLockedString.args,
    initialState: (() => {
      const state = createLockedState();
      const reasons: Record<number, Partial<ContentEditorSegment>> = {
        3: { sourceReviewPending: true },
        7: { outsideTask: true },
        8: { isLocked: true },
      };
      const segments = state.segments.map((segment, index) => ({ ...segment, ...reasons[index] }));
      return { ...state, segments, queueSegments: segments.map(toQueueSegment) };
    })(),
  },
  decorators: CompactDensity.decorators,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(sideBySideRows(canvasElement).length).toBeGreaterThan(8));
    // An empty string says why it is closed, and doesn't invite a click.
    const row = sideBySideRows(canvasElement)[8];
    await expect(within(row).getByText("Locked")).toBeVisible();
    await expect(within(row).queryByText("Click to translate")).toBeNull();
    // White is for a translation people can write. A locked one stays on the grey of its source.
    const surface = (index: number) =>
      getComputedStyle(
        sideBySideRows(canvasElement)[index].querySelector('[data-slot="target-surface"]')!,
      ).backgroundColor;
    await expect(surface(8)).toBe("rgba(0, 0, 0, 0)");
    await expect(surface(4)).not.toBe("rgba(0, 0, 0, 0)");
  },
};

function segmentNumbersDecorator(density: ContentEditorDensity): Decorator {
  return (Story) => {
    writeContentEditorDensity(density);
    writeContentEditorSegmentNumbers(true);
    return (
      <div className="h-svh min-w-[1400px] bg-background text-foreground">
        <Story />
      </div>
    );
  };
}

async function expectSegmentNumbers(canvasElement: HTMLElement) {
  await waitFor(() => expect(sideBySideRows(canvasElement).length).toBeGreaterThan(1));
  const rows = sideBySideRows(canvasElement);
  const numbers = rows.map(
    (row) => row.querySelector<HTMLElement>('[data-slot="segment-number"]')?.textContent,
  );
  await expect(numbers.every((number) => number && /^\d+$/.test(number))).toBe(true);
  // The # column sits before Status in a wide pane.
  const firstNumber = rows[0]?.querySelector<HTMLElement>('[data-slot="segment-number"]');
  await expect(firstNumber && getComputedStyle(firstNumber).display).not.toBe("none");
  await expect(within(canvasElement).getByText("String number")).toBeInTheDocument();
  return rows;
}

export const SegmentNumbersComfortable: Story = {
  args: sideBySideArgs,
  decorators: [segmentNumbersDecorator("comfortable")],
  play: async ({ canvasElement }) => {
    const rows = await expectSegmentNumbers(canvasElement);
    await expect(rows.every((row) => row.dataset.density === "comfortable")).toBe(true);
  },
};

export const SegmentNumbersCompact: Story = {
  args: sideBySideArgs,
  decorators: [segmentNumbersDecorator("compact")],
  play: async ({ canvasElement }) => {
    const rows = await expectSegmentNumbers(canvasElement);
    await expect(rows.every((row) => row.dataset.density === "compact")).toBe(true);
    // The # column keeps a one-line row at about 51px.
    const shortestRow = Math.min(...rows.map((row) => row.getBoundingClientRect().height));
    await expect(shortestRow).toBeLessThanOrEqual(52);
  },
};

export const DirtySaveActions: Story = {
  args: sideBySideArgs,
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const targetEditor = await canvas.findByRole("textbox", { name: "Target translation" });

    await userEvent.click(targetEditor);
    await userEvent.keyboard("{Control>}a{/Control}Updated SBS translation");

    await waitFor(() =>
      expect(canvas.getByRole("button", { name: /^Approve/i })).toBeInTheDocument(),
    );
    await expect(canvas.getByRole("button", { name: /^Save draft$/i })).toBeInTheDocument();

    await userEvent.click(canvas.getByRole("button", { name: /^Save draft$/i }));
    await waitFor(() => expect(args.review?.onSaveDraft).toHaveBeenCalled());
    // A saved draft still needs review, so the focused row keeps Approve.
    await expect(canvas.getByRole("button", { name: /^Approve/i })).toBeInTheDocument();

    await userEvent.click(targetEditor);
    await userEvent.keyboard("!");

    await waitFor(() =>
      expect(canvas.getByRole("button", { name: /^Approve/i })).toBeInTheDocument(),
    );
    await userEvent.click(canvas.getByRole("button", { name: /^Approve/i }));
    await expect(args.review?.onApprove).toHaveBeenCalled();
  },
};

export const ComfortableFallbackOnMobile: Story = {
  // The phone layout follows the viewport, which play functions can't resize.
  globals: { viewport: { value: "mobile1", isRotated: false } },
  decorators: [
    (Story) => {
      return (
        <div className="h-svh bg-background text-foreground">
          <Story />
        </div>
      );
    },
  ],
  args: sideBySideArgs,
  play: async ({ canvasElement }) => {
    window.resizeTo(390, 844);
    window.dispatchEvent(new Event("resize"));

    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByRole("tab", { name: "Edit" })).toBeInTheDocument());
    await expect(canvas.getByRole("tab", { name: "Queue" })).toBeInTheDocument();
    await expect(canvas.getByRole("tab", { name: "AI" })).toBeInTheDocument();
    await expect(canvas.queryByText("Source")).not.toBeInTheDocument();
  },
};

/** The focused string is a lone ICU plural into Polish, half translated (HL-1374). */
function createPluralState() {
  const base = createSideBySideState();
  const segments = base.segments
    .map((segment) => ({ ...segment, targetLocale: "pl-PL" }))
    .map((segment) =>
      segment.id === "seg-02"
        ? {
            ...segment,
            key: "review.queue.pending",
            sourceText:
              "{count, plural, =0 {No files waiting for review} one {# file waiting for {reviewer}} other {# files waiting for {reviewer}}}",
            targetText:
              "{count, plural, =0 {Brak plików do sprawdzenia} one {# plik czeka na {reviewer}} few {# pliki czekają na sprawdzenie} other {# pliku czeka na {reviewer}}}",
            messageFormat: "icu" as const,
          }
        : segment,
    );
  return {
    ...base,
    fileContext: { ...base.fileContext, targetLocale: "pl-PL" },
    segments,
    queueSegments: segments.map(toQueueSegment),
  };
}

async function expectPluralLinesAligned(canvasElement: HTMLElement) {
  const sources = canvasElement.querySelectorAll<HTMLElement>("[data-plural-source-line]");
  await expect(sources.length).toBeGreaterThan(0);
  for (const source of sources) {
    const target = source
      .closest("[data-segment-row]")
      ?.querySelector(`[data-plural-target-line="${source.dataset.pluralSourceLine}"]`);
    await expect(target?.getBoundingClientRect().top).toBeCloseTo(
      source.getBoundingClientRect().top,
      0,
    );
  }
}

function pluralFormFields(canvasElement: HTMLElement) {
  return within(canvasElement).getAllByRole("textbox", { name: /^Translation for the .+ form$/ });
}

export const PluralFormsComfortable: Story = {
  args: { ...sideBySideArgs, initialState: createPluralState() },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(pluralFormFields(canvasElement)).toHaveLength(5));
    await expectPluralLinesAligned(canvasElement);
    const [, , few, many] = pluralFormFields(canvasElement);
    await expect(few).toHaveAttribute("aria-invalid", "true");
    await expect(many).toHaveValue("");
    await expect(canvasElement.querySelector('[data-slot="plural-source-forms"]')).not.toBeNull();
  },
};

export const PluralFormsCompact: Story = {
  args: { ...sideBySideArgs, initialState: createPluralState() },
  decorators: [
    (Story) => {
      writeContentEditorDensity("compact");
      return (
        <div className="h-svh min-w-[1400px] bg-background text-foreground">
          <Story />
        </div>
      );
    },
  ],
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(pluralFormFields(canvasElement)).toHaveLength(5));
    await expectPluralLinesAligned(canvasElement);
  },
};

/*
 * An Android <plurals> stored as a key per form (files_waiting.one, .few, ...), as ingest
 * writes it. few and many are target-only forms ingest added for Polish.
 */
function createAndroidPluralState() {
  const base = createSideBySideState();
  const forms = [
    { category: "one", source: "%d file waiting for %s", target: "%d plik czeka na %s" },
    { category: "few", source: "%d files waiting for %s", target: "%d pliki czekają" },
    { category: "many", source: "%d files waiting for %s", target: "" },
    { category: "other", source: "%d files waiting for %s", target: "%d pliku czeka na %s" },
  ];
  const segments = base.segments.flatMap((segment) => {
    const localized = { ...segment, targetLocale: "pl-PL" };
    if (segment.id !== "seg-02") return [localized];
    return forms.map((form) => ({
      ...localized,
      id: form.category === "one" ? "seg-02" : `seg-02-${form.category}`,
      key: `files_waiting.${form.category}`,
      sourceText: form.source,
      targetText: form.target,
      status: form.target ? ("needs_review" as const) : ("pending" as const),
      messageFormat: "auto" as const,
      pluralBase: "files_waiting",
      pluralCategory: form.category,
    }));
  });
  return {
    ...base,
    fileContext: { ...base.fileContext, targetLocale: "pl-PL" },
    segments,
    queueSegments: segments.map(toQueueSegment),
  };
}

export const AndroidPluralsComfortable: Story = {
  args: { ...sideBySideArgs, initialState: createAndroidPluralState() },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(pluralFormFields(canvasElement)).toHaveLength(4));
    await expectPluralLinesAligned(canvasElement);
    const [, few, many] = pluralFormFields(canvasElement);
    await expect(few).toHaveAttribute("aria-invalid", "true");
    await expect(many).toHaveAttribute("aria-invalid", "true");
    await waitFor(() => expect(within(canvasElement).getByText("files_waiting")).toBeVisible());
  },
};

export const AndroidPluralsCompact: Story = {
  args: { ...sideBySideArgs, initialState: createAndroidPluralState() },
  decorators: [
    (Story) => {
      writeContentEditorDensity("compact");
      return (
        <div className="h-svh min-w-[1400px] bg-background text-foreground">
          <Story />
        </div>
      );
    },
  ],
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(pluralFormFields(canvasElement)).toHaveLength(4));
    await expectPluralLinesAligned(canvasElement);
  },
};

/*
 * Worst-case data for the plural editor (dev-only story). Each state swaps the focused
 * string at the fixture boundary; `?data=` keeps the choice across reloads.
 */
const PLURAL_DATA_STATES = {
  demo: {
    label: "Demo data",
    locale: "pl-PL",
    source:
      "{count, plural, =0 {No files waiting for review} one {# file waiting for {reviewer}} other {# files waiting for {reviewer}}}",
    target:
      "{count, plural, =0 {Brak plików do sprawdzenia} one {# plik czeka na {reviewer}} few {# pliki czekają na sprawdzenie} other {# pliku czeka na {reviewer}}}",
  },
  worst: {
    label: "Worst case",
    locale: "ar",
    source:
      "{numberOfPendingReviewFiles, plural, =0 {Nothing is waiting for <b>{reviewerDisplayName}</b> in {workspaceName}} =1 {Exactly one file from {uploaderDisplayName} is waiting for <b>{reviewerDisplayName}</b>} one {# file from {uploaderDisplayName} is waiting for <b>{reviewerDisplayName}</b> to review before the {releaseName} deadline} other {# files from {uploaderDisplayName} are waiting for <b>{reviewerDisplayName}</b> to review before the {releaseName} deadline}}",
    target:
      "{numberOfPendingReviewFiles, plural, =0 {لا يوجد شيء بانتظار <b>{reviewerDisplayName}</b> في {workspaceName}} one {ملف واحد من {uploaderDisplayName} بانتظار <b>{reviewerDisplayName}</b> للمراجعة قبل موعد {releaseName} النهائي} two {ملفان من {uploaderDisplayName} بانتظار {reviewerDisplayName} للمراجعة قبل موعد {releaseName} النهائي} few {# ملفات من {uploaderDisplayName} بانتظار <b>{reviewerDisplayName}</b> للمراجعة قبل موعد {releaseName} النهائي وهو نص طويل جدا يتجاوز عرض الحقل بكثير} other {}}",
  },
  untranslated: {
    label: "Untranslated",
    locale: "pl-PL",
    source: "{count, plural, one {# file} other {# files}}",
    target: "",
  },
  one: {
    label: "One form",
    locale: "ja-JP",
    source: "{count, plural, one {# file} other {# files}}",
    target: "",
  },
} as const;

type PluralDataState = keyof typeof PLURAL_DATA_STATES;

function createPluralDataState(state: PluralDataState) {
  const data = PLURAL_DATA_STATES[state];
  const base = createSideBySideState();
  const segments = base.segments
    .map((segment) => ({ ...segment, targetLocale: data.locale }))
    .map((segment) =>
      segment.id === "seg-02"
        ? {
            ...segment,
            key: "review.queue.pending_files_for_reviewer_before_release_deadline",
            sourceText: data.source,
            targetText: data.target,
            messageFormat: "icu" as const,
          }
        : segment,
    );
  return {
    ...base,
    fileContext: { ...base.fileContext, targetLocale: data.locale },
    segments,
    queueSegments: segments.map(toQueueSegment),
  };
}

function PluralDataToggleHost(args: Story["args"]) {
  const [state, setState] = useState<PluralDataState>(() => {
    const requested = new URLSearchParams(window.location.search).get("data");
    return requested && requested in PLURAL_DATA_STATES ? (requested as PluralDataState) : "demo";
  });
  function choose(next: PluralDataState) {
    setState(next);
    const url = new URL(window.location.href);
    url.searchParams.set("data", next);
    window.history.replaceState(null, "", url);
  }
  return (
    <>
      <ContentEditorWorkspaceContainer
        key={state}
        {...(args as Parameters<typeof ContentEditorWorkspaceContainer>[0])}
        initialState={createPluralDataState(state)}
      />
      <div
        role="radiogroup"
        aria-label="Story data"
        style={{
          position: "fixed",
          bottom: 16,
          left: "50%",
          transform: "translateX(-50%)",
          zIndex: 2147483647,
          display: "flex",
          gap: 2,
          padding: 3,
          borderRadius: 999,
          background: "#e5e5e5",
          font: "12px -apple-system, BlinkMacSystemFont, sans-serif",
        }}
      >
        {(Object.keys(PLURAL_DATA_STATES) as PluralDataState[]).map((key) => (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={state === key}
            onClick={() => choose(key)}
            style={{
              border: 0,
              borderRadius: 999,
              padding: "4px 10px",
              background: state === key ? "#fff" : "transparent",
              color: "#171717",
              cursor: "pointer",
            }}
          >
            {PLURAL_DATA_STATES[key].label}
          </button>
        ))}
      </div>
    </>
  );
}

export const PluralFormsWorstCase: Story = {
  args: sideBySideArgs,
  render: (args) => <PluralDataToggleHost {...args} />,
};

export const PluralFormsWorstCaseCompact: Story = {
  args: sideBySideArgs,
  decorators: CompactDensity.decorators,
  render: (args) => <PluralDataToggleHost {...args} />,
};

/** Others are on the open string, on another one together, and one has a long name. */
function withPeople(density: ContentEditorDensity): Decorator {
  const presence = new ContentEditorPresenceStore();
  const peer = (userName: string, keyId: string, editing = false) => ({
    userId: userName,
    userName,
    keyId,
    editing,
  });
  presence.setPeers("file", "vi", [
    peer("Linh Tran", "seg-01", true),
    peer("Sam", "seg-02"),
    peer("Ada Lovelace", "seg-02", true),
    peer("Maximiliane Schwarzenberg-Hohenlohe", "seg-03"),
  ]);
  const noop = () => undefined;
  const liveSync = {
    presence,
    edits: new ContentEditorEditsStore(() => Promise.resolve()),
    newStrings: { isWaiting: false },
    focusString: noop,
    leaveString: noop,
    showLocales: noop,
    attachDrafts: () => noop,
    attachSaveCheck: () => noop,
    configure: noop,
  } as unknown as ContentEditorLiveSync;
  return (Story) => {
    writeContentEditorDensity(density);
    return (
      <ContentEditorLiveSyncProvider value={liveSync}>
        <Story />
      </ContentEditorLiveSyncProvider>
    );
  };
}

export const PeopleOnStringsComfortable: Story = {
  args: sideBySideArgs,
  decorators: [withPeople("comfortable")],
};

export const PeopleOnStringsCompact: Story = {
  args: sideBySideArgs,
  decorators: [withPeople("compact")],
};
