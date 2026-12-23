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
import { joinKeyCaps, shortcutCaps } from "@/components/ui/shortcuts/shortcut-keys";

export type AutomationShortcutId =
  | "save"
  | "primary"
  | "assistant"
  | "undo"
  | "redo"
  | "addNode"
  | "duplicate"
  | "fitView";

export type AutomationShortcutSurface = "automation" | "visual_workflow";

const AUTOMATION_SHORTCUTS: readonly AutomationShortcutId[] = [
  "save",
  "primary",
  "assistant",
  "undo",
  "redo",
];

const VISUAL_WORKFLOW_SHORTCUTS: readonly AutomationShortcutId[] = [
  "save",
  "primary",
  "assistant",
  "undo",
  "redo",
  "addNode",
  "duplicate",
  "fitView",
];

/** The shortcuts listed for a surface, in the order the dialog shows them. */
export function listAutomationShortcuts(
  surface: AutomationShortcutSurface,
  { assistant = false }: { assistant?: boolean } = {},
): readonly AutomationShortcutId[] {
  const rows = surface === "visual_workflow" ? VISUAL_WORKFLOW_SHORTCUTS : AUTOMATION_SHORTCUTS;
  return assistant ? rows : rows.filter((id) => id !== "assistant");
}

/** The keys of each shortcut, in the form the shared shortcut components read. */
export const AUTOMATION_SHORTCUT_KEYS: Record<AutomationShortcutId, string> = {
  save: "mod+s",
  primary: "mod+enter",
  assistant: "mod+i",
  undo: "mod+z",
  redo: "mod+shift+z",
  addNode: "n",
  duplicate: "mod+d",
  fitView: "f",
};

export function getAutomationShortcutText(isMac: boolean, shortcut: AutomationShortcutId): string {
  return joinKeyCaps(shortcutCaps(AUTOMATION_SHORTCUT_KEYS[shortcut], isMac)[0]![0]!, isMac);
}
