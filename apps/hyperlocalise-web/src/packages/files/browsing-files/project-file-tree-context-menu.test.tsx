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

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ContextMenuOpenContext } from "@pierre/trees";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import type { BrowsedFile } from "./browsed-file";
import { ALL_FILE_CAPABILITIES, createBrowsedFile } from "./browsed-file.fixture";
import type { FileActions, FileCapabilities } from "./file-actions";
import { ProjectFileTreeContextMenu } from "./project-file-tree-context-menu";

const pricingFile = createBrowsedFile({
  sourcePath: "marketing/pricing.json",
  filename: "pricing.json",
});

const tmsFile = createBrowsedFile({
  provider: { resourceType: "file", externalResourceId: "42", revision: null, format: "json" },
});

const anchorRect = {
  top: 24,
  right: 280,
  bottom: 48,
  left: 256,
  x: 256,
  y: 24,
  width: 24,
  height: 24,
};

function renderMenu({
  file = pricingFile,
  close = vi.fn(),
  fileActions = {},
  capabilities = {},
}: {
  file?: BrowsedFile;
  close?: () => void;
  fileActions?: FileActions;
  capabilities?: Partial<FileCapabilities>;
} = {}) {
  return render(
    <IntlProvider locale="en" messages={{}}>
      <ProjectFileTreeContextMenu
        file={file}
        context={{ close, anchorRect } as unknown as ContextMenuOpenContext}
        fileActions={{
          capabilitiesOf: () => ({ ...ALL_FILE_CAPABILITIES, ...capabilities }),
          onViewStrings: vi.fn(),
          ...fileActions,
        }}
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

  it("hides a native file, and unhides one a manager hid", () => {
    vi.useFakeTimers();
    try {
      const onSetFileHidden = vi.fn();
      const close = vi.fn();
      const { unmount } = renderMenu({ close, fileActions: { onSetFileHidden } });

      screen.getByRole("menuitem", { name: "Hide file" }).click();
      vi.advanceTimersByTime(1);
      expect(close).toHaveBeenCalledWith({ restoreFocus: true });
      expect(onSetFileHidden).toHaveBeenCalledWith(pricingFile, true);
      unmount();

      const hiddenFile = { ...pricingFile, isHidden: true, isFileHidden: true };
      renderMenu({ file: hiddenFile, fileActions: { onSetFileHidden } });
      screen.getByRole("menuitem", { name: "Unhide file" }).click();
      vi.advanceTimersByTime(1);
      expect(onSetFileHidden).toHaveBeenLastCalledWith(hiddenFile, false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("offers hiding only for native files", () => {
    renderMenu({ file: tmsFile, fileActions: { onSetFileHidden: vi.fn() } });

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
      "Open editorDouble-click",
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
      vi.advanceTimersByTime(1);
      expect(events).toEqual(["close", "import"]);

      events.length = 0;
      screen.getByRole("menuitem", { name: "Download" }).click();
      expect(events).toEqual(["close"]);
      vi.advanceTimersByTime(1);
      expect(events).toEqual(["close", "download"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps file settings in a submenu, with those it has handlers for", async () => {
    const onSegmentationSettings = vi.fn();
    const close = vi.fn();
    renderMenu({
      close,
      fileActions: { onSegmentationSettings, onImportSettings: vi.fn() },
    });
    expect(screen.queryByRole("menuitem", { name: "Segmentation" })).toBeNull();

    await userEvent.click(screen.getByRole("menuitem", { name: "File settings" }));
    expect(close).not.toHaveBeenCalled();
    expect(await screen.findByRole("menuitem", { name: "Import filters" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Placeholder format" })).toBeNull();

    await userEvent.click(screen.getByRole("menuitem", { name: "Segmentation" }));
    await waitFor(() => expect(onSegmentationSettings).toHaveBeenCalledWith(pricingFile));
    expect(close).toHaveBeenCalledWith({ restoreFocus: true });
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
      vi.advanceTimersByTime(1);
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
      vi.advanceTimersByTime(1);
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

    const moveItem = screen.getByRole("menuitem", { name: /^Rename or move/ });
    expect(moveItem).toHaveAttribute("aria-disabled", "true");
    expect(moveItem).toHaveTextContent("Move it in the repository");
  });

  it("explains why a repository-synced file cannot be deleted here", async () => {
    renderMenu({
      fileActions: { onDeleteFile: vi.fn() },
      capabilities: { canDeleteFile: false, deleteDisabledTitle: "Remove it in the repository" },
    });

    expect(screen.getByRole("menuitem", { name: /^Delete file/ })).toHaveTextContent(
      "Remove it in the repository",
    );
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

      const deleteItem = screen.getByRole("menuitem", { name: /^Delete file/ });
      expect(deleteItem).toHaveAttribute("aria-disabled", "true");
      deleteItem.click();
      vi.advanceTimersByTime(1);
      expect(close).not.toHaveBeenCalled();
      expect(onDeleteFile).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("leaves delete out for files this workspace does not store", () => {
    renderMenu({
      file: tmsFile,
      fileActions: { onDeleteFile: vi.fn() },
      capabilities: { showDeleteFile: false, canDeleteFile: false },
    });

    expect(screen.queryByRole("menuitem", { name: "Delete file" })).toBeNull();
    expect(screen.getAllByRole("menuitem")).toHaveLength(1);
  });

  it("offers use translation as source only when the file allows it", () => {
    vi.useFakeTimers();
    try {
      const onUseTranslationAsSource = vi.fn();
      const file = createBrowsedFile({ sourcePath: "docs/brief.docx" });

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
      vi.advanceTimersByTime(1);
      expect(onUseTranslationAsSource).toHaveBeenCalledWith(file);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("actions that use AI", () => {
  it("lets the app leave them out", () => {
    renderMenu({ fileActions: { onTranslateFile: vi.fn(), renderAiAction: () => null } });

    expect(screen.queryByRole("menuitem", { name: "Translate with agent" })).toBeNull();
    expect(screen.getByRole("menuitem", { name: /Open editor/ })).toBeInTheDocument();
  });
});
