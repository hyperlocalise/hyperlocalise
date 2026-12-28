"use client";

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
import { hasOpenShortcutModal, useHotkeys } from "@/hooks/use-hotkeys";
import { AUTOMATION_SHORTCUT_KEYS } from "@/packages/automations/editing-automations/automation-shortcut-keys";

import { useAutomationAssistant } from "./automation-assistant-session-provider";

/** Opens and closes the assistant from the keyboard, where the page offers it. */
export function useAutomationAssistantShortcut(enabled = true) {
  const assistant = useAutomationAssistant();

  useHotkeys(
    AUTOMATION_SHORTCUT_KEYS.assistant,
    () => assistant?.setOpen(!assistant.open),
    {
      enabled: enabled && Boolean(assistant),
      enableOnFormTags: true,
      preventDefault: true,
      ignoreEventWhen: () => hasOpenShortcutModal(),
    },
    [enabled, assistant],
  );
}
