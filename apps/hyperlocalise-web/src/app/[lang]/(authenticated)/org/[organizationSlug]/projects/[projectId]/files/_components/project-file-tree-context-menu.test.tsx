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

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ContextMenuOpenContext } from "@pierre/trees";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import type { ProjectFileRecord } from "@/api/routes/project/project.schema";

import { createProjectFileRecord } from "./project-files.fixture";
import {
  ProjectFileTreeContextMenu,
  resolveMenuStyle,
  type ProjectFileTreeActionsConfig,
} from "./project-file-tree-context-menu";
import type { ProjectFileActionCapabilities } from "./use-project-file-actions";

vi.mock("@/lib/billing/use-ai-features-access", () => ({
  useAiFeaturesAccess: () => ({ status: "allowed" }),
}));

const pricingFile = createProjectFileRecord({
  sourcePath: "marketing/pricing.json",
  filename: "pricing.json",
  storedFileId: "file_pricing",
});

function capabilitiesWith(
  overrides: Partial<ProjectFileActionCapabilities> = {},
): ProjectFileActionCapabilities {
  return {
    canOpenCat: true,
    canTranslateWithAgent: true,
    canConfigureSegmentation: true,
    canConfigureImportSettings: true,
    canUseTranslationAsSource: false,
    contentEditorHref: "/cat",
    isNativeFile: true,
    translateDisabledTitle: undefined,
    showDeleteFile: true,
    canDeleteFile: true,
    deleteDisabledTitle: undefined,
    canMoveFile: true,
    moveDisabledTitle: undefined,
    ...overrides,
  };
}

function renderMenu({
  file = pricingFile,
  close = vi.fn(),
  fileActions = {},
  capabilities = {},
}: {
  file?: ProjectFileRecord;
  close?: () => void;
  fileActions?: Partial<ProjectFileTreeActionsConfig>;
  capabilities?: Partial<ProjectFileActionCapabilities>;
} = {}) {
  return render(
    <IntlProvider locale="en" messages={{}}>
      <ProjectFileTreeContextMenu
        file={file}
        context={{ close } as unknown as ContextMenuOpenContext}
        fileActions={{
          organizationSlug: "acme",
          projectId: "proj_1",
          highlightLocale: null,
          projectTargetLocales: ["fr"],
          onViewStrings: vi.fn(),
          ...fileActions,
        }}
        capabilities={capabilitiesWith(capabilities)}
      />
    </IntlProvider>,
  );
}

describe("ProjectFileTreeContextMenu", () => {
  it("offers only the actions it has handlers for", () => {
    renderMenu({ fileActions: { onViewStrings: undefined, onSetFileHidden: vi.fn() } });

    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Hide file"]);
    expect(screen.queryAllByRole("separator")).toHaveLength(0);
  });

  it("takes the focus again when the tree puts it back on the file's row", async () => {
    renderMenu();
    await waitFor(() =>
      expect(screen.getByRole("menu").contains(document.activeElement)).toBe(true),
    );

    const row = document.body.appendChild(document.createElement("button"));
    row.focus();
    await waitFor(() =>
      expect(screen.getByRole("menu").contains(document.activeElement)).toBe(true),
    );
    row.remove();
  });

  it("hides a native file, and unhides one a manager hid", () => {
    vi.useFakeTimers();
    try {
      const onSetFileHidden = vi.fn();
      const close = vi.fn();
      const { unmount } = renderMenu({ close, fileActions: { onSetFileHidden } });

      screen.getByRole("menuitem", { name: "Hide file" }).click();
      vi.runAllTimers();
      expect(close).toHaveBeenCalledWith({ restoreFocus: true });
      expect(onSetFileHidden).toHaveBeenCalledWith(pricingFile, true);
      unmount();

      const hiddenFile = { ...pricingFile, isHidden: true, isFileHidden: true };
      renderMenu({ file: hiddenFile, fileActions: { onSetFileHidden } });
      screen.getByRole("menuitem", { name: "Unhide file" }).click();
      vi.runAllTimers();
      expect(onSetFileHidden).toHaveBeenLastCalledWith(hiddenFile, false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("offers hiding only for native files", () => {
    renderMenu({
      fileActions: { onSetFileHidden: vi.fn() },
      capabilities: { isNativeFile: false },
    });

    expect(screen.queryByRole("menuitem", { name: "Hide file" })).toBeNull();
  });

  it("shows actions as menu rows, not a stack of buttons", () => {
    renderMenu({
      fileActions: {
        onTranslateFile: vi.fn(),
        onImportFile: vi.fn(),
        onDownloadFile: vi.fn(),
        onSegmentationSettings: vi.fn(),
        onDeleteFile: vi.fn(),
      },
    });

    expect(screen.getByRole("menu", { name: "Actions for pricing.json" })).toBeInTheDocument();
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual([
      "Open EditorDouble-click",
      "Translate with agent",
      "Import translations",
      "Download",
      "File settings",
      "Delete file",
    ]);
  });

  it("closes the tree menu before opening the translation dialog", async () => {
    const events: string[] = [];
    const close = vi.fn(() => events.push("close"));
    const onTranslateFile = vi.fn(() => events.push("translate"));

    renderMenu({ close, fileActions: { onTranslateFile } });

    await userEvent.click(screen.getByRole("menuitem", { name: "Translate with agent" }));

    await waitFor(() => {
      expect(onTranslateFile).toHaveBeenCalledWith(pricingFile);
    });
    expect(close).toHaveBeenCalledWith({ restoreFocus: true });
    expect(events).toEqual(["close", "translate"]);
  });

  it("schedules dialog open on a macrotask after close", () => {
    vi.useFakeTimers();
    try {
      const events: string[] = [];
      const close = vi.fn(() => events.push("close"));
      renderMenu({
        close,
        fileActions: {
          onImportFile: () => events.push("import"),
          onDownloadFile: () => events.push("download"),
        },
      });

      screen.getByRole("menuitem", { name: "Import translations" }).click();
      expect(events).toEqual(["close"]);
      vi.runAllTimers();
      expect(events).toEqual(["close", "import"]);

      events.length = 0;
      screen.getByRole("menuitem", { name: "Download" }).click();
      expect(events).toEqual(["close"]);
      vi.runAllTimers();
      expect(events).toEqual(["close", "download"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps file settings in a group that expands in place", () => {
    vi.useFakeTimers();
    try {
      const onSegmentationSettings = vi.fn();
      const close = vi.fn();
      renderMenu({
        close,
        fileActions: {
          onSegmentationSettings,
          onMessageFormatSettings: vi.fn(),
          onImportSettings: vi.fn(),
        },
      });

      const settings = screen.getByRole("menuitem", { name: "File settings" });
      expect(settings).toHaveAttribute("aria-expanded", "false");
      expect(screen.queryByRole("menuitem", { name: "Segmentation" })).toBeNull();

      fireEvent.click(settings);
      expect(close).not.toHaveBeenCalled();
      expect(screen.getByRole("menuitem", { name: "File settings" })).toHaveAttribute(
        "aria-expanded",
        "true",
      );
      expect(screen.getByRole("menuitem", { name: "Placeholder format" })).toBeInTheDocument();
      expect(screen.getByRole("menuitem", { name: "Import filters" })).toBeInTheDocument();

      fireEvent.click(screen.getByRole("menuitem", { name: "Segmentation" }));
      vi.runAllTimers();
      expect(close).toHaveBeenCalledWith({ restoreFocus: true });
      expect(onSegmentationSettings).toHaveBeenCalledWith(pricingFile);
    } finally {
      vi.useRealTimers();
    }
  });

  it("asks to delete the file after the menu closes", () => {
    vi.useFakeTimers();
    try {
      const events: string[] = [];
      const close = vi.fn(() => events.push("close"));
      const onDeleteFile = vi.fn(() => events.push("delete"));
      renderMenu({ close, fileActions: { onDeleteFile } });

      screen.getByRole("menuitem", { name: "Delete file" }).click();
      expect(events).toEqual(["close"]);
      vi.runAllTimers();
      expect(events).toEqual(["close", "delete"]);
      expect(onDeleteFile).toHaveBeenCalledWith(pricingFile);
    } finally {
      vi.useRealTimers();
    }
  });

  it("offers rename or move before delete and opens it after the menu closes", () => {
    vi.useFakeTimers();
    try {
      const onMoveFile = vi.fn();
      renderMenu({ fileActions: { onMoveFile, onDeleteFile: vi.fn() } });

      expect(
        screen
          .getAllByRole("menuitem")
          .slice(-2)
          .map((item) => item.textContent),
      ).toEqual(["Rename or move", "Delete file"]);
      screen.getByRole("menuitem", { name: "Rename or move" }).click();
      vi.runAllTimers();
      expect(onMoveFile).toHaveBeenCalledWith(pricingFile);
    } finally {
      vi.useRealTimers();
    }
  });

  it("disables rename or move for a repository-synced file", async () => {
    const onMoveFile = vi.fn();
    renderMenu({
      fileActions: { onMoveFile },
      capabilities: { canMoveFile: false, moveDisabledTitle: "Move it in the repository" },
    });

    const moveItem = screen.getByRole("menuitem", { name: "Rename or move" });
    expect(moveItem).toHaveAttribute("aria-disabled", "true");
    await userEvent.hover(moveItem);
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Move it in the repository");
  });

  it("explains why a repository-synced file cannot be deleted here", async () => {
    renderMenu({
      fileActions: { onDeleteFile: vi.fn() },
      capabilities: { canDeleteFile: false, deleteDisabledTitle: "Remove it in the repository" },
    });

    await userEvent.hover(screen.getByRole("menuitem", { name: "Delete file" }));
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Remove it in the repository");
  });

  it("does nothing when a delete that is not allowed is pressed", () => {
    vi.useFakeTimers();
    try {
      const close = vi.fn();
      const onDeleteFile = vi.fn();
      renderMenu({
        close,
        fileActions: { onDeleteFile },
        capabilities: { canDeleteFile: false, deleteDisabledTitle: "Remove it in the repository" },
      });

      const deleteItem = screen.getByRole("menuitem", { name: "Delete file" });
      expect(deleteItem).toHaveAttribute("aria-disabled", "true");
      deleteItem.click();
      vi.runAllTimers();
      expect(close).not.toHaveBeenCalled();
      expect(onDeleteFile).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("leaves delete out for files this workspace does not store", () => {
    renderMenu({
      fileActions: { onDeleteFile: vi.fn() },
      capabilities: { isNativeFile: false, showDeleteFile: false, canDeleteFile: false },
    });

    expect(screen.queryByRole("menuitem", { name: "Delete file" })).toBeNull();
    expect(screen.getAllByRole("menuitem")).toHaveLength(1);
  });

  it("moves focus through enabled rows with the arrow keys", () => {
    renderMenu({
      fileActions: {
        onTranslateFile: vi.fn(),
        onImportFile: vi.fn(),
        onDownloadFile: vi.fn(),
        onDeleteFile: vi.fn(),
      },
      capabilities: { canTranslateWithAgent: false },
    });
    const menu = screen.getByRole("menu");

    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(screen.getByRole("menuitem", { name: /Open Editor/ })).toHaveFocus();
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(screen.getByRole("menuitem", { name: "Import translations" })).toHaveFocus();
    fireEvent.keyDown(menu, { key: "End" });
    expect(screen.getByRole("menuitem", { name: "Delete file" })).toHaveFocus();
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(screen.getByRole("menuitem", { name: /Open Editor/ })).toHaveFocus();
  });

  it("offers use translation as source only when the file allows it", () => {
    vi.useFakeTimers();
    try {
      const onUseTranslationAsSource = vi.fn();
      const file = createProjectFileRecord({ sourcePath: "docs/brief.docx" });

      const hidden = renderMenu({
        file,
        fileActions: { onUseTranslationAsSource },
        capabilities: { canUseTranslationAsSource: false },
      });
      expect(screen.queryByRole("menuitem", { name: "Use translation as source…" })).toBeNull();
      hidden.unmount();

      const notAllowed = renderMenu({ file, capabilities: { canUseTranslationAsSource: true } });
      expect(screen.queryByRole("menuitem", { name: "Use translation as source…" })).toBeNull();
      notAllowed.unmount();

      renderMenu({
        file,
        fileActions: { onUseTranslationAsSource },
        capabilities: { canUseTranslationAsSource: true },
      });
      screen.getByRole("menuitem", { name: "Use translation as source…" }).click();
      vi.runAllTimers();
      expect(onUseTranslationAsSource).toHaveBeenCalledWith(file);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("resolveMenuStyle", () => {
  const viewport = { width: 1200, height: 800 };
  const contextAt = (top: number, bottom: number) =>
    ({ anchorRect: { top, bottom, left: 900, right: 920 } }) as unknown as ContextMenuOpenContext;

  it("opens below the trigger, right-aligned to it, when there is room", () => {
    expect(resolveMenuStyle(contextAt(100, 120), 300, viewport)).toMatchObject({
      top: 124,
      left: 680,
    });
  });

  it("flips above the trigger when the menu would run off the bottom", () => {
    expect(resolveMenuStyle(contextAt(600, 620), 300, viewport)).toMatchObject({ top: 296 });
  });

  it("stays below when there is no room above either", () => {
    expect(resolveMenuStyle(contextAt(200, 220), 700, viewport)).toMatchObject({ top: 224 });
  });
});
