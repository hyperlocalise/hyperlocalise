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

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import type { ContentEditorVisualContextVideoLoader } from "./preview-loaders";
import { err, ok } from "@/lib/primitives/result/results";

import { ContentEditorVideoPreview } from "./video-preview";
import { videoAssetFixture } from "./video-preview.fixture";
import { videoFixture } from "@/packages/screenshots/timing-video-strings/capture-video.fixture";

afterEach(cleanup);

function view(overrides: Partial<Parameters<typeof ContentEditorVideoPreview>[0]> = {}) {
  return (
    <IntlProvider locale="en">
      <ContentEditorVideoPreview
        assets={[videoAssetFixture()]}
        segmentKey="srt.0002"
        sourceText="Tap Continue"
        targetText="Touchez Continuer"
        sourceLocale="en"
        targetLocale="fr"
        loadVideo={async () => ok(videoFixture())}
        {...overrides}
      />
    </IntlProvider>
  );
}

async function player() {
  const video = (await screen.findByLabelText("Recording: Product tour")) as HTMLVideoElement;
  // The effects that go to the string's place run after the video appears.
  await act(async () => {});
  return video;
}

function moveTo(video: HTMLVideoElement, seconds: number) {
  act(() => {
    video.currentTime = seconds;
    fireEvent(video, new Event("seeked"));
  });
}

describe("ContentEditorVideoPreview", () => {
  it("goes to the string's own cue and follows the draft, not the repeated cue", async () => {
    const { rerender } = render(view());
    const video = await player();
    fireEvent(video, new Event("loadedmetadata"));
    expect(video.currentTime).toBe(2);
    moveTo(video, 2);
    expect(screen.getByText("Touchez Continuer")).toBeTruthy();

    rerender(view({ targetText: "Touchez Suivant" }));
    expect(screen.getByText("Touchez Suivant").getAttribute("lang")).toBe("fr");

    moveTo(video, 0.5);
    expect(screen.getByText("Appuyez sur Continuer")).toBeTruthy();
    expect(screen.queryByText("Touchez Suivant")).toBeNull();
  });

  it("moves when another string is selected without loading the video again", async () => {
    const loadVideo = vi.fn<ContentEditorVisualContextVideoLoader>(async () => ok(videoFixture()));
    const { rerender } = render(view({ loadVideo }));
    const video = await player();
    rerender(view({ loadVideo, segmentKey: "srt.0003", targetText: "Terminé" }));
    expect(video.currentTime).toBe(3);
    expect(loadVideo).toHaveBeenCalledOnce();
  });

  it("shows the capture's poster when its details fail to load", async () => {
    const assets = [videoAssetFixture({ fallbackImageUrl: "https://storage.test/poster.jpg" })];
    render(view({ assets, loadVideo: async () => err({ code: "load_failed" }) }));
    const image = await screen.findByAltText("Still image of Product tour");
    expect(image.getAttribute("src")).toBe("https://storage.test/poster.jpg");
  });

  it("shows recorded text apart from captions and never draws the draft for it", async () => {
    const recorded = videoAssetFixture({
      captionSourcePath: null,
      occurrences: [{ kind: "video_range", startMs: 1500, endMs: 3000 }],
    });
    // The key matches a cue, but the string is in another file.
    render(view({ assets: [recorded] }));
    const video = await player();
    expect(video.currentTime).toBe(1.5);
    expect(screen.getByText("Recorded on screen")).toBeTruthy();
    expect(screen.queryByText("Caption")).toBeNull();
    moveTo(video, 2);
    expect(screen.queryByText("Touchez Continuer")).toBeNull();
    expect(screen.getByText("Tap Continue")).toBeTruthy();
  });

  it("asks for a new link when the video stops working", async () => {
    const loadVideo = vi
      .fn<ContentEditorVisualContextVideoLoader>()
      .mockResolvedValueOnce(err({ code: "load_failed" }))
      .mockResolvedValue(ok(videoFixture({ posterUrl: "https://storage.test/poster.jpg" })));
    render(view({ loadVideo }));
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    fireEvent.error(await player());
    expect(screen.getByText(/The video isn't available/)).toBeTruthy();
    expect(screen.getByAltText("Still image of Product tour")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await player();
    await waitFor(() => expect(loadVideo).toHaveBeenCalledTimes(3));
  });

  it("explains why a caption cannot play", async () => {
    const captions = { sourcePath: "tour.srt", status: "unavailable" as const, cues: [] };
    render(view({ loadVideo: async () => ok(videoFixture({ captions })) }));
    expect(await screen.findByText(/times couldn't be read/)).toBeTruthy();
    cleanup();
    render(view({ loadVideo: async () => ok(videoFixture({ durationMs: 1500 })) }));
    expect(await screen.findByText(/starts after the recording ends/)).toBeTruthy();
    cleanup();
    render(view({ segmentKey: "srt.0009" }));
    expect(await screen.findByText(/no time in the current subtitle file/)).toBeTruthy();
  });
});
