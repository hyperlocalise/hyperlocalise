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
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { ContentEditorTestProviders } from "@/components/content-editor/shared/content-editor-test-utils";
import {
  ContentEditorWorkspaceImage,
  imageTextLayersEndpoint,
} from "./content-editor-workspace-image";
import { ApiResponseError } from "@/lib/api-error";
import type { ImageTextLayers } from "@/lib/projects/files/image-text-layers";

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client: {}, loading: true }),
}));

vi.mock("@/packages/content-editor/editing-images/image-edit-canvas", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/packages/content-editor/editing-images/image-edit-canvas")
  >()),
  // Canvas drawing is not available in the test DOM; the references pass through.
  prepareImageEdit: vi.fn(
    async (_source: Blob, drawing: { kind: string; pins?: { references?: Blob[] }[] }) => ({
      image: new Blob(["image"], { type: "image/png" }),
      mask: null,
      references: drawing.pins?.flatMap((pin) => pin.references ?? []) ?? [],
    }),
  ),
}));

const initialLayers: ImageTextLayers = {
  version: 1,
  sourceHash: "source-hash",
  revision: "00000000-0000-4000-8000-000000000001",
  extractedAt: "2026-09-09T00:00:00.000Z",
  regions: [
    {
      id: "headline",
      text: "A little closer",
      bounds: { x: 0.1, y: 0.2, width: 0.7, height: 0.15 },
      translations: {},
    },
  ],
};
const sourceSrc = "/api/orgs/acme/projects/project_1/assets/file_source";
const baseProps = {
  segmentId: "picture",
  sourceSrc,
  targetSrc: "/localised.png",
  sourceLocale: "en",
  targetLocale: "fr",
  sourcePaneVisible: false,
  canEdit: true,
  isBusy: false,
  isLoading: false,
  actions: null,
  onDirtyChange: vi.fn(),
};
function show(props = {}) {
  return render(
    <ContentEditorTestProviders>
      <ContentEditorWorkspaceImage {...baseProps} {...props} />
    </ContentEditorTestProviders>,
  );
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
describe("image workspace", () => {
  it("limits metadata requests to same-origin project assets", () => {
    expect(imageTextLayersEndpoint(sourceSrc)).toBe(`${sourceSrc}/text-layers`);
    expect(imageTextLayersEndpoint("https://external.example/image.png")).toBeNull();
    expect(imageTextLayersEndpoint("/api/files/file_1")).toBeNull();
  });
  it("extracts text on demand and exposes the saved regions", async () => {
    const fetchMock = vi.fn(async (_url, options) =>
      Response.json({ textLayers: options?.method === "POST" ? initialLayers : null }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("button", { name: "Extract text" }));
    expect(await screen.findByLabelText("Source text 1")).toHaveValue("A little closer");
    expect(fetchMock).toHaveBeenCalledWith(
      `${sourceSrc}/text-layers`,
      expect.objectContaining({ method: "POST" }),
    );
  });
  it.each([
    ["opens another language once the words are saved", 200, true],
    ["keeps the words on the screen when they couldn't be saved", 500, false],
  ])("%s", async (_name, status, isSaved) => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url, options) =>
        options?.method && options.method !== "GET"
          ? Response.json({ textLayers: initialLayers }, { status })
          : Response.json({ textLayers: initialLayers }),
      ),
    );
    const onLeave = vi.fn();
    const user = userEvent.setup();
    show({
      languages: ({ saveFirst }: { saveFirst: () => Promise<boolean> }) => (
        <button type="button" onClick={() => void saveFirst().then(onLeave)}>
          French
        </button>
      ),
    });

    await user.type(await screen.findByLabelText(/^Exact replacement/), "Plus proche");
    await user.click(screen.getByRole("button", { name: "French" }));

    await waitFor(() => expect(onLeave).toHaveBeenCalledWith(isSaved));
    if (!isSaved) {
      expect(screen.getByLabelText(/^Exact replacement/)).toHaveValue("Plus proche");
      expect(screen.getByRole("alert")).toBeVisible();
    }
  });
  it("retries failed extraction directly", async () => {
    let extractionAttempts = 0;
    const fetchMock = vi.fn(async (_url, options) => {
      if (options?.method === "POST") {
        extractionAttempts += 1;
        return extractionAttempts === 1
          ? Response.json({ error: "unavailable" }, { status: 503 })
          : Response.json({ textLayers: initialLayers });
      }
      return Response.json({ textLayers: null });
    });
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    show();

    await user.click(await screen.findByRole("button", { name: "Extract text" }));
    expect(await screen.findByRole("button", { name: "Try again" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));

    await screen.findByLabelText("Source text 1");
    expect(extractionAttempts).toBe(2);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[1]?.[1]).toEqual(expect.objectContaining({ method: "POST" }));
    expect(fetchMock.mock.calls[2]?.[1]).toEqual(expect.objectContaining({ method: "POST" }));
  });
  it("says the AI credit is used up when extraction is refused for it, without a retry", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url, options) =>
        options?.method === "POST"
          ? Response.json({ error: "ai_credit_exhausted", message: "used up" }, { status: 402 })
          : Response.json({ textLayers: null }),
      ),
    );
    const user = userEvent.setup();
    show();

    await user.click(await screen.findByRole("button", { name: "Extract text" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Your workspace has used all of its AI credit.",
    );
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
  });
  it("saves edited wording before regeneration and preserves the target locale", async () => {
    let savedBody: ImageTextLayers | undefined;
    const steps: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url, options) => {
        if (options?.method === "PATCH") {
          steps.push("save");
          savedBody = JSON.parse(options.body);
          return Response.json({
            textLayers: { ...savedBody, revision: "00000000-0000-4000-8000-000000000002" },
          });
        }
        return Response.json({ textLayers: initialLayers });
      }),
    );
    const onRegenerate = vi.fn(async () => {
      steps.push("generate");
    });
    const user = userEvent.setup();
    show({ onRegenerate });
    await user.type(await screen.findByLabelText(/^Exact replacement/), "Plus près");
    await user.click(screen.getByRole("button", { name: "Update image" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(/Uses 1 text layer/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Update image" }));
    await waitFor(() => expect(onRegenerate).toHaveBeenCalledTimes(1));
    expect(steps).toEqual(["save", "generate"]);
    expect(savedBody?.regions[0].translations.fr.text).toBe("Plus près");
  });
  it("shows the generation card while localising and offers a retry when it fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url, options) =>
        Response.json({
          textLayers:
            options?.method === "PATCH"
              ? {
                  ...JSON.parse(options.body),
                  revision: "00000000-0000-4000-8000-000000000002",
                }
              : initialLayers,
        }),
      ),
    );
    let fail!: (error: Error) => void;
    const onRegenerate = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<void>((_resolve, reject) => {
            fail = reject;
          }),
      )
      .mockResolvedValueOnce(undefined);
    const user = userEvent.setup();
    show({ onRegenerate });
    await user.type(await screen.findByLabelText(/^Exact replacement/), "Plus près");
    await user.click(screen.getByRole("button", { name: "Update image" }));
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Update image" }),
    );

    expect(
      await screen.findByRole("progressbar", { name: "Generating image" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    fail(new Error("unavailable"));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(onRegenerate).toHaveBeenCalledTimes(2));
    // The card stays up a moment for the new image to reveal, then gives way when none arrives.
    await waitFor(() => expect(screen.queryByRole("progressbar")).not.toBeInTheDocument(), {
      timeout: 4_000,
    });
  });
  it("says the AI credit is used up when localising is refused for it, without a retry", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ textLayers: initialLayers })),
    );
    const onRegenerate = vi
      .fn()
      .mockRejectedValue(
        new ApiResponseError("used up", { code: "ai_credit_exhausted", status: 402 }),
      );
    const user = userEvent.setup();
    show({ onRegenerate });
    await user.type(await screen.findByLabelText(/^Exact replacement/), "Plus près");
    await user.click(screen.getByRole("button", { name: "Update image" }));
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Update image" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Your workspace has used all of its AI credit.",
    );
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
  });
  it("shows the generation card for a generation started elsewhere", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ textLayers: null })),
    );
    show({ isGenerating: true });

    expect(
      await screen.findByRole("progressbar", { name: "Generating image" }),
    ).toBeInTheDocument();
  });
  it("does not generate after a failed save and retains edits", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url, options) =>
        options?.method === "PATCH"
          ? Response.json({ error: "unavailable" }, { status: 503 })
          : Response.json({ textLayers: initialLayers }),
      ),
    );
    const onRegenerate = vi.fn();
    const user = userEvent.setup();
    show({ onRegenerate });
    await user.type(await screen.findByLabelText(/^Exact replacement/), "Plus près");
    await user.click(screen.getByRole("button", { name: "Update image" }));
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Update image" }),
    );
    expect(await within(screen.getByRole("dialog")).findByRole("alert")).toBeInTheDocument();
    expect(onRegenerate).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/^Exact replacement/)).toHaveValue("Plus près");
  });
  it("moves the divider with the keyboard on the image", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ textLayers: null })),
    );
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("radio", { name: "Overlay comparison" }));
    fireEvent.load(screen.getByAltText("Localised image"));
    const divider = screen.getByRole("slider", { name: "Original and localised image divider" });
    expect(divider.closest('[class*="absolute inset-0"]')).not.toBeNull();
    divider.focus();
    await user.keyboard("{ArrowRight}");
    expect(divider).toHaveValue("51");
    await user.keyboard("{Home}");
    expect(divider).toHaveValue("0");
  });
  it("keeps the original visible when the comparison image fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ textLayers: null })),
    );
    const user = userEvent.setup();
    const { container } = show();
    await user.click(await screen.findByRole("radio", { name: "Overlay comparison" }));

    const images = container.querySelectorAll("img");
    expect(images).toHaveLength(2);
    fireEvent.load(images[0]);
    fireEvent.error(images[1]);

    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(images[0].closest("div.relative")).not.toHaveClass("hidden");
    expect(container.querySelector('[role="slider"]')).not.toBeInTheDocument();
  });
  it("switches between one image, side by side, and overlay with a clear selection", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ textLayers: null })),
    );
    const onSourcePaneVisibleChange = vi.fn();
    const user = userEvent.setup();
    const { rerender } = show({ sourcePaneVisible: true, onSourcePaneVisibleChange });

    const view = await screen.findByRole("radiogroup", { name: "Image view" });
    expect(within(view).getByRole("radio", { name: "Side by side" })).toHaveAttribute(
      "aria-checked",
      "true",
    );

    await user.click(within(view).getByRole("radio", { name: "Original" }));
    expect(onSourcePaneVisibleChange).toHaveBeenLastCalledWith(false);
    rerender(
      <ContentEditorTestProviders>
        <ContentEditorWorkspaceImage
          {...baseProps}
          sourcePaneVisible={false}
          onSourcePaneVisibleChange={onSourcePaneVisibleChange}
        />
      </ContentEditorTestProviders>,
    );
    expect(within(view).getByRole("radio", { name: "Original" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(
      screen.queryByRole("heading", { name: "Localised · French fr" }),
    ).not.toBeInTheDocument();

    await user.click(within(view).getByRole("radio", { name: "Localised" }));
    expect(within(view).getByRole("radio", { name: "Localised" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(screen.getByRole("heading", { name: "Localised · French fr" })).toBeInTheDocument();
  });
  it("sends a comment with its reference image as an edit of the localised image", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url === "/localised.png"
          ? new Response(new Blob(["png"], { type: "image/png" }))
          : Response.json({ textLayers: null }),
      ),
    );
    const onEdit = vi.fn(async () => undefined);
    const user = userEvent.setup();
    const { container } = show({ onEdit });

    await user.click(await screen.findByRole("button", { name: "Comment" }));
    fireEvent.load(screen.getByAltText("Localised image"));
    const overlay = screen.getByTestId("image-edit-overlay");
    overlay.getBoundingClientRect = () => new DOMRect(0, 0, 200, 100);
    fireEvent.pointerDown(overlay, { button: 0, clientX: 50, clientY: 25 });

    await user.type(screen.getByRole("textbox", { name: "Note 1" }), "Use this logo");
    const reference = new File(["logo"], "logo.png", { type: "image/png" });
    await user.upload(container.querySelector<HTMLInputElement>('input[type="file"]')!, reference);
    expect(screen.queryByText("Add, drop or paste images for the AI to use here")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Apply" }));

    await waitFor(() => expect(onEdit).toHaveBeenCalledTimes(1));
    expect(onEdit).toHaveBeenCalledWith(
      expect.objectContaining({
        request: { kind: "comment", notes: ["Use this logo"], noteReferences: [1] },
        references: [reference],
        force: undefined,
      }),
    );
  });
  it("asks before editing an approved image, then forces the edit", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url === "/localised.png"
          ? new Response(new Blob(["png"], { type: "image/png" }))
          : Response.json({ textLayers: null }),
      ),
    );
    const onEdit = vi.fn(async () => undefined);
    const user = userEvent.setup();
    show({ onEdit, isApproved: true });

    await user.click(await screen.findByRole("button", { name: "Remove BG" }));
    expect(onEdit).not.toHaveBeenCalled();
    await user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Edit image" }),
    );

    await waitFor(() =>
      expect(onEdit).toHaveBeenCalledWith(
        expect.objectContaining({ request: { kind: "removeBackground" }, force: true }),
      ),
    );
  });
});
