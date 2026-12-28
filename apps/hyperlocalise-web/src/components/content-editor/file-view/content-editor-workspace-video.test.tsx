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
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { ContentEditorTestProviders } from "@/components/content-editor/shared/content-editor-test-utils";
import { ApiResponseError } from "@/lib/api-error";
import {
  EMPTY_VIDEO_REFINEMENTS,
  type VideoRefinements,
} from "@/lib/projects/files/video-refinements";
import { ContentEditorWorkspaceVideo, videoFrameEndpoint } from "./content-editor-workspace-video";
import { ContentEditorFileViewPanel } from "@/components/content-editor/file-view/content-editor-file-view-panel";
import { createCatVideoFileWorkspaceState } from "@/components/content-editor/file-view/content-editor-file-view.fixture";

/** What the server answers for the refinements of the video, before any test changes it. */
vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client: {}, loading: true }),
}));

function answerWith(refinements: VideoRefinements = EMPTY_VIDEO_REFINEMENTS) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "PUT") {
      return Response.json({ ...JSON.parse(init.body as string), revision: crypto.randomUUID() });
    }
    return Response.json({ revision: null, refinements });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}
const sourceSrc = "/api/orgs/test/projects/project-1/assets/file-1";
function show(overrides: Partial<React.ComponentProps<typeof ContentEditorWorkspaceVideo>> = {}) {
  const props = {
    segmentId: "picture",
    sourceSrc,
    targetSrc: "/translated.mp4",
    sourceLocale: "en",
    targetLocale: "fr",
    sourcePaneVisible: false,
    canEdit: true,
    isBusy: false,
    isLoading: false,
    actions: null,
    onDirtyChange: vi.fn(),
    onRegenerate: vi.fn(async () => {}),
    ...overrides,
  };
  return {
    ...render(
      <ContentEditorTestProviders>
        <ContentEditorWorkspaceVideo {...props} />
      </ContentEditorTestProviders>,
    ),
    props,
  };
}
/** Opens the Sound tab, once the refinements have loaded. */
async function openSound(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole("tab", { name: "Sound" }));
}
beforeEach(() => {
  answerWith();
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("video refinement workspace", () => {
  it("only enables extraction endpoints on same-origin project assets", () => {
    expect(videoFrameEndpoint(sourceSrc, "https://app.test")).toBe(`${sourceSrc}/frame-text`);
    expect(videoFrameEndpoint("https://elsewhere.test" + sourceSrc, "https://app.test")).toBeNull();
    expect(videoFrameEndpoint("/api/public/media/file", "https://app.test")).toBeNull();
  });
  it("retains refinements after failure and marks them applied only after a successful retry", async () => {
    const user = userEvent.setup();
    const onRegenerate = vi
      .fn()
      .mockRejectedValueOnce(new Error("failed"))
      .mockResolvedValueOnce(undefined);
    const { props } = show({ onRegenerate });
    await openSound(user);
    await user.type(screen.getByLabelText("Voice & pacing"), "Warm and unhurried");
    await waitFor(() => expect(props.onDirtyChange).toHaveBeenLastCalledWith(true));
    await user.click(screen.getByRole("button", { name: "Update video" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Generation failed");
    expect(screen.getByLabelText("Voice & pacing")).toHaveValue("Warm and unhurried");
    await user.click(screen.getByRole("button", { name: "Update video" }));
    await waitFor(() => expect(props.onDirtyChange).toHaveBeenLastCalledWith(false));
    expect(onRegenerate).toHaveBeenLastCalledWith({
      instructions: expect.stringContaining("Warm and unhurried"),
    });
  });
  it("says the AI credit is used up when generation is refused for it", async () => {
    const user = userEvent.setup();
    show({
      onRegenerate: vi
        .fn()
        .mockRejectedValue(
          new ApiResponseError("used up", { code: "ai_credit_exhausted", status: 402 }),
        ),
    });
    await openSound(user);
    await user.type(screen.getByLabelText("Voice & pacing"), "Warm and unhurried");
    await user.click(screen.getByRole("button", { name: "Update video" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Your workspace has used all of its AI credit.",
    );
  });
  it("adds a timestamped element and sends exact replacements to generation", async () => {
    const user = userEvent.setup();
    const { container, props } = show();
    const source = container.querySelector("video")!;
    Object.defineProperties(source, {
      duration: { configurable: true, value: 12 },
      readyState: { configurable: true, value: 2 },
    });
    fireEvent.loadedMetadata(source);
    fireEvent.change(await screen.findByRole("slider", { name: "Video playhead" }), {
      target: { value: "3.5" },
    });
    await user.click(await screen.findByRole("button", { name: "Add text manually" }));
    const original = screen.getByRole("textbox", { name: "Source text 1" });
    expect(original).toHaveFocus();
    await user.type(original, "Welcome");
    await user.type(screen.getByRole("textbox", { name: "Exact replacement 1 (fr)" }), "Bienvenue");
    await user.click(screen.getByRole("button", { name: "Update video" }));
    await waitFor(() =>
      expect(props.onRegenerate).toHaveBeenCalledWith({
        instructions: expect.stringContaining(
          '"timestamp":3.5,"text":"Welcome","replacement":"Bienvenue"',
        ),
      }),
    );
    fireEvent.change(screen.getByRole("slider", { name: "Video playhead" }), {
      target: { value: "8" },
    });
    await user.click(screen.getByRole("button", { name: "Text 1, at 0:03.5: Not checked" }));
    expect(screen.getByRole("slider", { name: "Video playhead" })).toHaveValue("3.5");
  });
  it("saves for one language, and loads what was saved", async () => {
    const user = userEvent.setup();
    const saved = { id: "e", timestamp: 1, text: "Hello", replacement: "", keepOriginal: false };
    const fetchMock = answerWith({ ...EMPTY_VIDEO_REFINEMENTS, elements: [saved] });
    show();
    await user.type(
      await screen.findByRole("textbox", { name: "Exact replacement 1 (fr)" }),
      "Bonjour",
    );
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Save" })).toBeDisabled());
    const [url, init] = fetchMock.mock.lastCall!;
    expect(url).toBe(`${sourceSrc}/refinements?locale=fr`);
    expect(JSON.parse(init!.body as string)).toMatchObject({
      revision: null,
      refinements: { elements: [{ ...saved, replacement: "Bonjour" }] },
    });
  });
  it("extracts the original frame and retains existing elements when extraction fails", async () => {
    const user = userEvent.setup();
    const findsText = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({
          frameText: {
            timestamp: 0,
            regions: [
              {
                id: "r",
                text: "Hello",
                bounds: { x: 0.1, y: 0.1, width: 0.4, height: 0.2 },
                translations: {},
              },
            ],
          },
        }),
      )
      .mockResolvedValueOnce(Response.json({ error: "failed" }, { status: 503 }));
    const refinements = answerWith();
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) =>
      url.endsWith("/frame-text") ? findsText(url, init) : refinements(url, init),
    );
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      drawImage: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue(
      "data:image/png;base64,AAAA",
    );
    const { container } = show();
    const source = container.querySelector("video")!;
    Object.defineProperties(source, {
      duration: { configurable: true, value: 12 },
      readyState: { configurable: true, value: 2 },
      videoWidth: { configurable: true, value: 1920 },
      videoHeight: { configurable: true, value: 1080 },
    });
    fireEvent.loadedMetadata(source);
    fireEvent.loadedData(source);
    await user.click(await screen.findByRole("button", { name: "Extract text at playhead" }));
    expect(await screen.findByRole("textbox", { name: "Source text 1" })).toHaveValue("Hello");
    // Finding text uses AI credit, so it is saved at once.
    await waitFor(() =>
      expect(refinements).toHaveBeenLastCalledWith(
        `${sourceSrc}/refinements?locale=fr`,
        expect.objectContaining({ method: "PUT", body: expect.stringContaining("Hello") }),
      ),
    );
    expect(findsText).toHaveBeenCalledWith(
      `${sourceSrc}/frame-text`,
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ timestamp: 0, frame: "data:image/png;base64,AAAA" }),
      }),
    );
    const extract = screen.getByRole("button", { name: "Extract text at playhead" });
    await waitFor(() => expect(extract).toBeEnabled());
    await user.click(extract);
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't extract");
    expect(screen.getByRole("textbox", { name: "Source text 1" })).toHaveValue("Hello");
  });
  it("lets viewers play the video, without what changes it", async () => {
    const user = userEvent.setup();
    show({ canEdit: false });
    expect(screen.getByText("View only.")).toBeVisible();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button", { name: "Update video" })).toBeNull();
    await openSound(user);
    expect(screen.queryByRole("textbox")).toBeNull();
    await user.click(screen.getByRole("tab", { name: "On-screen text" }));
    expect(screen.queryByRole("button", { name: "Add text manually" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Extract text at playhead" })).toBeNull();
  });
  it("blocks approval when video directions have not been applied", async () => {
    const user = userEvent.setup();
    const state = createCatVideoFileWorkspaceState();
    render(
      <ContentEditorTestProviders>
        <ContentEditorFileViewPanel
          viewerId="video"
          segment={state.segments![0]}
          onApprove={vi.fn()}
          onRegenerate={vi.fn(async () => {})}
        />
      </ContentEditorTestProviders>,
    );
    const approve = screen.getByRole("button", { name: "Approve" });
    expect(approve).toBeEnabled();
    await openSound(user);
    await user.type(screen.getByLabelText("Music & background"), "Keep the music quiet");
    expect(approve).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Update video" }));
    await waitFor(() => expect(approve).toBeEnabled());
  });
});
