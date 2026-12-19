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
import { describe, expect, it } from "vite-plus/test";

import { ViewToolbarFilterMenuUiStore, ViewToolbarViewsUiStore } from "./view-toolbar-ui-store";

describe("ViewToolbarViewsUiStore", () => {
  it("submits a trimmed new view name and closes the popover", () => {
    const ui = new ViewToolbarViewsUiStore();
    ui.setSaveOpen(true);
    ui.setNewViewName("   ");
    expect(ui.canSubmitNewView).toBe(false);
    expect(ui.submitNewView()).toBeNull();
    expect(ui.saveOpen).toBe(true);

    ui.setNewViewName("  QA pass ");
    expect(ui.submitNewView()).toBe("QA pass");
    expect(ui.saveOpen).toBe(false);
    expect(ui.newViewName).toBe("");
  });

  it("returns a rename only when the name changed", () => {
    const ui = new ViewToolbarViewsUiStore();
    ui.startRename("mine", "Mine");
    expect(ui.renameDraft).toBe("Mine");
    expect(ui.finishRename("Mine")).toBeNull();
    expect(ui.renamingViewId).toBeNull();

    ui.startRename("mine", "Mine");
    ui.setRenameDraft(" Ours ");
    expect(ui.finishRename("Mine")).toBe("Ours");

    ui.startRename("mine", "Mine");
    ui.cancelRename();
    expect(ui.renamingViewId).toBeNull();
  });
});

describe("ViewToolbarFilterMenuUiStore", () => {
  it("resets the drill-in when the menu closes", () => {
    const ui = new ViewToolbarFilterMenuUiStore();
    ui.toggleFromShortcut();
    expect(ui.open).toBe(true);
    expect(ui.openedByShortcut).toBe(true);

    ui.focusCategory("status");
    ui.setOptionQuery("rev");
    ui.toggleFromShortcut();

    expect(ui.open).toBe(false);
    expect(ui.openedByShortcut).toBe(false);
    expect(ui.activeCategory).toBeNull();
    expect(ui.optionQuery).toBe("");
  });

  it("focuses categories on hover only where the flyout is used", () => {
    const ui = new ViewToolbarFilterMenuUiStore();
    ui.hoverCategory("status");
    expect(ui.activeCategory).toBe("status");

    ui.leaveCategory();
    ui.setNarrow(true);
    ui.hoverCategory("status");
    expect(ui.activeCategory).toBeNull();
  });
});
