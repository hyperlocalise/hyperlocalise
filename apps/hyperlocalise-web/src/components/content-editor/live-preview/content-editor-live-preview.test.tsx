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
import { act, cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { ContentEditorDetailsVisualSection } from "@/components/content-editor/intelligence/content-editor-details-section-views";
import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";

import { LivePreviewContext, type LivePreview } from "./live-preview-context";
import { LivePreviewStore } from "./store/live-preview-store";

const SITES = ["https://staging.example.com/{locale}", "http://localhost:3000"];
const COUNTS = {
  fits: 0,
  clipped: 0,
  ellipsis: 0,
  overflow: 0,
  existing: 0,
  unknown: 0,
  unsupported: 0,
};

function renderSection(input: { livePreview?: boolean; saved?: boolean; sites?: string[] } = {}) {
  const store = new LivePreviewStore();
  const controller = {
    open: vi.fn(),
    focus: vi.fn(),
    close: vi.fn(),
    changeLocale: vi.fn(),
    show: vi.fn(),
  };
  const value: LivePreview | null =
    input.livePreview === false ? null : { sites: input.sites ?? SITES, store, controller };
  renderWithContentEditorProviders(
    <LivePreviewContext.Provider value={value}>
      <ContentEditorDetailsVisualSection
        showVisualContext
        segmentId="key-1"
        segmentKey="cta"
        sourceText="Buy now"
        targetText="Acheter"
        sourceLocale="en"
        targetLocale="fr"
        loadVisualContextPreview={() => new Promise(() => {})}
        intelligence={
          {
            glossaryTerms: [],
            visualContext: {
              screenshots: [],
              assets: input.saved
                ? [
                    {
                      captureId: "capture_1",
                      revisionId: "revision_1",
                      mediaType: "html",
                      source: "storybook",
                      screenId: "checkout",
                      title: "Checkout",
                      viewport: { width: 390, height: 120 },
                      occurrences: [{ kind: "html_node", nodeId: "n1" }],
                    },
                  ]
                : [],
            },
          } as never
        }
      />
    </LivePreviewContext.Provider>,
  );
  return { store, controller };
}

describe("ContentEditorLivePreview", () => {
  afterEach(() => cleanup());

  it("is not there for a project without staging websites", () => {
    renderSection({ livePreview: false });
    expect(screen.queryByTestId("content-editor-live-preview")).not.toBeInTheDocument();
  });

  it("opens the website that was picked, in the language of the file", async () => {
    const { controller } = renderSection();
    await userEvent.click(screen.getByRole("combobox", { name: "Website" }));
    await userEvent.click(await screen.findByRole("option", { name: "localhost:3000" }));
    await userEvent.click(screen.getByRole("button", { name: "Open live preview" }));

    expect(controller.open).toHaveBeenCalledWith("http://localhost:3000", "fr");
  });

  it("tells whether the page shows the string, and what it measured", async () => {
    const { store, controller } = renderSection();
    act(() => store.waitForPage());
    expect(screen.getByRole("status")).toHaveTextContent("Waiting for the website to connect");
    act(() => {
      store.finishConnecting();
      store.showStrings([{ id: "s1", key: "cta", count: 2 }]);
    });
    expect(screen.getByRole("status")).toHaveTextContent("This string isn't on the page");

    act(() => store.sendDraft("s1"));
    expect(screen.getByRole("status")).toHaveTextContent("Your draft shows in 2 places");
    act(() =>
      store.showLayout({
        type: "layout",
        revision: 1,
        id: "s1",
        viewportWidth: 390,
        counts: { ...COUNTS, clipped: 1, fits: 1 },
      }),
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "The translation is cut off in 1 place at a window width of 390 px.",
    );

    act(() =>
      store.showLayout({
        type: "layout",
        revision: 1,
        id: "s1",
        viewportWidth: 390,
        counts: { ...COUNTS, unsupported: 2 },
      }),
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "Connected.The draft can't show in 2 places",
    );

    await userEvent.click(screen.getByRole("button", { name: "Show window" }));
    expect(controller.focus).toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Disconnect" }));
    expect(controller.close).toHaveBeenCalled();
  });

  it("falls back to the saved preview when the website disconnects", () => {
    const { store } = renderSection({ saved: true });
    expect(screen.getByTestId("content-editor-html-preview")).toBeInTheDocument();

    act(() => {
      store.finishConnecting();
      store.showStrings([{ id: "s1", key: "cta", count: 1 }]);
    });
    expect(screen.getByTestId("content-editor-html-preview")).toBeInTheDocument();

    act(() => store.end("windowClosed"));
    expect(screen.getByTestId("content-editor-live-preview")).toHaveTextContent(
      "The live preview window was closed. The saved previews below still show your draft.",
    );
    expect(screen.getByTestId("content-editor-html-preview")).toBeInTheDocument();
  });

  it("does not promise saved previews where there are none", () => {
    const { store } = renderSection();
    act(() => store.end("unavailable"));
    expect(screen.getByRole("status")).toHaveTextContent("couldn't be authorized");
    expect(screen.getByRole("status")).not.toHaveTextContent("saved previews");
  });
});
