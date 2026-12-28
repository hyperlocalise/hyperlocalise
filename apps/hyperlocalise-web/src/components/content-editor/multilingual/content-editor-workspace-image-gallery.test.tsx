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
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";
import { contentEditorSegmentsFixture } from "@/components/content-editor/shared/content-editor.fixture";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";

import { ContentEditorImageGenerationController } from "@/packages/content-editor/translating-images/image-generation-controller";
import { ContentEditorImageGenerationStore } from "@/packages/content-editor/translating-images/image-generation-store";
import { isAiCreditExhaustedError } from "@/lib/billing/ai-credit-refusal";
import type { ContentEditorMultilingualConfig } from "./content-editor-multilingual-config";
import { ContentEditorWorkspaceImageGallery } from "./content-editor-workspace-image-gallery";

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client: {}, loading: true }),
}));

const { targetQuery, prepareImageEdit } = vi.hoisted(() => ({
  targetQuery: vi.fn(),
  prepareImageEdit: vi.fn(),
}));
vi.mock("@/packages/content-editor/editing-images/image-edit-canvas", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/packages/content-editor/editing-images/image-edit-canvas")
  >()),
  prepareImageEdit,
}));
vi.mock("@/components/content-editor/project-file/use-content-editor-segment-target", () => ({
  useContentEditorSegmentTarget: targetQuery,
}));

const segment: ContentEditorSegment = {
  ...contentEditorSegmentsFixture[0],
  id: "hero",
  key: "hero.png",
  contentKind: "image_file",
  sourceText: "",
  sourceAssetUrl: "/api/orgs/acme/projects/p1/assets/hero",
};

function baseConfig(overrides: Partial<ContentEditorMultilingualConfig> = {}) {
  return {
    onSaveTranslation: vi.fn(),
    organizationSlug: "acme",
    projectId: "p1",
    sourcePath: "hero.png",
    sourceLocale: "en",
    targetLocales: ["fr", "de"],
    ...overrides,
  } satisfies ContentEditorMultilingualConfig;
}

function show(
  config: ContentEditorMultilingualConfig,
  onOpenTranslation = vi.fn<(segment: ContentEditorSegment, locale: string) => void>(),
  segments: ContentEditorSegment[] = [segment],
  generations = new ContentEditorImageGenerationStore(),
  generationController = new ContentEditorImageGenerationController(
    generations,
    isAiCreditExhaustedError,
  ),
) {
  const view = renderWithContentEditorProviders(
    <ContentEditorWorkspaceImageGallery
      config={config}
      segments={segments}
      generations={generations}
      generationController={generationController}
      onOpenTranslation={onOpenTranslation}
    />,
  );
  return { onOpenTranslation, ...view };
}

const preparedImage = new Blob(["prepared"], { type: "image/png" });
const preparedMask = new Blob(["mask"], { type: "image/png" });

beforeEach(() => {
  prepareImageEdit.mockResolvedValue({ image: preparedImage, mask: null });
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(new Response(new Blob(["current"], { type: "image/png" }))),
  );
  targetQuery.mockImplementation(({ targetLocale }: { targetLocale: string }) => ({
    data:
      targetLocale === "fr"
        ? { text: "", isApproved: true, targetAssetUrl: "/assets/hero-fr.png" }
        : undefined,
    isPending: false,
    isError: false,
    refetch: vi.fn(),
  }));
});

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("multilingual image gallery", () => {
  it("shows the original next to every locale's image", () => {
    show(baseConfig());

    expect(screen.getByText("Original")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "French image" })).toHaveAttribute(
      "src",
      "/assets/hero-fr.png",
    );
    expect(screen.getByText("Approved")).toBeInTheDocument();
    expect(screen.getByText("Not localised yet")).toBeInTheDocument();
    expect(targetQuery).toHaveBeenCalledWith(
      expect.objectContaining({ targetLocale: "de", externalStringId: "hero", priority: false }),
    );
  });

  it("marks only the images made from an earlier source image", () => {
    targetQuery.mockImplementation(({ targetLocale }: { targetLocale: string }) => ({
      data: {
        text: "",
        isApproved: false,
        targetAssetUrl: `/assets/hero-${targetLocale}.png`,
        sourceOutdated: targetLocale === "fr",
      },
      isPending: false,
      isError: false,
      refetch: vi.fn(),
    }));
    show(baseConfig());

    expect(screen.getAllByText("Source changed")).toHaveLength(1);
  });

  it("shows the loading card while a locale generates and clears it when done", async () => {
    let finish!: () => void;
    const onRegenerateImage = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const user = userEvent.setup();
    show(baseConfig({ onRegenerateImage }));

    await user.click(screen.getByRole("button", { name: "Localise image for German" }));

    expect(onRegenerateImage).toHaveBeenCalledWith(segment, "de", {
      signal: expect.any(AbortSignal),
    });
    expect(screen.getByRole("progressbar", { name: "Generating image" })).toBeInTheDocument();
    expect(screen.getByText("Localising 1 image…")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Localise image for German" })).toBeDisabled();

    finish();
    // The card stays up a moment for the new image to reveal, then gives way when none arrives.
    await waitFor(() => expect(screen.queryByRole("progressbar")).not.toBeInTheDocument(), {
      timeout: 4_000,
    });
  });

  it("keeps generation progress after the gallery remounts on the same store", async () => {
    const generations = new ContentEditorImageGenerationStore();
    let finish!: () => void;
    const onRegenerateImage = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const user = userEvent.setup();
    const { unmount } = show(baseConfig({ onRegenerateImage }), undefined, [segment], generations);

    await user.click(screen.getByRole("button", { name: "Localise image for German" }));
    expect(screen.getByRole("progressbar", { name: "Generating image" })).toBeInTheDocument();

    unmount();
    show(baseConfig({ onRegenerateImage }), undefined, [segment], generations);

    expect(screen.getByRole("progressbar", { name: "Generating image" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Localise image for German" })).toBeDisabled();
    expect(onRegenerateImage).toHaveBeenCalledTimes(1);

    finish();
    // The card stays up a moment for the new image to reveal, then gives way when none arrives.
    await waitFor(() => expect(screen.queryByRole("progressbar")).not.toBeInTheDocument(), {
      timeout: 4_000,
    });
  });

  it("reports a failed generation on that locale's card", async () => {
    const onRegenerateImage = vi.fn().mockRejectedValue(new Error("unavailable"));
    const user = userEvent.setup();
    show(baseConfig({ onRegenerateImage }));

    await user.click(screen.getByRole("button", { name: "Regenerate image for French" }));
    await user.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Regenerate" }),
    );

    expect(onRegenerateImage).toHaveBeenCalledWith(segment, "fr", {
      force: true,
      signal: expect.any(AbortSignal),
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't localise this image. Try again.",
    );
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("asks before regenerating an approved image and skips when cancelled", async () => {
    const onRegenerateImage = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    show(baseConfig({ onRegenerateImage }));

    await user.click(screen.getByRole("button", { name: "Regenerate image for French" }));
    expect(screen.getByRole("alertdialog")).toHaveTextContent("Replace the approved French image?");
    expect(onRegenerateImage).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onRegenerateImage).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("does not request targets for non-image segments in a mixed queue", () => {
    const copy: ContentEditorSegment = {
      ...contentEditorSegmentsFixture[0],
      id: "headline",
      key: "headline",
      contentKind: "text",
      sourcePath: "locales/en.json",
    };
    const video: ContentEditorSegment = {
      ...contentEditorSegmentsFixture[0],
      id: "promo",
      key: "promo.mp4",
      contentKind: "video_file",
      sourcePath: "promo.mp4",
    };
    show(baseConfig(), undefined, [copy, segment, video]);

    expect(targetQuery).toHaveBeenCalledTimes(2);
    expect(targetQuery).toHaveBeenCalledWith(expect.objectContaining({ externalStringId: "hero" }));
    expect(targetQuery).not.toHaveBeenCalledWith(
      expect.objectContaining({ externalStringId: "headline" }),
    );
    expect(targetQuery).not.toHaveBeenCalledWith(
      expect.objectContaining({ externalStringId: "promo" }),
    );
    expect(screen.queryByText("headline")).not.toBeInTheDocument();
  });

  it("hides generation and edits without edit access and still opens a locale's copy", async () => {
    const user = userEvent.setup();
    const { onOpenTranslation } = show(
      baseConfig({ canEdit: false, onRegenerateImage: vi.fn(), onEditImage: vi.fn() }),
    );

    expect(screen.queryByRole("button", { name: /Localise image for/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Markup" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Edit copy in the German image/ }));
    expect(onOpenTranslation).toHaveBeenCalledWith(segment, "de");
  });

  it("offers AI edits only on locales that already have an image", () => {
    show(baseConfig({ onRegenerateImage: vi.fn(), onEditImage: vi.fn() }));

    const french = screen.getByRole("group", { name: "Image actions for French" });
    const german = screen.getByRole("group", { name: "Image actions for German" });
    for (const name of ["Markup", "Comment", "Remove BG", "Erase"]) {
      expect(within(french).getByRole("button", { name })).toBeEnabled();
      expect(within(german).queryByRole("button", { name })).not.toBeInTheDocument();
    }
  });

  it("asks before removing the background of an approved image, then edits the current image", async () => {
    const user = userEvent.setup();
    const onEditImage = vi.fn().mockResolvedValue(undefined);
    show(baseConfig({ onEditImage }));

    const french = screen.getByRole("group", { name: "Image actions for French" });
    await user.click(within(french).getByRole("button", { name: "Remove BG" }));
    const dialog = screen.getByRole("alertdialog");
    expect(dialog).toHaveTextContent("Edit the approved French image?");
    expect(onEditImage).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole("button", { name: "Edit image" }));

    await waitFor(() => expect(onEditImage).toHaveBeenCalledTimes(1));
    expect(fetch).toHaveBeenCalledWith("/assets/hero-fr.png", expect.anything());
    expect(prepareImageEdit).toHaveBeenCalledWith(expect.any(Blob), { kind: "removeBackground" });
    expect(onEditImage).toHaveBeenCalledWith(segment, "fr", {
      request: { kind: "removeBackground" },
      image: preparedImage,
      mask: null,
      force: true,
      signal: expect.any(AbortSignal),
    });
  });

  it("draws an erase on the image and sends its mask", async () => {
    const user = userEvent.setup();
    const onEditImage = vi.fn().mockResolvedValue(undefined);
    prepareImageEdit.mockResolvedValue({ image: preparedImage, mask: preparedMask });
    targetQuery.mockImplementation(({ targetLocale }: { targetLocale: string }) => ({
      data:
        targetLocale === "fr"
          ? { text: "", isApproved: false, targetAssetUrl: "/assets/hero-fr.png" }
          : undefined,
      isPending: false,
      isError: false,
      refetch: vi.fn(),
    }));
    show(baseConfig({ onEditImage }));

    const french = screen.getByRole("group", { name: "Image actions for French" });
    await user.click(within(french).getByRole("button", { name: "Erase" }));
    const apply = screen.getByRole("button", { name: "Erase" });
    expect(apply).toBeDisabled();

    const overlay = screen.getByTestId("image-edit-overlay");
    overlay.setPointerCapture = vi.fn();
    await user.pointer([
      { keys: "[MouseLeft>]", target: overlay, coords: { clientX: 10, clientY: 10 } },
      { target: overlay, coords: { clientX: 20, clientY: 20 } },
      { keys: "[/MouseLeft]", target: overlay },
    ]);
    await user.click(apply);

    await waitFor(() => expect(onEditImage).toHaveBeenCalledTimes(1));
    expect(prepareImageEdit).toHaveBeenCalledWith(
      expect.any(Blob),
      expect.objectContaining({ kind: "erase", strokes: [expect.any(Object)] }),
    );
    expect(onEditImage).toHaveBeenCalledWith(segment, "fr", {
      request: { kind: "erase" },
      image: preparedImage,
      mask: preparedMask,
      force: undefined,
      signal: expect.any(AbortSignal),
    });
    expect(screen.queryByTestId("image-edit-overlay")).not.toBeInTheDocument();
  });
});
