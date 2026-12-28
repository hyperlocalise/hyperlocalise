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

import type { ReactElement } from "react";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  contentEditorImageFileIntelligenceFixture,
  createCatDocumentFileWorkspaceState,
  createCatImageFileSegment,
  createCatImageFileWorkspaceState,
  createCatVideoFileWorkspaceState,
} from "@/components/content-editor/file-view/content-editor-file-view.fixture";
import { toQueueSegment } from "@/components/content-editor/workspace/store/content-editor-segment-view";
import { ContentEditorQueueToolbarHost } from "@/components/content-editor/queue/content-editor-queue-toolbar-host";
import {
  contentEditorSegmentsFixture,
  createContentEditorWorkspaceState,
  mockValidateFormat,
} from "@/components/content-editor/shared/content-editor.fixture";
import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";

import { createContentEditorLoadingWorkspaceState } from "@/components/content-editor/project-file/project-file-content-editor-mapper";

import { ContentEditorWorkspaceContainer } from "./content-editor-workspace-container";
import { createContentEditorLayoutPreset } from "@/packages/content-editor/arranging-panels/starting-layouts";
import { contentEditorLayoutStorageKey } from "@/packages/content-editor/arranging-panels/layout-model";
import { markContentEditorFirstRunSeen } from "./store/content-editor-guidance-store.fixture";

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client: {}, loading: true }),
}));

async function waitForTargetEditor() {
  return waitFor(() =>
    document.querySelector('[aria-label="Target translation"][contenteditable="true"]'),
  );
}

function createUiCatWorkspaceState() {
  return createContentEditorWorkspaceState({
    selectedSegmentId: "seg-02",
    segments: contentEditorSegmentsFixture.filter((segment) =>
      ["seg-01", "seg-02", "seg-03"].includes(segment.id),
    ),
  });
}

/** The docked panel that holds the heading, such as the file preview beside the editor. */
function filePreviewPanelElement(heading: RegExp) {
  const panel = screen
    .getByRole("heading", { name: heading })
    .closest<HTMLElement>('[role="tabpanel"]');
  if (!panel) {
    throw new Error("The heading isn't in a docked panel.");
  }
  return panel;
}

function filePreviewPanel(heading: RegExp) {
  return within(filePreviewPanelElement(heading));
}

function renderCatWorkspace(ui: ReactElement) {
  return renderWithContentEditorProviders(
    <div style={{ height: "900px", width: "1280px" }} className="bg-background text-foreground">
      {ui}
    </div>,
  );
}

/** The string editor's Approve; the Visual layout's file preview, drawn first, has one of its own. */
function editorApprove() {
  const buttons = screen.getAllByRole("button", { name: /^Approve/i });
  return buttons[buttons.length - 1]!;
}

describe("ContentEditorWorkspaceContainer UI", () => {
  beforeEach(() => {
    localStorage.clear();
    // The first-run card is a modal; these tests are about the workspace behind it.
    markContentEditorFirstRunSeen();
  });

  it("renders the docked editor panels on desktop", async () => {
    renderCatWorkspace(
      <ContentEditorWorkspaceContainer
        initialState={createUiCatWorkspaceState()}
        layoutPreset="visual"
        services={{ validateFormat: mockValidateFormat }}
      />,
    );

    expect(await screen.findByRole("region", { name: "Editor panels" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Edit string" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "TM" })).toBeInTheDocument();
    await waitFor(() => expect(editorApprove()).toBeInTheDocument());
    expect(
      screen.getByText("Dashboard card showing how many reviews still need approval."),
    ).toBeInTheDocument();
  });

  it("uses a TM match with Alt+1 while the TM panel's sidebar is collapsed", async () => {
    const user = userEvent.setup();
    const match = {
      id: "tm-shortcut",
      sourceText: "Dashboard card showing how many reviews still need approval.",
      targetText: "Bản dịch từ bộ nhớ dịch",
      matchPercent: 95,
    };
    // The Visual layout with its right sidebar, where TM docks, collapsed: the TM panel
    // never mounts.
    const layout = createContentEditorLayoutPreset("visual", "strings");
    const collapseRight = (node: Record<string, unknown>): Record<string, unknown> => ({
      ...node,
      ...(node.tabPlacement === "right" ? { collapsed: true } : {}),
      ...(Array.isArray(node.children)
        ? { children: node.children.map((child) => collapseRight(child)) }
        : {}),
    });
    window.localStorage.setItem(
      contentEditorLayoutStorageKey("strings"),
      JSON.stringify({ ...layout, root: collapseRight(layout.root as Record<string, unknown>) }),
    );
    renderCatWorkspace(
      <ContentEditorWorkspaceContainer
        initialState={createUiCatWorkspaceState()}
        services={{
          validateFormat: mockValidateFormat,
          lookupSegmentConcordance: async () => ({
            glossaryTerms: [],
            translationMemoryMatches: [match],
          }),
        }}
      />,
    );
    expect(await screen.findByRole("region", { name: "Editor panels" })).toBeInTheDocument();
    await waitForTargetEditor();

    // The match loads; 1–3 then use it though no TM panel is on screen.
    await waitFor(async () => {
      await user.keyboard("{Alt>}1{/Alt}");
      // The editor marks up the text, so read it whole.
      expect(document.body.textContent).toContain(match.targetText);
    });
  });

  it("plays a Lottie file's animation in the Screenshots panel", async () => {
    const user = userEvent.setup();
    const state = createUiCatWorkspaceState();
    const fetchSource = vi.fn(async () => new Response("{}", { status: 404 }));
    vi.stubGlobal("fetch", fetchSource);
    renderCatWorkspace(
      <ContentEditorWorkspaceContainer
        initialState={{
          ...state,
          fileContext: { ...state.fileContext, lottieSourceUrl: "/assets/welcome.json" },
        }}
        layoutPreset="visual"
        services={{ validateFormat: mockValidateFormat }}
      />,
    );
    await screen.findByRole("region", { name: "Editor panels" });
    await user.click(screen.getByRole("tab", { name: "Screenshots" }));

    expect(await screen.findByRole("heading", { name: "Animation preview" })).toBeInTheDocument();
    expect(fetchSource).toHaveBeenCalledWith("/assets/welcome.json", { credentials: "include" });
    vi.unstubAllGlobals();
  });

  it("lets reviewers set a character limit on native projects", async () => {
    const user = userEvent.setup();
    const onSetMaxLength = vi.fn().mockResolvedValue(undefined);

    renderCatWorkspace(
      <ContentEditorWorkspaceContainer
        initialState={createUiCatWorkspaceState()}
        layoutPreset="visual"
        editing={{ onSetMaxLength }}
        services={{ validateFormat: mockValidateFormat }}
      />,
    );

    await user.click(await screen.findByRole("tab", { name: "Key details" }));
    await user.click(await screen.findByRole("button", { name: "Set character limit" }));
    const input = await screen.findByRole("textbox", { name: "Character limit" });
    await user.clear(input);
    await user.type(input, "32");
    await user.tab();

    await waitFor(() => {
      expect(onSetMaxLength).toHaveBeenCalledWith("seg-02", 32);
    });
  });

  it("opens on the given layout without reading or changing this browser's saved layout", async () => {
    const saved = JSON.stringify(createContentEditorLayoutPreset("review", "strings"));
    window.localStorage.setItem(contentEditorLayoutStorageKey("strings"), saved);

    renderCatWorkspace(
      <ContentEditorWorkspaceContainer
        initialState={createUiCatWorkspaceState()}
        layoutPreset="visual"
        services={{ validateFormat: mockValidateFormat }}
      />,
    );

    // Visual shows the file beside the string editor; Review would open on the grid.
    expect(await screen.findByRole("tab", { name: "File preview" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Edit string" })).toBeInTheDocument();
    expect(window.localStorage.getItem(contentEditorLayoutStorageKey("strings"))).toBe(saved);
  });

  it("shows an empty queue state when there are no segments", () => {
    renderCatWorkspace(
      <ContentEditorWorkspaceContainer
        initialState={createContentEditorWorkspaceState({ segments: [], selectedSegmentId: "" })}
      />,
    );

    expect(screen.getByText("No strings in queue.")).toBeInTheDocument();
  });

  it("shows extracting copy while source-file ingest is still pending", () => {
    renderCatWorkspace(
      <ContentEditorWorkspaceContainer
        initialState={createContentEditorWorkspaceState({
          segments: [],
          selectedSegmentId: "",
          fileContext: { ingestState: "pending" },
        })}
      />,
    );

    expect(screen.getByText("Extracting strings…")).toBeInTheDocument();
    expect(screen.queryByText("No strings in queue.")).not.toBeInTheDocument();
  });

  it("shows ingest errors instead of an empty queue", () => {
    renderCatWorkspace(
      <ContentEditorWorkspaceContainer
        initialState={createContentEditorWorkspaceState({
          segments: [],
          selectedSegmentId: "",
          fileContext: { ingestState: "failed", ingestError: "sandbox install failed" },
        })}
      />,
    );

    expect(
      screen.getByText("String extraction failed: sandbox install failed"),
    ).toBeInTheDocument();
    expect(screen.queryByText("No strings in queue.")).not.toBeInTheDocument();
  });

  it("shows the editor skeleton while a file loads on a layout without the grid", () => {
    renderCatWorkspace(
      <ContentEditorWorkspaceContainer
        initialState={createContentEditorLoadingWorkspaceState({
          sourcePath: "app/dashboard/index.tsx",
          sourceLocale: "en-US",
          targetLocale: "vi",
        })}
        layoutPreset="visual"
        isTranslationViewLoading
      />,
    );

    expect(screen.getAllByLabelText("Loading editor").length).toBeGreaterThan(0);
    expect(screen.queryByLabelText("Loading queue")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Loading strings")).not.toBeInTheDocument();
  });

  it("shows the compact editor skeleton while a file loads on a narrow viewport", () => {
    const originalMatchMedia = window.matchMedia;
    const matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes("max-width"),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
    window.matchMedia = matchMedia;

    try {
      renderCatWorkspace(
        <ContentEditorWorkspaceContainer
          initialState={createContentEditorLoadingWorkspaceState({
            sourcePath: "app/dashboard/index.tsx",
            sourceLocale: "en-US",
            targetLocale: "vi",
          })}
          layoutPreset="visual"
          isTranslationViewLoading
        />,
      );

      expect(screen.getByLabelText("Loading editor")).toBeInTheDocument();
      expect(screen.queryByLabelText("Loading queue")).not.toBeInTheDocument();
      expect(screen.queryByText("No strings in queue.")).not.toBeInTheDocument();
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it("shows the side-by-side translation skeleton while a file loads", () => {
    renderCatWorkspace(
      <ContentEditorWorkspaceContainer
        initialState={createContentEditorLoadingWorkspaceState({
          sourcePath: "app/dashboard/index.tsx",
          sourceLocale: "en-US",
          targetLocale: "vi",
        })}
        layoutPreset="sidebars"
        isTranslationViewLoading
      />,
    );

    expect(screen.getByText("Source")).toBeInTheDocument();
    expect(screen.getByText("Translation")).toBeInTheDocument();
    expect(screen.getByText("en-US")).toBeInTheDocument();
    expect(screen.getByText("vi")).toBeInTheDocument();
    expect(screen.queryByText("Key & context")).not.toBeInTheDocument();
    const grid = screen.getByLabelText("Loading strings");
    expect(grid.closest("[data-tabset-id]")).toHaveAttribute("data-tabset-id", "center");
    const dock = grid.closest("[data-workspace]");
    expect(dock?.querySelector('[data-tab-id="files"]')).toBeInTheDocument();
    expect(dock?.querySelector('[data-tab-id="tm"]')).toBeInTheDocument();
    expect(dock?.closest("[inert]")).toBeInTheDocument();
    expect(screen.queryByLabelText("Loading queue")).not.toBeInTheDocument();
    expect(screen.queryByText("No strings in queue.")).not.toBeInTheDocument();
  });

  it("calls approve after editing the target translation", async () => {
    const user = userEvent.setup();
    const onApprove = vi.fn().mockResolvedValue("reviewed");

    renderCatWorkspace(
      <ContentEditorWorkspaceContainer
        initialState={createUiCatWorkspaceState()}
        layoutPreset="visual"
        review={{ onApprove }}
        services={{ validateFormat: mockValidateFormat }}
      />,
    );

    const targetEditor = (await waitForTargetEditor()) as HTMLElement;
    await user.click(targetEditor);
    await user.keyboard("{Control>}a{/Control}Updated translation");
    await user.click(editorApprove());

    await waitFor(() =>
      expect(onApprove).toHaveBeenCalledWith(
        "seg-02",
        "Updated translation",
        expect.objectContaining({ formatChecks: expect.any(Array) }),
      ),
    );
  });

  it("approves with Ctrl+Enter while typing in the comfortable target editor", async () => {
    const user = userEvent.setup();
    const onApprove = vi.fn().mockResolvedValue("reviewed");

    renderCatWorkspace(
      <ContentEditorWorkspaceContainer
        initialState={createUiCatWorkspaceState()}
        layoutPreset="visual"
        review={{ onApprove }}
        services={{ validateFormat: mockValidateFormat }}
      />,
    );

    const targetEditor = (await waitForTargetEditor()) as HTMLElement;
    await user.click(targetEditor);
    await user.keyboard("{Control>}a{/Control}Saved via shortcut");
    await waitFor(() => expect(editorApprove()).not.toBeDisabled());
    await user.keyboard("{Control>}{Enter}{/Control}");

    await waitFor(() =>
      expect(onApprove).toHaveBeenCalledWith(
        "seg-02",
        "Saved via shortcut",
        expect.objectContaining({ formatChecks: expect.any(Array) }),
      ),
    );
  });

  it("applies AI suggestions from the editor recommendation panel", async () => {
    const user = userEvent.setup();
    const onUseAiSuggestion = vi.fn();

    renderCatWorkspace(
      <ContentEditorWorkspaceContainer
        initialState={createUiCatWorkspaceState()}
        layoutPreset="visual"
        editing={{ onUseAiSuggestion }}
        services={{
          validateFormat: mockValidateFormat,
          generateAiRecommendation: async () => ({
            aiSuggestion: "Thẻ trên bảng điều khiển hiển thị số lượng đánh giá cần phê duyệt.",
          }),
        }}
      />,
    );

    const aiPanel = screen.getByText("AI recommendation").closest("aside");
    expect(aiPanel).toBeTruthy();

    await user.click(within(aiPanel as HTMLElement).getByRole("button", { name: "Use" }));

    expect(onUseAiSuggestion).toHaveBeenCalledWith("seg-02");
  });

  it("uses compact tabs on narrow viewports", async () => {
    const user = userEvent.setup();
    const originalMatchMedia = window.matchMedia;
    const matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes("max-width"),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
    window.matchMedia = matchMedia;

    try {
      renderCatWorkspace(
        <ContentEditorWorkspaceContainer
          initialState={createUiCatWorkspaceState()}
          services={{ validateFormat: mockValidateFormat }}
        />,
      );

      await waitFor(() => expect(screen.getByRole("tab", { name: "Edit" })).toBeInTheDocument());
      expect(screen.getByRole("tab", { name: "Queue" })).toBeInTheDocument();
      expect(screen.getByRole("tab", { name: "AI" })).toBeInTheDocument();

      await user.click(screen.getByRole("tab", { name: "Queue" }));
      expect(screen.getByRole("tab", { name: "Queue" })).toHaveAttribute("aria-selected", "true");
      expect(
        screen.queryByRole("separator", { name: "Resize queue panel" }),
      ).not.toBeInTheDocument();
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it("shows generation progress only for the image being generated", async () => {
    const generating = createCatImageFileSegment();
    const other = createCatImageFileSegment({
      id: "seg-image-banner",
      index: 2,
      key: "marketing/banner.png",
      sourceText: "marketing/banner.png",
      sourcePath: "marketing/banner.png",
      contextLabel: "Banner image",
    });
    const segments = [generating, other];
    renderCatWorkspace(
      <ContentEditorWorkspaceContainer
        initialState={createContentEditorWorkspaceState({
          segments,
          queueSegments: segments.map(toQueueSegment),
          selectedSegmentId: generating.id,
          intelligence: contentEditorImageFileIntelligenceFixture,
          segmentIntelligence: {
            [generating.id]: contentEditorImageFileIntelligenceFixture,
            [other.id]: contentEditorImageFileIntelligenceFixture,
          },
          fileContext: {
            sourcePath: generating.sourcePath ?? "marketing/hero.png",
            filename: "hero.png",
            sourceLocale: "en-US",
            targetLocale: "vi",
            providerKind: null,
            canEditTranslations: true,
            canAddComments: true,
          },
        })}
        layoutPreset="visual"
        isImageGenerating
        generatingImageSegmentId={generating.id}
        editing={{
          onRegenerateImage: vi.fn(),
          onUploadImage: vi.fn(),
        }}
      />,
    );

    // The preview and the editor beside it both show the image being generated.
    expect(
      (await screen.findAllByRole("progressbar", { name: "Generating image" })).length,
    ).toBeGreaterThan(0);
  });

  it("does not show generation progress for another image in the same locale", async () => {
    const generating = createCatImageFileSegment();
    const selected = createCatImageFileSegment({
      id: "seg-image-banner",
      index: 2,
      key: "marketing/banner.png",
      sourceText: "marketing/banner.png",
      sourcePath: "marketing/banner.png",
      contextLabel: "Banner image",
    });
    const segments = [generating, selected];
    renderCatWorkspace(
      <ContentEditorWorkspaceContainer
        initialState={createContentEditorWorkspaceState({
          segments,
          queueSegments: segments.map(toQueueSegment),
          selectedSegmentId: selected.id,
          intelligence: contentEditorImageFileIntelligenceFixture,
          segmentIntelligence: {
            [generating.id]: contentEditorImageFileIntelligenceFixture,
            [selected.id]: contentEditorImageFileIntelligenceFixture,
          },
          fileContext: {
            sourcePath: selected.sourcePath ?? "marketing/banner.png",
            filename: "banner.png",
            sourceLocale: "en-US",
            targetLocale: "vi",
            providerKind: null,
            canEditTranslations: true,
            canAddComments: true,
          },
        })}
        layoutPreset="visual"
        isImageGenerating
        generatingImageSegmentId={generating.id}
        editing={{
          onRegenerateImage: vi.fn(),
          onUploadImage: vi.fn(),
        }}
      />,
    );

    await waitFor(() =>
      expect(screen.getByRole("heading", { name: /Localised · Vietnamese/i })).toBeInTheDocument(),
    );
    expect(screen.queryByRole("progressbar", { name: "Generating image" })).not.toBeInTheDocument();
    expect(screen.getByAltText("Localised image")).toBeInTheDocument();
  });

  it("renders File view for an image file segment", async () => {
    renderCatWorkspace(
      <ContentEditorWorkspaceContainer
        initialState={createCatImageFileWorkspaceState()}
        layoutPreset="visual"
        editing={{
          onRegenerateImage: vi.fn(),
          onUploadImage: vi.fn(),
        }}
      />,
    );

    await waitFor(() =>
      expect(screen.getByRole("heading", { name: /Localised · Vietnamese/i })).toBeInTheDocument(),
    );
    const preview = filePreviewPanel(/Original · English/i);
    expect(preview.getByText("marketing/hero.png")).toBeInTheDocument();
    expect(preview.getByAltText("Localised image")).toBeInTheDocument();
    expect(preview.getByAltText("Original image")).toBeInTheDocument();
    expect(preview.getByText("Upload localised image")).toBeInTheDocument();
    expect(preview.getByRole("button", { name: /^Approve$/i })).toBeEnabled();
  });

  it("renders File view for a video file segment", async () => {
    renderCatWorkspace(
      <ContentEditorWorkspaceContainer
        initialState={createCatVideoFileWorkspaceState()}
        layoutPreset="visual"
        editing={{
          onRegenerateImage: vi.fn(),
          onUploadImage: vi.fn(),
        }}
      />,
    );

    await waitFor(() =>
      expect(screen.getByRole("heading", { name: /Localised · Vietnamese/i })).toBeInTheDocument(),
    );
    const preview = filePreviewPanel(/Original · English/i);
    expect(preview.getByRole("tab", { name: "Sound" })).toBeInTheDocument();
    expect(preview.getByText("onboarding/walkthrough.mp4")).toBeInTheDocument();
    expect(filePreviewPanelElement(/Original · English/i).querySelectorAll("video")).toHaveLength(
      2,
    );
    expect(preview.getByText("Upload translated file")).toBeInTheDocument();
    expect(preview.getByRole("button", { name: /^Approve$/i })).toBeEnabled();
  });

  it("translates a document's blocks without the selected string's terms and memory", async () => {
    const user = userEvent.setup();
    const generateAiRecommendation = vi
      .fn()
      .mockResolvedValue({ aiSuggestion: "Bonjour", aiReasoning: "" });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("Open the workspace.\n\nInvite your team.\n")),
    );
    try {
      const initialState = createCatDocumentFileWorkspaceState({
        sourceAssetUrl: "https://files.example.test/intro.md",
        targetAssetUrl: "https://files.example.test/intro.vi.md",
      });
      const matches = {
        ...initialState.intelligence,
        glossaryTerms: [
          {
            id: "term-1",
            source: "workspace",
            target: "không gian",
            approved: true,
            forbidden: false,
          },
        ],
        translationMemoryMatches: [
          { id: "tm-1", sourceText: "Open", targetText: "Mở", matchPercent: 80 },
        ],
      };
      renderCatWorkspace(
        <ContentEditorWorkspaceContainer
          initialState={{
            ...initialState,
            intelligence: matches,
            segmentIntelligence: { [initialState.selectedSegmentId]: matches },
          }}
          layoutPreset="visual"
          editing={{ onUploadImage: vi.fn() }}
          services={{
            generateAiRecommendation,
            lookupSegmentConcordance: async () => ({
              glossaryTerms: matches.glossaryTerms,
              translationMemoryMatches: matches.translationMemoryMatches,
            }),
          }}
        />,
      );

      await user.click(await screen.findByRole("button", { name: "Translate document" }));
      await user.click(await screen.findByRole("button", { name: "Translate" }));

      await waitFor(() => expect(generateAiRecommendation).toHaveBeenCalledTimes(2));
      // The service looks up each block's own when it is sent none.
      for (const [, , intelligence] of generateAiRecommendation.mock.calls) {
        expect(intelligence).toMatchObject({ glossaryTerms: [], translationMemoryMatches: [] });
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("hides queue toolbar controls in file view", async () => {
    renderCatWorkspace(
      <>
        <ContentEditorQueueToolbarHost />
        <ContentEditorWorkspaceContainer
          initialState={createCatImageFileWorkspaceState()}
          layoutPreset="visual"
          editing={{
            onRegenerateImage: vi.fn(),
            onUploadImage: vi.fn(),
          }}
        />
      </>,
    );

    await waitFor(() =>
      expect(screen.getByRole("heading", { name: /Localised · Vietnamese/i })).toBeInTheDocument(),
    );

    expect(screen.queryByRole("button", { name: /^Filter queue/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Show multi-select")).not.toBeInTheDocument();
    // The View menu stays: it arranges the docked panels.
    expect(screen.getByRole("button", { name: "View options" })).toBeInTheDocument();
  });

  it("shows All languages as unavailable when no multilingual configuration is given", async () => {
    renderCatWorkspace(
      <ContentEditorWorkspaceContainer
        initialState={createUiCatWorkspaceState()}
        layoutPreset="all-languages"
        services={{ validateFormat: mockValidateFormat }}
      />,
    );

    expect(await screen.findByText("Not available for this file")).toBeInTheDocument();
  });

  it("shows All languages when a multilingual configuration is given", async () => {
    renderCatWorkspace(
      <ContentEditorWorkspaceContainer
        initialState={createUiCatWorkspaceState()}
        layoutPreset="all-languages"
        multilingual={{
          organizationSlug: "acme",
          projectId: "proj_1",
          sourcePath: "locales/en-US.json",
          sourceLocale: "en-US",
          targetLocales: ["vi", "fr-FR"],
        }}
        services={{ validateFormat: mockValidateFormat }}
      />,
    );

    expect(await screen.findByRole("tab", { name: "All languages" })).toBeInTheDocument();
    expect(screen.queryByText("Not available for this file")).not.toBeInTheDocument();
  });

  it("toggles selection mode from the queue toolbar", async () => {
    const user = userEvent.setup();

    renderCatWorkspace(
      <>
        <ContentEditorQueueToolbarHost />
        <ContentEditorWorkspaceContainer initialState={createUiCatWorkspaceState()} />
      </>,
    );

    const selectToggle = await screen.findByRole("button", { name: "Select" });
    expect(selectToggle).toHaveAttribute("aria-pressed", "false");

    await user.click(selectToggle);
    expect(selectToggle).toHaveAttribute("aria-pressed", "true");

    await user.click(selectToggle);
    expect(selectToggle).toHaveAttribute("aria-pressed", "false");
  });

  it("keeps the saved selection mode preference when the workspace opens", async () => {
    window.localStorage.setItem("content-editor-queue:selection-mode:v1", "true");

    renderCatWorkspace(
      <>
        <ContentEditorQueueToolbarHost />
        <ContentEditorWorkspaceContainer initialState={createUiCatWorkspaceState()} />
      </>,
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Select" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
    });
  });
});
