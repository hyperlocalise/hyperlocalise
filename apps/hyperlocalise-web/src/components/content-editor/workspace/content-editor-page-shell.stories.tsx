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
import { http, HttpResponse } from "msw";
import { segmentKeyText } from "@/packages/strings/describing-strings/string-key-text.story-helpers";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useLayoutEffect, useState, type ComponentProps, type ReactNode } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import {
  AppShellStoreProvider,
  useAppShellStore,
} from "@/components/app-shell/store/app-shell-store-context";
import { pictureAgentMswHandlers } from "@/components/content-editor/file-view/picture-agent-msw-handlers";
import { BranchFilter } from "@/packages/projects/managing-branches/branch-filter";
import { nativeProjectBranchesFixture } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-files.fixture";
import {
  CAT_STORY_IMAGE_SOURCE_URL,
  CAT_STORY_IMAGE_TARGET_URL,
  CAT_STORY_VIDEO_SOURCE_URL,
  CAT_STORY_VIDEO_TARGET_URL,
} from "@/components/content-editor/file-view/content-editor-file-view.fixture";
import { contentEditorActivityLogMswHandlers } from "@/components/content-editor/activity-log/content-editor-activity-log-msw-handlers";
import {
  contentEditorPictureLanguagesMswHandlers,
  contentEditorMultilingualStoryMswHandlers,
} from "@/components/content-editor/multilingual/content-editor-multilingual-story-msw-handlers";
import { contentEditorReferenceFilesMswHandlers } from "@/components/content-editor/reference-files/reference-files-msw-handlers";
import { contentEditorGlossaryConceptsMswHandlers } from "@/components/content-editor/intelligence/content-editor-glossary-concepts-msw-handlers";
import { contentEditorDocumentMswHandlers } from "@/packages/content-editor/editing-text-files/document-msw-handlers";
import { contentEditorOfficeMswHandlers } from "@/packages/content-editor/editing-office-files/office-msw-handlers";
import { storyReferenceFiles } from "@/packages/content-editor/reading-reference-files/reference-files.fixture";
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import { mockValidateFormat } from "@/components/content-editor/shared/content-editor.fixture";

import {
  contentEditorPageShellDocxPath,
  contentEditorPageShellFilesFixture,
  contentEditorPageShellGuideMdxPath,
  contentEditorPageShellInitialSourcePath,
  contentEditorPageShellProductJsonPath,
  contentEditorPageShellTreeSamplePaths,
  contentEditorPageShellVisualContext,
  contentEditorPageShellXlsxPath,
  createContentEditorPageShellWorkspaceBySourcePath,
} from "./content-editor-page-shell.fixture";
import { ContentEditorGroupingProvider } from "@/components/content-editor/groups/content-editor-grouping-context";
import type { ContentEditorGroupingViewMode } from "@/packages/content-editor/using-toolbar/view-menu";
import { ContentEditorIntercomPushButton } from "@/components/content-editor/page/content-editor-intercom-push-button";
import { createContentEditorIntercomPushMswHandlers } from "@/components/content-editor/page/content-editor-intercom-push-msw-handlers";

import {
  DEFAULT_CONTENT_EDITOR_DENSITY,
  writeContentEditorDensity,
} from "./content-editor-density";
import { ContentEditorPageShellStoryView } from "./content-editor-page-shell.story-view";
import {
  contentEditorHowTranslatedMswHandlers,
  storyTranslationOrigin,
} from "./content-editor-how-translated-msw-handlers";
import { markContentEditorFirstRunSeen } from "./store/content-editor-guidance-store.fixture";
import { clearSavedContentEditorLayouts } from "@/packages/content-editor/arranging-panels/layout-store.fixture";

const meta = {
  title: "CAT/Editor",
  // The file tree and the Layout menu show only on wide screens; the test browser is narrow.
  globals: { viewport: { value: "desktop", isRotated: false } },
  beforeEach: () => {
    // Each story opens files on their family's default layout.
    clearSavedContentEditorLayouts();
    // The first-run card is a modal; these stories are about the page behind it.
    markContentEditorFirstRunSeen();
  },
  component: ContentEditorPageShellStoryView,
  parameters: {
    layout: "fullscreen",
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: "/org/story/projects/story/files/content-editor",
      },
    },
    msw: {
      handlers: [
        ...contentEditorDocumentMswHandlers,
        ...contentEditorOfficeMswHandlers,
        ...contentEditorActivityLogMswHandlers,
        ...contentEditorGlossaryConceptsMswHandlers,
        ...contentEditorMultilingualStoryMswHandlers,
      ],
    },
    docs: {
      description: {
        component:
          "Full CAT page shell. Select files in the left tree to preview every supported editor format: PO, YAML, ARB, XLIFF, JSON/JSONC, HTML, strings, xcstrings, CSV, SRT, VTT, images, markdown, MDX, AsciiDoc, Word, Excel, PowerPoint, and video.",
      },
    },
  },
} satisfies Meta<typeof ContentEditorPageShellStoryView>;

export default meta;
type Story = StoryObj<typeof meta>;

async function selectFileInTree(canvasElement: HTMLElement, sourcePath: string) {
  // Visual files open with the files panel tucked into the left rail; open it.
  if (!canvasElement.querySelector("file-tree-container")) {
    await userEvent.click(within(canvasElement).getByRole("tab", { name: "Files" }));
  }
  await waitFor(() => {
    void expect(canvasElement.querySelector("file-tree-container")).toBeTruthy();
  });

  const treeContainer = canvasElement.querySelector("file-tree-container");
  const fileRow = treeContainer?.shadowRoot?.querySelector(`[data-source-path="${sourcePath}"]`);
  if (!fileRow) {
    throw new Error(`Expected file tree row for ${sourcePath}`);
  }

  // The tree ignores clicks while its list scrolls (it scrolls to the open file on load).
  await waitFor(() =>
    expect(treeContainer?.shadowRoot?.querySelector("[data-is-scrolling]")).toBeNull(),
  );
  await userEvent.click(fileRow);
}

export const Default: Story = {
  args: {
    files: contentEditorPageShellFilesFixture,
    initialSelectedSourcePath: contentEditorPageShellInitialSourcePath,
    workspaceBySourcePath: createContentEditorPageShellWorkspaceBySourcePath(),
    // Every optional handler the project page passes, so each feature shows here too: the
    // editor hides an action (lock, save draft, comments, bulk actions…) without its handler.
    navigation: {
      onSelectSegment: fn(),
      onPreviousSegment: fn(),
      onNextSegment: fn(),
      onPreviousUntranslatedSegment: fn(),
      onNextUntranslatedSegment: fn(),
      onReviewInSequence: fn(),
    },
    editing: {
      onTargetChange: fn(),
      onUseAiSuggestion: fn(),
      onRegenerateImage: fn(),
      onEditImage: fn().mockResolvedValue(undefined),
      onUploadImage: fn(),
      onTreatAsImage: fn(),
      onTreatAsVideo: fn(),
      onSetMaxLength: fn(),
    },
    review: {
      onApprove: fn(),
      onAskQuestion: fn(),
      onSaveDraft: fn(),
      onAddComment: fn(),
      onResolveComment: fn(),
      onAddToIssueSheet: fn(),
      onExplainGuideline: fn(),
      onMarkMqmError: fn().mockResolvedValue(undefined),
      onSetLocked: fn(),
      onBulkApprove: fn(),
      onBulkSkip: fn(),
      onBulkHide: fn(),
      onBulkUnhide: fn(),
      onBulkLock: fn(),
      onBulkUnlock: fn(),
    },
    services: {
      validateFormat: mockValidateFormat,
      lookupSegmentVisualContext: async () => contentEditorPageShellVisualContext,
      lookupSegmentContext: async () =>
        "Cached repository context: this card is rendered in the dashboard overview after a project sync.",
      generateAiRecommendation: async () => ({
        aiSuggestion: "Thẻ trên bảng điều khiển hiển thị số lượng đánh giá cần phê duyệt.",
        aiReasoning: "Matches the source meaning and dashboard tone.",
      }),
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // The docked Files panel names itself in its header, beside the list's own heading.
    await expect((await canvas.findAllByRole("heading", { name: "Files" })).length).toBeGreaterThan(
      0,
    );

    await waitFor(() => {
      void expect(canvasElement.querySelector("file-tree-container")).toBeTruthy();
    });

    const shadowRoot = canvasElement.querySelector("file-tree-container")?.shadowRoot;
    if (!shadowRoot) {
      throw new Error("Expected file tree shadow root");
    }

    for (const sourcePath of contentEditorPageShellTreeSamplePaths) {
      await expect(shadowRoot.querySelector(`[data-source-path="${sourcePath}"]`)).toBeTruthy();
    }

    await expect(await canvas.findByText("Source")).toBeInTheDocument();
    await expect(await canvas.findByText("Translation")).toBeInTheDocument();
    await expect(
      await canvas.findByText(segmentKeyText("dashboard.reviews.pending.card")),
    ).toBeInTheDocument();
    await expect(
      await canvas.findByRole("textbox", { name: "Target translation" }),
    ).toBeInTheDocument();

    await selectFileInTree(canvasElement, "marketing/hero.png");
    // Opening another file loads its workspace first.
    await waitFor(
      () =>
        expect(canvas.getByAltText("Localised image")).toHaveAttribute(
          "src",
          CAT_STORY_IMAGE_TARGET_URL,
        ),
      { timeout: 5000 },
    );
    await expect(await canvas.findByAltText("Original image")).toHaveAttribute(
      "src",
      CAT_STORY_IMAGE_SOURCE_URL,
    );

    await selectFileInTree(canvasElement, "content/intro.md");
    // Documents open in File view on the translation; the source shows with Compare original.
    await waitFor(
      () => expect(canvas.getByRole("heading", { level: 1, name: "Bắt đầu" })).toBeInTheDocument(),
      { timeout: 5000 },
    );

    await selectFileInTree(canvasElement, contentEditorPageShellGuideMdxPath);
    await waitFor(
      () =>
        expect(
          canvas.getByRole("heading", { level: 1, name: "Hướng dẫn thành phần" }),
        ).toBeInTheDocument(),
      { timeout: 5000 },
    );

    await selectFileInTree(canvasElement, contentEditorPageShellDocxPath);
    await waitFor(() => expect(canvas.getByText("Tóm tắt sản phẩm")).toBeInTheDocument(), {
      timeout: 15_000,
    });
    await expect(await canvas.findByRole("button", { name: "Save edits" })).toBeEnabled();

    await selectFileInTree(canvasElement, contentEditorPageShellXlsxPath);
    await waitFor(() => expect(canvas.getByText("Chuỗi đã duyệt")).toBeInTheDocument(), {
      timeout: 15_000,
    });
    await expect(await canvas.findByRole("button", { name: "Save edits" })).toBeEnabled();

    await selectFileInTree(canvasElement, "onboarding/walkthrough.mp4");
    // The original and the translation; the editor beside the preview can show it too.
    await waitFor(
      () => expect(canvasElement.querySelectorAll("video").length).toBeGreaterThanOrEqual(2),
      { timeout: 5000 },
    );
    await expect(canvasElement.querySelectorAll("video")[0]).toHaveAttribute(
      "src",
      CAT_STORY_VIDEO_SOURCE_URL,
    );
    await expect(canvasElement.querySelectorAll("video")[1]).toHaveAttribute(
      "src",
      CAT_STORY_VIDEO_TARGET_URL,
    );

    await selectFileInTree(canvasElement, "decks/quarterly-review.pptx");
    // Slide text arrives in runs and in the file's own Unicode form: match the whole text.
    await waitFor(
      () =>
        expect(canvasElement.textContent?.normalize("NFC")).toContain(
          "Tiến độ bản địa hóa".normalize("NFC"),
        ),
      { timeout: 15_000 },
    );
    // Slide 1 heads both the source and the translation.
    await expect((await canvas.findAllByText("Slide 1")).length).toBeGreaterThan(0);
    await expect(await canvas.findByRole("button", { name: "Save edits" })).toBeEnabled();
    await expect(await canvas.findByRole("button", { name: "Hide source" })).toBeInTheDocument();

    await selectFileInTree(canvasElement, contentEditorPageShellProductJsonPath);
    await waitFor(() => expect(canvas.getByText("Source")).toBeInTheDocument());
    await expect(
      await canvas.findByText(segmentKeyText("dashboard.reviews.pending.card")),
    ).toBeInTheDocument();
  },
};

/** Compact rows. */
export const CompactRows: Story = {
  args: Default.args,
  beforeEach: () => {
    writeContentEditorDensity("compact");
    return () => writeContentEditorDensity(DEFAULT_CONTENT_EDITOR_DENSITY);
  },
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelector("[data-density='compact']")).toBeVisible(),
    );
  },
};

/** AI translated some of the strings: marked under the match %, with the details in a panel. */
export const HowItWasTranslated: Story = {
  args: { ...Default.args, inProject: true, originOf: storyTranslationOrigin },
  beforeEach: CompactRows.beforeEach,
  parameters: {
    msw: {
      handlers: [...contentEditorHowTranslatedMswHandlers, ...meta.parameters.msw.handlers],
    },
  },
  play: async ({ canvas, canvasElement }) => {
    const [mark] = await canvas.findAllByRole("button", {
      name: "AI, something to check. Show how it was translated",
    });
    await userEvent.click(mark!);
    await expect(await canvas.findByRole("tab", { name: "How it was translated" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(await canvas.findByText("Check “review”")).toBeVisible();

    // The mark lies in the room a row has anyway, so the row is as high as without it.
    const rows = [...canvasElement.querySelectorAll<HTMLElement>("[data-segment-row]")];
    const heights = rows.map((row) => row.offsetHeight);
    const marks = canvasElement.querySelectorAll<HTMLElement>('[data-slot="ai-mark"]');
    for (const item of marks) item.style.display = "none";
    const heightsWithout = rows.map((row) => row.offsetHeight);
    for (const item of marks) item.style.display = "";
    await expect(heights).toEqual(heightsWithout);
  },
};

/**
 * The docked workspace: the page header carries the Layout
 * menu (starting layouts, panels, row size). Needs a viewport of at least 1024px.
 */
/**
 * Stands in for a project page that can merge identical strings, so View shows "Show
 * strings". Switching only moves the check: merging happens in the page's queue fetch.
 */
function StoryStringGrouping({ children }: { children: ReactNode }) {
  const [preference, setPreference] = useState<ContentEditorGroupingViewMode | null>(null);
  return (
    <ContentEditorGroupingProvider
      value={{
        view: preference ?? "grouped",
        preference,
        changeView: setPreference,
        // Every string here has one translation: no different translations to list.
        client: {
          cat: { groupVariants: async () => ({ variants: [] }) },
        } as unknown as GoSvcClient,
        organizationSlug: "story",
        projectId: "story",
        sourcePath: "*",
        canEdit: true,
        saveVariant: async () => undefined,
      }}
    >
      {children}
    </ContentEditorGroupingProvider>
  );
}

export const Docked: Story = {
  decorators: [
    (Story) => (
      <StoryStringGrouping>
        <Story />
      </StoryStringGrouping>
    ),
  ],
  args: {
    ...Default.args,
    // Belongs to a project, so the string's Activity loads (from the mocked history).
    inProject: true,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByRole("region", { name: "Editor panels" })).toBeInTheDocument();
    // One View menu holds the layouts too; there is no separate Layout menu.
    await expect(await canvas.findByRole("button", { name: "View options" })).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Layout" })).toBeNull();
    // Rail icons carry what each panel holds for the focused string.
    await waitFor(() =>
      expect(canvas.getByRole("tab", { name: "QA checks, 2" })).toBeInTheDocument(),
    );
    await expect(canvas.getByRole("tab", { name: "TM, 3" })).toBeInTheDocument();
    await expect(canvas.getByRole("tab", { name: /^Comments\b/ })).toBeInTheDocument();
  },
};

function StoryFilteredQueue(props: ComponentProps<typeof ContentEditorPageShellStoryView>) {
  const [filter, setFilter] = useState(props.queueFilter);
  const [qualifier, setQualifier] = useState(props.queueFilterQualifier);
  const [advanced, setAdvanced] = useState(props.queueAdvanced);
  const [search, setSearch] = useState(props.queueSearch);
  return (
    <ContentEditorPageShellStoryView
      {...props}
      queueFilter={filter}
      onQueueFilterChange={setFilter}
      queueFilterQualifier={qualifier}
      onQueueFilterQualifierChange={setQualifier}
      queueAdvanced={advanced}
      onQueueAdvancedChange={setAdvanced}
      queueSearch={search}
      onQueueSearchChange={setSearch}
    />
  );
}

/** Opened from a job with files to read: a brief beside the strings it is about. */
export const ReferenceFiles: Story = {
  args: {
    ...Default.args,
    inProject: true,
    referenceFilesJobId: "job_1",
    referenceFileCount: storyReferenceFiles.length,
  },
  parameters: {
    msw: {
      handlers: [
        ...contentEditorReferenceFilesMswHandlers,
        ...contentEditorDocumentMswHandlers,
        ...contentEditorActivityLogMswHandlers,
        ...contentEditorGlossaryConceptsMswHandlers,
        ...contentEditorMultilingualStoryMswHandlers,
      ],
    },
  },
  play: async ({ canvas, canvasElement }) => {
    const tab = await canvas.findByRole("tab", { name: "Reference files, 5" });
    await userEvent.click(tab);
    await userEvent.click(await canvas.findByRole("button", { name: /^tone-of-voice\.md/ }));
    await expect(await canvas.findByText("Friendly, never cute")).toBeVisible();

    // The file is still open after its panel was away.
    await userEvent.click(canvas.getByRole("tab", { name: "Files" }));
    await waitFor(() =>
      expect(canvas.queryByRole("button", { name: "All reference files" })).toBeNull(),
    );
    await userEvent.click(tab);
    await expect(await canvas.findByText("Friendly, never cute")).toBeVisible();

    // The strings and the panels about them stay beside it.
    const panel = canvasElement.querySelector(
      '[data-testid="content-editor-panel-reference-files"]',
    );
    await expect(panel?.closest("[data-tabset-id]")).toHaveAttribute("data-tabset-id", "left");
    await expect(canvas.getByRole("tab", { name: /^TM/ })).toHaveAttribute("aria-selected", "true");
  },
};

/** An image shows itself in every language of the project. Picking one opens it. */
export const PictureLanguages: Story = {
  args: {
    ...Default.args,
    inProject: true,
    initialSelectedSourcePath: "marketing/hero.png",
    targetLocales: ["vi", "fr-FR", "de-DE", "ja-JP", "pt-BR"],
  },
  parameters: {
    // The preview and the Edit string panel beside it can each approve the image.
    oneSolidButton: false,
    msw: {
      handlers: [
        ...contentEditorPictureLanguagesMswHandlers,
        ...contentEditorActivityLogMswHandlers,
        ...contentEditorGlossaryConceptsMswHandlers,
        ...contentEditorMultilingualStoryMswHandlers,
      ],
    },
  },
  play: async ({ canvas }) => {
    const languages = within(await canvas.findByRole("list", { name: "Languages" }));
    await expect(await languages.findByRole("button", { name: /^German.*Rejected/ })).toBeVisible();
    await expect(languages.getByRole("button", { name: /^Japanese.*Not made yet/ })).toBeVisible();

    const french = await languages.findByRole("button", { name: /^French.*Approved/ });
    await userEvent.click(french);
    await waitFor(() =>
      expect(
        within(canvas.getByRole("list", { name: "Languages" })).getByRole("button", {
          name: /^French/,
        }),
      ).toHaveAttribute("aria-current", "true"),
    );
  },
};

/** F gives the picture the room of the other panels, H shows it alone, and both lead back. */
export const PictureWideView: Story = {
  ...PictureLanguages,
  play: async ({ canvas }) => {
    const languages = await canvas.findByRole("list", { name: "Languages" });
    // The preview covers the other panels, so what is on the screen in their place tells.
    const { left, top, width, height } = canvas
      .getByRole("tab", { name: "Edit string" })
      .getBoundingClientRect();
    const isEditStringCovered = () =>
      !document
        .elementFromPoint(left + width / 2, top + height / 2)
        ?.closest('[role="tab"]')
        ?.textContent?.includes("Edit string");
    await expect(isEditStringCovered()).toBe(false);

    await userEvent.keyboard("f");
    await waitFor(() => expect(isEditStringCovered()).toBe(true));
    await expect(canvas.getByRole("button", { name: "Wide view" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    // The same elements stay, so a video would keep playing.
    await expect(languages).toBeVisible();

    await userEvent.keyboard("h");
    await waitFor(() => expect(languages).not.toBeVisible());
    await userEvent.click(canvas.getByRole("button", { name: /^Show panels/ }));
    await waitFor(() => expect(languages).toBeVisible());
  },
};

/** The bar at the bottom of the real page names the workspace, which turns the chat on. */
function StoryWithChat({ children }: { children: ReactNode }) {
  const { chatDock } = useAppShellStore();
  useLayoutEffect(() => chatDock.setOrganizationSlug("story"), [chatDock]);
  return children;
}

/** The web chat's agent changes the words of a picture, from the line under them. */
export const PictureAgent: Story = {
  args: { ...PictureLanguages.args, initialSelectedSourcePath: "onboarding/walkthrough.mp4" },
  parameters: {
    ...PictureLanguages.parameters,
    msw: {
      handlers: [
        ...pictureAgentMswHandlers,
        ...contentEditorPictureLanguagesMswHandlers,
        ...contentEditorActivityLogMswHandlers,
        ...contentEditorGlossaryConceptsMswHandlers,
        ...contentEditorMultilingualStoryMswHandlers,
      ],
    },
  },
  decorators: [
    (Story) => (
      <AppShellStoreProvider defaultNavigationGroups={[]}>
        <StoryWithChat>
          <Story />
        </StoryWithChat>
      </AppShellStoreProvider>
    ),
  ],
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Add text manually" }));
    await userEvent.type(canvas.getByRole("textbox", { name: "Source text 1" }), "Get started");
    const translation = canvas.getByRole("textbox", { name: /^Exact replacement 1/ });
    await userEvent.type(translation, "Bắt đầu sử dụng ngay hôm nay");
    await userEvent.type(
      canvas.getByRole("textbox", { name: "Ask the agent to change the words" }),
      "Make text 1 shorter{Enter}",
    );
    await expect(await canvas.findByText("Text 1 is shorter now.")).toBeVisible();
    await waitFor(() => expect(translation).toHaveValue("Bắt đầu ngay"));
    await expect(canvas.getByRole("button", { name: "Open chat" })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Undo, text 1" }));
    await expect(translation).toHaveValue("Bắt đầu sử dụng ngay hôm nay");
  },
};

/**
 * Every filter is in the one Filter menu, and those that are on stay in a row above the
 * strings. The project's server narrows the list, so here the strings stay the same.
 */
export const FilteredQueue: Story = {
  decorators: Docked.decorators,
  parameters: {
    msw: {
      handlers: [
        // Who "Translated by" lists.
        http.get("*/v1/orgs/:organizationSlug/members", () =>
          HttpResponse.json({
            members: [
              { userId: "user-linh", displayName: "Linh Tran", status: "active" },
              { userId: "user-sam", displayName: "Sam Keller", status: "active" },
            ],
          }),
        ),
        http.get("*/v1/orgs/:organizationSlug/projects/:projectId/jobs", () =>
          HttpResponse.json({
            jobs: [{ id: "job-1", inputPayload: { metadata: { title: "Dashboard to French" } } }],
          }),
        ),
      ],
    },
  },
  render: (args) => <StoryFilteredQueue {...args} />,
  args: {
    ...Docked.args,
    queueFilter: "needs_review",
    queueAdvanced: {
      translatedBy: "user:user-linh",
      excludeLabelMode: "exclude_any",
      excludeLabelIds: ["high-impact"],
    },
    queuePagination: {
      offset: 0,
      limit: 50,
      returnedCount: 24,
      totalCount: 24,
      hasMore: false,
      wordCount: 148,
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);

    await expect(await canvas.findByText("24 strings · 148 words")).toBeVisible();
    await userEvent.click(await canvas.findByRole("button", { name: "Filter queue 3" }));
    await userEvent.click(await page.findByRole("menuitem", { name: "Comments" }));
    await userEvent.click(await page.findByRole("menuitemradio", { name: "With comments" }));

    // It joins the filters that are on: nothing is replaced and there is no Apply button.
    await expect(canvas.getByRole("button", { name: "Filter queue 4" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}{Escape}");
    for (const name of [
      "Status: Not approved. Change",
      "Translated by: Linh Tran. Change",
      "Excluded labels: high-impact. Change",
    ]) {
      await expect(await canvas.findByRole("button", { name })).toBeInTheDocument();
    }
  },
};

/** Views people saved in this project, and the form for a new one. */
export const SavedViews: Story = {
  ...FilteredQueue,
  parameters: {
    msw: {
      handlers: [
        http.get("*/v1/orgs/:organizationSlug/saved-views", () =>
          HttpResponse.json({
            savedViews: [
              {
                id: "view-review",
                list: "content-editor",
                projectId: "project-1",
                name: "Waiting for review",
                description: "What Linh checks every morning",
                icon: { type: "icon", name: "eye", color: "peach" },
                state: { filter: "needs_review" },
                createdAt: "2026-12-24T00:00:00Z",
                updatedAt: "2026-12-24T00:00:00Z",
              },
            ],
          }),
        ),
        ...FilteredQueue.parameters!.msw.handlers,
      ],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole("button", { name: "Waiting for review" }));
    // Its filters replace the ones that were on.
    await expect(
      await canvas.findByRole("button", { name: "Status: Not approved. Change" }),
    ).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: /^Translated by/ })).toBeNull();

    await userEvent.click(canvas.getByRole("button", { name: "New view" }));
    await userEvent.type(await canvas.findByRole("textbox", { name: "View name" }), "Commented");
    await userEvent.click(canvas.getByRole("button", { name: "Filter queue 1" }));
    await userEvent.click(await page.findByRole("menuitem", { name: "Comments" }));
    await userEvent.click(await page.findByRole("menuitemradio", { name: "With comments" }));
    await userEvent.keyboard("{Escape}{Escape}");
    await expect(canvas.getByRole("button", { name: "Create view" })).toBeEnabled();
  },
};

export const NativeBranch: Story = {
  args: {
    ...Default.args,
    headerTrailing: (
      <BranchFilter
        allowAllBranches={false}
        branches={nativeProjectBranchesFixture}
        selectedBranch="main"
        onSelectedBranchChange={() => undefined}
      />
    ),
  },
  parameters: {
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: "/org/story/projects/story/files/content-editor",
        query: { branch: "main" },
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const branchLabel = canvas.getByText("Branch");
    const branchFilter = branchLabel.closest("div");
    if (!branchFilter) {
      throw new Error("Expected native branch filter in the CAT header");
    }

    await expect(within(branchFilter).getByRole("combobox")).toHaveTextContent("main");
    await expect(canvas.queryByText("All branches")).not.toBeInTheDocument();
  },
};

/** Hidden from a file's own menu, so the files panel says it. */
export const FileHidden: Story = {
  args: { ...Default.args, onSetFileHidden: async () => true },
  play: async ({ canvasElement }) => {
    const inTree = (selector: string) =>
      waitFor(() => {
        const found = canvasElement
          .querySelector("file-tree-container")
          ?.shadowRoot?.querySelector<HTMLElement>(selector);
        if (!found) throw new Error(`Expected ${selector} in the files panel`);
        return found;
      });
    await userEvent.hover(
      await inTree(`[data-source-path="${contentEditorPageShellInitialSourcePath}"]`),
    );
    // The file tree library names this button.
    await userEvent.click(await inTree('button[aria-label="Options"]'));
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(await page.findByRole("menuitem", { name: "Hide file" }));
    const panel = canvasElement.querySelector("aside") as HTMLElement;
    await waitFor(() =>
      expect(within(panel).getByText(/^Hid .* for everyone on this project$/)).toBeVisible(),
    );
  },
};

export const IntercomPushInHeader: Story = {
  args: {
    ...Default.args,
    headerTrailing: (
      <ContentEditorIntercomPushButton
        organizationSlug="story"
        projectId="story"
        canManageAutomations
        sourcePath="intercom/customer-support/reset-your-password.md"
      />
    ),
  },
  parameters: {
    msw: {
      handlers: [
        ...contentEditorDocumentMswHandlers,
        ...contentEditorOfficeMswHandlers,
        ...createContentEditorIntercomPushMswHandlers(),
      ],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The button shows at once and enables once it has checked the Intercom connection.
    const button = await canvas.findByRole("button", { name: "Push to Intercom" });
    await waitFor(() => expect(button).toBeEnabled());
  },
};

const longFilename = "international-checkout-payment-confirmation-messages.json";
const longPath = "packages/storefront/locales/en-US/" + longFilename;
export const LoadingLayout: Story = {
  args: { ...Default.args, simulateLoad: true, onQueueSearchChange: fn() },
  render: function LoadingLayout(args) {
    const [worst, setWorst] = useState(false);
    const entry = args.workspaceBySourcePath[contentEditorPageShellInitialSourcePath]!;
    return (
      <>
        <button
          className="fixed end-0 bottom-0 z-50 w-24 bg-background text-xs"
          onClick={() => setWorst(!worst)}
        >
          {worst ? "Demo data" : "Worst case"}
        </button>
        <ContentEditorPageShellStoryView
          key={String(worst)}
          {...args}
          {...(worst
            ? {
                initialSelectedSourcePath: longPath,
                files: [
                  { ...args.files[0]!, filename: longFilename, sourcePath: longPath },
                  ...args.files,
                ],
                workspaceBySourcePath: {
                  ...args.workspaceBySourcePath,
                  [longPath]: {
                    state: {
                      ...entry.state,
                      queueSegments: entry.state.queueSegments.map((segment) => ({
                        ...segment,
                        key:
                          "checkout.paymentConfirmation.internationalShippingAddress.validation.postalCodeRequired." +
                          segment.key,
                        sourcePath: longPath,
                      })),
                    },
                  },
                },
              }
            : {})}
        />
      </>
    );
  },
};
