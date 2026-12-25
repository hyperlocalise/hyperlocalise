// @vitest-environment happy-dom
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
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";
import { ok } from "@/lib/primitives/result/results";
import type { ContentEditorVisualContextVideoLoader } from "@/packages/content-editor/previewing-strings/preview-loaders";
import { videoAssetFixture } from "@/packages/content-editor/previewing-strings/video-preview.fixture";
import { videoFixture } from "@/packages/screenshots/timing-video-strings/capture-video.fixture";

import { ContentEditorDetailsVisualSection } from "./content-editor-details-section-views";

afterEach(cleanup);

async function player() {
  return (await screen.findByLabelText("Recording: Product tour")) as HTMLVideoElement;
}

describe("ContentEditorDetailsVisualSection with a recording", () => {
  it("keeps the player and its choices while the next string's context loads", async () => {
    const loadVideo = vi.fn<ContentEditorVisualContextVideoLoader>(async () => ok(videoFixture()));
    // Each lookup signs new links.
    const assets = (link: string) => [
      videoAssetFixture({ fallbackImageUrl: link }),
      videoAssetFixture({ captureId: "capture-2", revisionId: "revision-2", screenId: "b" }),
    ];
    const section = (
      key: string,
      context: ReturnType<typeof assets> | null,
      isVisualContextLoading = false,
    ) => (
      <ContentEditorDetailsVisualSection
        intelligence={{
          glossaryTerms: [],
          translationMemoryMatches: [],
          ...(context ? { visualContext: { screenshots: [], assets: context } } : {}),
        }}
        isVisualContextLoading={isVisualContextLoading}
        showVisualContext
        segmentId={key}
        segmentKey={key}
        sourceText="Tap Continue"
        targetText="Touchez Continuer"
        sourceLocale="en"
        targetLocale="fr"
        loadVisualContextVideo={loadVideo}
      />
    );
    const { rerender } = renderWithContentEditorProviders(section("srt.0002", assets("a")));
    const video = await player();
    fireEvent.click(screen.getByRole("button", { name: "Source" }));

    rerender(section("srt.0003", null, true));
    expect(await player()).toBe(video);
    // The last string's time is not shown as the new string's.
    expect(screen.queryByText("Caption")).toBeNull();

    rerender(section("srt.0003", assets("b").toReversed()));
    expect(await player()).toBe(video);
    expect(video.currentTime).toBe(3);
    expect(screen.getByRole("button", { name: "Source" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    expect(loadVideo).toHaveBeenCalledOnce();

    // A string that is in no recording takes the player away.
    rerender(section("other", null, true));
    rerender(section("other", []));
    expect(screen.queryByLabelText("Recording: Product tour")).toBeNull();
  });
});
