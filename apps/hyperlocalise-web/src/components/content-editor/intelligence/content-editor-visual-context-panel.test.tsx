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

import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vite-plus/test";

import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";

import { ContentEditorVisualContextPanel } from "./content-editor-visual-context-panel";

describe("ContentEditorVisualContextPanel", () => {
  it("hides when the panel is not requested", () => {
    const { container } = renderWithContentEditorProviders(
      <ContentEditorVisualContextPanel
        showPanel={false}
        visualContext={{
          screenshots: [
            {
              id: "shot-1",
              name: "Checkout",
              imageUrl: "https://objects.test/shot.png",
              width: 800,
              height: 600,
              markers: [],
            },
          ],
        }}
      />,
    );

    expect(container).toBeEmptyDOMElement();
  });

  it("renders bound screenshots and uploads a PNG", async () => {
    const user = userEvent.setup();
    const onUpload = vi.fn().mockResolvedValue(undefined);

    renderWithContentEditorProviders(
      <ContentEditorVisualContextPanel
        showPanel
        canUpload
        onUpload={onUpload}
        visualContext={{
          screenshots: [
            {
              id: "shot-1",
              name: "Checkout",
              imageUrl: "https://objects.test/shot.png",
              width: 800,
              height: 600,
              markers: [{ left: 10, top: 20, width: 30, height: 15 }],
            },
          ],
        }}
      />,
    );

    expect(screen.getByText("Checkout")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Checkout" })).toHaveAttribute(
      "src",
      "https://objects.test/shot.png",
    );

    const input = document.querySelector('input[type="file"]');
    expect(input).toBeInstanceOf(HTMLInputElement);
    const file = new File(["png"], "checkout.png", { type: "image/png" });
    await user.upload(input as HTMLInputElement, file);
    expect(onUpload).toHaveBeenCalledWith(file);
  });

  it("links a Figma-synced screenshot back to its frame", () => {
    renderWithContentEditorProviders(
      <ContentEditorVisualContextPanel
        showPanel
        visualContext={{
          screenshots: [
            {
              id: "shot-figma",
              name: "Checkout frame",
              imageUrl: "https://objects.test/frame.png",
              width: 800,
              height: 600,
              markers: [],
              figmaUrl: "https://www.figma.com/design/FILE/App?node-id=1-2",
            },
          ],
        }}
      />,
    );

    const link = screen.getByRole("link", { name: /open in figma/i });
    expect(link).toHaveAttribute("href", "https://www.figma.com/design/FILE/App?node-id=1-2");
    expect(link).toHaveAttribute("target", "_blank");
  });

  it("rejects unsupported screenshot types", () => {
    const onUpload = vi.fn();

    renderWithContentEditorProviders(
      <ContentEditorVisualContextPanel showPanel canUpload onUpload={onUpload} />,
    );

    const input = document.querySelector('input[type="file"]');
    expect(input).toBeInstanceOf(HTMLInputElement);
    const file = new File(["gif"], "notes.gif", { type: "image/gif" });
    fireEvent.change(input as HTMLInputElement, { target: { files: [file] } });

    expect(onUpload).not.toHaveBeenCalled();
    expect(screen.getByText("Screenshots must be PNG, JPEG, or WebP.")).toBeInTheDocument();
  });

  it("uses a one-line Add screenshot row as the empty upload state", () => {
    renderWithContentEditorProviders(
      <ContentEditorVisualContextPanel showPanel canUpload onUpload={vi.fn()} />,
    );

    expect(screen.getByRole("button", { name: "Add screenshot" })).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Drag a screenshot here/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText("No screenshots are attached to this string."),
    ).not.toBeInTheDocument();
  });

  it("uploads a screenshot dropped on the Add screenshot row", () => {
    const onUpload = vi.fn();
    renderWithContentEditorProviders(
      <ContentEditorVisualContextPanel showPanel canUpload onUpload={onUpload} />,
    );

    const file = new File(["png"], "screen.png", { type: "image/png" });
    fireEvent.drop(screen.getByRole("button", { name: "Add screenshot" }), {
      dataTransfer: { files: [file] },
    });

    expect(onUpload).toHaveBeenCalledWith(file);
  });
});
