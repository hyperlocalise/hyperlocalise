// @vitest-environment happy-dom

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

import { getAutomationShortcutText, listAutomationShortcuts } from "./automation-shortcut-keys";

describe("automation shortcut keys", () => {
  it("lists canvas-only shortcuts on the visual workflow surface", () => {
    expect(listAutomationShortcuts("automation")).not.toContain("addNode");
    expect(listAutomationShortcuts("visual_workflow")).toEqual(
      expect.arrayContaining(["addNode", "duplicate", "fitView", "primary"]),
    );
    expect(listAutomationShortcuts("visual_workflow")).not.toContain("assistant");
    expect(listAutomationShortcuts("visual_workflow", { assistant: true })).toContain("assistant");
  });

  it("names the modifier for the current platform", () => {
    expect(getAutomationShortcutText(true, "undo")).toBe("⌘Z");
    expect(getAutomationShortcutText(false, "undo")).toBe("Ctrl+Z");
    expect(getAutomationShortcutText(true, "redo")).toBe("⌘⇧Z");
    expect(getAutomationShortcutText(false, "primary")).toBe("Ctrl+Enter");
  });
});
