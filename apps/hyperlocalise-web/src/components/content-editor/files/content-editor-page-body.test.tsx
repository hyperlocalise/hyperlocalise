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

import { act, screen } from "@testing-library/react";
import { useEffect, useRef, useState } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  ContentEditorTestProviders,
  renderWithContentEditorProviders,
} from "@/components/content-editor/shared/content-editor-test-utils";

import { CAT_FILES_LAYOUT_ID, ContentEditorPageBody } from "./content-editor-files-sidebar";

/** Where the panel library keeps the width of the files panel. */
const SAVED_LAYOUT_KEY = `react-resizable-panels:${CAT_FILES_LAYOUT_ID}:files:workspace`;

function stubViewportWidth(initialWidth: number) {
  let width = initialWidth;
  const listeners = new Set<() => void>();

  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    get: () => width,
  });
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (query: string) => {
      const minWidth = Number(/min-width:\s*(\d+)px/.exec(query)?.[1] ?? 0);
      return {
        get matches() {
          return width >= minWidth;
        },
        media: query,
        addEventListener: (_event: string, listener: () => void) => {
          listeners.add(listener);
        },
        removeEventListener: (_event: string, listener: () => void) => {
          listeners.delete(listener);
        },
      } as unknown as MediaQueryList;
    },
  });

  return {
    setWidth(nextWidth: number) {
      width = nextWidth;
      for (const listener of listeners) {
        listener();
      }
    },
  };
}

/** Counts how many times the workspace subtree has been mounted. */
function MountCounter() {
  const mounts = useRef(0);
  const [, forceRender] = useState(0);

  useEffect(() => {
    mounts.current += 1;
    forceRender((value) => value + 1);
  }, []);

  return <div data-testid="workspace-mounts">{mounts.current}</div>;
}

describe("ContentEditorPageBody", () => {
  beforeEach(() => {
    stubViewportWidth(1280);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    localStorage.removeItem(SAVED_LAYOUT_KEY);
  });

  it("exposes a resize handle for the files sidebar on wide viewports", () => {
    renderWithContentEditorProviders(
      <div style={{ width: 1280, height: 900 }}>
        <ContentEditorPageBody sidebar={<aside>File tree</aside>} sidebarCollapsed={false}>
          <div>Workspace</div>
        </ContentEditorPageBody>
      </div>,
    );

    expect(screen.getByRole("separator", { name: "Resize files panel" })).toBeInTheDocument();
    expect(screen.getByText("File tree")).toBeInTheDocument();
    expect(screen.getByText("Workspace")).toBeInTheDocument();
  });

  it("collapses the files sidebar without unmounting the workspace", () => {
    const { rerender } = renderWithContentEditorProviders(
      <div style={{ width: 1280, height: 900 }}>
        <ContentEditorPageBody sidebar={<aside>File tree</aside>} sidebarCollapsed={false}>
          <MountCounter />
        </ContentEditorPageBody>
      </div>,
    );

    expect(screen.getByTestId("workspace-mounts")).toHaveTextContent("1");
    expect(Number(screen.getByTestId("files").style.flexGrow)).toBeGreaterThan(0);

    rerender(
      <div style={{ width: 1280, height: 900 }}>
        <ContentEditorPageBody sidebar={<aside>File tree</aside>} sidebarCollapsed>
          <MountCounter />
        </ContentEditorPageBody>
      </div>,
    );

    expect(Number(screen.getByTestId("files").style.flexGrow)).toBe(0);
    expect(screen.getByTestId("workspace-mounts")).toHaveTextContent("1");
  });

  it("pins the files sidebar shut on narrow viewports without losing the preference", () => {
    stubViewportWidth(820);

    renderWithContentEditorProviders(
      <div style={{ width: 820, height: 900 }}>
        <ContentEditorPageBody sidebar={<aside>File tree</aside>} sidebarCollapsed={false}>
          <div>Workspace</div>
        </ContentEditorPageBody>
      </div>,
    );

    // Content stays mounted so tree state survives, but is removed from the
    // tab order and the handle is hidden until the viewport can show the pane.
    expect(screen.getByText("File tree").closest("[inert]")).not.toBeNull();
    expect(screen.getByRole("separator", { name: "Resize files panel" })).toHaveClass(
      "max-lg:hidden",
    );
    expect(screen.getByText("Workspace")).toBeInTheDocument();
  });

  it("renders no files panel when the page has no sidebar", () => {
    renderWithContentEditorProviders(
      <div style={{ width: 1280, height: 900 }}>
        <ContentEditorPageBody>
          <div>Workspace</div>
        </ContentEditorPageBody>
      </div>,
    );

    expect(screen.queryByRole("separator", { name: "Resize files panel" })).not.toBeInTheDocument();
    expect(screen.getByText("Workspace")).toBeInTheDocument();
  });

  it("does not persist collapse when the viewport unpins the files sidebar", () => {
    const onSidebarCollapsedChange = vi.fn();
    const viewport = stubViewportWidth(820);

    renderWithContentEditorProviders(
      <div style={{ width: 820, height: 900 }}>
        <ContentEditorPageBody
          sidebar={<aside>File tree</aside>}
          sidebarCollapsed={false}
          onSidebarCollapsedChange={onSidebarCollapsedChange}
        >
          <div>Workspace</div>
        </ContentEditorPageBody>
      </div>,
    );

    expect(screen.getByText("File tree").closest("[inert]")).not.toBeNull();
    expect(onSidebarCollapsedChange).not.toHaveBeenCalled();

    act(() => {
      viewport.setWidth(1280);
    });

    expect(Number(screen.getByTestId("files").style.flexGrow)).toBeGreaterThan(0);
    expect(screen.getByText("File tree").closest("[inert]")).toBeNull();
    expect(onSidebarCollapsedChange).not.toHaveBeenCalled();
  });

  it("renders on the server, where there is no localStorage", () => {
    vi.stubGlobal("localStorage", undefined);

    const html = renderToString(
      <ContentEditorTestProviders>
        <ContentEditorPageBody sidebar={<aside>File tree</aside>}>
          <div>Workspace</div>
        </ContentEditorPageBody>
      </ContentEditorTestProviders>,
    );

    expect(html).toContain("File tree");
    expect(html).toContain("Workspace");
  });

  it("hydrates without a mismatch, then opens the files sidebar at its saved width", () => {
    // The page adds the sidebar in the browser, so the server renders only the workspace.
    const withoutSidebar = (
      <ContentEditorPageBody>
        <div>Workspace</div>
      </ContentEditorPageBody>
    );
    const container = document.createElement("div");
    document.body.append(container);
    container.innerHTML = renderToString(
      <ContentEditorTestProviders>{withoutSidebar}</ContentEditorTestProviders>,
    );
    localStorage.setItem(SAVED_LAYOUT_KEY, JSON.stringify({ files: 40, workspace: 60 }));
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const { rerender } = renderWithContentEditorProviders(withoutSidebar, {
      container,
      hydrate: true,
    });
    expect(consoleError.mock.calls.filter(([message]) => /hydrat/i.test(String(message)))).toEqual(
      [],
    );

    rerender(
      <ContentEditorPageBody sidebar={<aside>File tree</aside>}>
        <div>Workspace</div>
      </ContentEditorPageBody>,
    );
    // The library turns the saved 40% into its share of the row.
    expect(Number(screen.getByTestId("files").style.flexGrow)).toBeCloseTo(0.4, 2);
  });
});
