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

import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vite-plus/test";

import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";
import type { ContentEditorVisualContextPreviewLoader } from "@/components/content-editor/shared/dependencies";
import { err, ok } from "@/lib/primitives/result/results";
import type { ContentEditorVisualContextAsset } from "@/packages/strings/describing-strings/visual-context";
import {
  htmlPreviewFileType,
  type HtmlPreviewBundle,
  type HtmlPreviewFile,
} from "@/lib/visual-context/html-preview-bundle";

import { ContentEditorHtmlPreview } from "./content-editor-html-preview";

function bundle(body: string): HtmlPreviewBundle {
  const files = new Map<string, HtmlPreviewFile>();
  for (const [name, content] of Object.entries({
    "manifest.json": "{}",
    "index.html": `<!DOCTYPE html><html><head><script>steal()</script></head><body>${body}</body></html>`,
  })) {
    const type = htmlPreviewFileType(name)!;
    files.set(name, { path: name, ...type, bytes: new TextEncoder().encode(content) });
  }
  return {
    manifest: {
      source: { type: "storybook", screenId: "button--primary" },
      locale: "en",
      viewport: { width: 1280, height: 720 },
      nodes: [{ id: "n1", key: "checkout.cta" }],
    },
    files,
  };
}

function asset(
  overrides: Partial<ContentEditorVisualContextAsset> = {},
): ContentEditorVisualContextAsset {
  return {
    captureId: "desktop",
    revisionId: "rev-desktop",
    revision: 1,
    mediaType: "html",
    source: "storybook",
    screenId: "button--primary",
    title: "Button / Primary",
    locale: "en",
    viewport: { width: 1280, height: 720 },
    variant: "default",
    imageUrl: null,
    fallbackImageUrl: null,
    durationMs: null,
    occurrences: [{ kind: "html_node", nodeId: "n1" }],
    ...overrides,
  };
}

const assets = [
  asset(),
  asset({ captureId: "mobile", revisionId: "rev-mobile", viewport: { width: 375, height: 667 } }),
  asset({
    captureId: "card",
    revisionId: "rev-card",
    screenId: "card--default",
    title: "Card",
    fallbackImageUrl: "https://storage.example/card.png",
  }),
];

function renderPreview(loadPreview: ContentEditorVisualContextPreviewLoader) {
  return renderWithContentEditorProviders(
    <ContentEditorHtmlPreview
      assets={assets}
      sourceText="Buy now"
      targetText="Acheter"
      sourceLocale="en"
      targetLocale="fr"
      loadPreview={loadPreview}
    />,
  );
}

function frame() {
  return document.querySelector("iframe");
}

describe("ContentEditorHtmlPreview", () => {
  it("shows the first screen at its narrowest viewport, in a frame that runs nothing", async () => {
    const loadPreview = vi.fn<ContentEditorVisualContextPreviewLoader>(async (revisionId) =>
      ok(bundle(`<button data-hl-node="n1">${revisionId}</button>`)),
    );
    renderPreview(loadPreview);

    expect(screen.getByText("Button / Primary · 375×667")).toBeInTheDocument();
    await waitFor(() => expect(frame()).not.toBeNull());
    const iframe = frame()!;
    expect(loadPreview).toHaveBeenCalledWith("rev-mobile");
    expect(iframe.getAttribute("sandbox")).toBe("allow-same-origin");
    expect(iframe.tabIndex).toBe(-1);
    const srcdoc = iframe.getAttribute("srcdoc") ?? "";
    expect(srcdoc).toContain("Content-Security-Policy");
    expect(srcdoc).toContain("rev-mobile");
    expect(srcdoc).not.toContain("<script");
  });

  it("switches viewports and screens, keeping the viewport where the screen has it", async () => {
    const user = userEvent.setup();
    const loadPreview = vi.fn<ContentEditorVisualContextPreviewLoader>(async (revisionId) =>
      ok(bundle(`<button data-hl-node="n1">${revisionId}</button>`)),
    );
    renderPreview(loadPreview);

    await user.click(screen.getByRole("button", { name: "1280×720" }));
    expect(screen.getByText("Button / Primary · 1280×720")).toBeInTheDocument();
    await waitFor(() => expect(frame()?.getAttribute("srcdoc")).toContain("rev-desktop"));

    await user.click(screen.getByRole("combobox", { name: "Screen" }));
    await user.click(await screen.findByRole("option", { name: "Card" }));
    expect(screen.getByText("Card · 1280×720")).toBeInTheDocument();
    await waitFor(() => expect(frame()?.getAttribute("srcdoc")).toContain("rev-card"));
  });

  it("ignores a preview that arrives after the reviewer moved on", async () => {
    const user = userEvent.setup();
    let resolveMobile: (
      value: Awaited<ReturnType<ContentEditorVisualContextPreviewLoader>>,
    ) => void = () => undefined;
    const loadPreview = vi.fn<ContentEditorVisualContextPreviewLoader>((revisionId) =>
      revisionId === "rev-mobile"
        ? new Promise((resolve) => {
            resolveMobile = resolve;
          })
        : Promise.resolve(ok(bundle(`<b data-hl-node="n1">${revisionId}</b>`))),
    );
    renderPreview(loadPreview);

    await user.click(screen.getByRole("button", { name: "1280×720" }));
    await waitFor(() => expect(frame()?.getAttribute("srcdoc")).toContain("rev-desktop"));
    await act(async () => resolveMobile(ok(bundle(`<b data-hl-node="n1">stale</b>`))));

    expect(frame()?.getAttribute("srcdoc")).toContain("rev-desktop");
    expect(frame()?.getAttribute("srcdoc")).not.toContain("stale");
  });

  it("shows the capture's screenshot when the preview fails, and tries again", async () => {
    const user = userEvent.setup();
    const loadPreview = vi
      .fn<ContentEditorVisualContextPreviewLoader>()
      .mockResolvedValueOnce(err({ code: "load_failed" }))
      .mockResolvedValue(ok(bundle(`<b data-hl-node="n1">Card</b>`)));
    renderWithContentEditorProviders(
      <ContentEditorHtmlPreview
        assets={[assets[2]!]}
        sourceText="Buy now"
        targetText=""
        sourceLocale="en"
        targetLocale="fr"
        loadPreview={loadPreview}
      />,
    );

    expect(
      await screen.findByText(/The preview didn't load\. You can still edit and approve/),
    ).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Captured screenshot of Card" })).toHaveAttribute(
      "src",
      "https://storage.example/card.png",
    );

    await user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(frame()).not.toBeNull());
    expect(loadPreview).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(/The preview didn't load/)).not.toBeInTheDocument();
  });
});
