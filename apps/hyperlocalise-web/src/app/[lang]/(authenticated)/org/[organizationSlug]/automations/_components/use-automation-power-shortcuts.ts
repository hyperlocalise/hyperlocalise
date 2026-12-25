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
import { useIntl, type MessageDescriptor } from "react-intl";

import { isTypingTarget } from "@/components/ui/shortcuts/shortcut-keys";
import { SHORTCUT_PRIORITY } from "@/components/ui/shortcuts/shortcut-store";
import { useShortcutGroup } from "@/components/ui/shortcuts/use-shortcut-group";
import { hasOpenShortcutModal, useHotkeys } from "@/hooks/use-hotkeys";

import { useAutomationAssistant } from "./automation-assistant-session-provider";
import {
  AUTOMATION_SHORTCUT_KEYS,
  listAutomationShortcuts,
  type AutomationShortcutId,
  type AutomationShortcutSurface,
} from "@/packages/automations/editing-automations/automation-shortcut-keys";
import { automationShortcutsMessages as messages } from "@/packages/automations/editing-automations/automation-shortcuts.messages";

function ignoreWhenModal(): boolean {
  return hasOpenShortcutModal();
}

function ignoreWhenTypingOrModal(event: KeyboardEvent): boolean {
  return isTypingTarget(event.target) || ignoreWhenModal();
}

function shortcutLabel(
  shortcut: AutomationShortcutId,
  surface: AutomationShortcutSurface,
  mode: "create" | "detail",
): MessageDescriptor {
  if (shortcut !== "primary") {
    return messages[shortcut];
  }
  if (surface === "visual_workflow") {
    return messages.testWorkflow;
  }
  return mode === "create" ? messages.create : messages.runNow;
}

/**
 * Binds the shared automation shortcuts and lists them under `?`. Save and
 * the primary action (run, create, or test) work in fields. Unmodified keys do not.
 */
export function useAutomationPowerShortcuts({
  surface,
  mode = "detail",
  assistant = false,
  enabled = true,
  onSave,
  onPrimary,
  onAddNode,
  onFitView,
  onDuplicate,
  onCopySelection,
  onPasteSelection,
}: {
  surface: AutomationShortcutSurface;
  mode?: "create" | "detail";
  /** Lists the assistant's shortcut, where the page offers the assistant. */
  assistant?: boolean;
  enabled?: boolean;
  onSave?: () => void;
  onPrimary?: () => void;
  onAddNode?: () => void;
  onFitView?: () => void;
  onDuplicate?: () => void;
  onCopySelection?: () => void;
  onPasteSelection?: () => void;
}) {
  const intl = useIntl();
  useShortcutGroup({
    id: "automation",
    label: intl.formatMessage(
      surface === "visual_workflow" ? messages.groupWorkflow : messages.groupAutomation,
    ),
    priority: SHORTCUT_PRIORITY.page,
    shortcuts: listAutomationShortcuts(surface, { assistant }).map((id) => ({
      id,
      label: intl.formatMessage(shortcutLabel(id, surface, mode)),
      keys: AUTOMATION_SHORTCUT_KEYS[id],
    })),
  });

  useHotkeys(
    AUTOMATION_SHORTCUT_KEYS.save,
    () => onSave?.(),
    {
      enabled: enabled && Boolean(onSave),
      enableOnFormTags: true,
      enableOnContentEditable: true,
      preventDefault: true,
      ignoreEventWhen: ignoreWhenModal,
    },
    [enabled, onSave],
  );

  useHotkeys(
    AUTOMATION_SHORTCUT_KEYS.primary,
    () => onPrimary?.(),
    {
      enabled: enabled && Boolean(onPrimary),
      enableOnFormTags: true,
      enableOnContentEditable: true,
      preventDefault: true,
      ignoreEventWhen: ignoreWhenModal,
    },
    [enabled, onPrimary],
  );

  useHotkeys(
    AUTOMATION_SHORTCUT_KEYS.addNode,
    () => onAddNode?.(),
    {
      enabled: enabled && Boolean(onAddNode),
      enableOnFormTags: false,
      preventDefault: true,
      ignoreEventWhen: ignoreWhenTypingOrModal,
    },
    [enabled, onAddNode],
  );

  useHotkeys(
    AUTOMATION_SHORTCUT_KEYS.duplicate,
    () => onDuplicate?.(),
    {
      enabled: enabled && Boolean(onDuplicate),
      enableOnFormTags: false,
      preventDefault: true,
      ignoreEventWhen: ignoreWhenTypingOrModal,
    },
    [enabled, onDuplicate],
  );

  useHotkeys(
    "mod+c",
    () => onCopySelection?.(),
    {
      enabled: enabled && Boolean(onCopySelection),
      enableOnFormTags: false,
      preventDefault: true,
      ignoreEventWhen: ignoreWhenTypingOrModal,
    },
    [enabled, onCopySelection],
  );

  useHotkeys(
    "mod+v",
    () => onPasteSelection?.(),
    {
      enabled: enabled && Boolean(onPasteSelection),
      enableOnFormTags: false,
      preventDefault: true,
      ignoreEventWhen: ignoreWhenTypingOrModal,
    },
    [enabled, onPasteSelection],
  );

  useHotkeys(
    AUTOMATION_SHORTCUT_KEYS.fitView,
    () => onFitView?.(),
    {
      enabled: enabled && Boolean(onFitView),
      enableOnFormTags: false,
      preventDefault: true,
      ignoreEventWhen: ignoreWhenTypingOrModal,
    },
    [enabled, onFitView],
  );
}

export function useAutomationAssistantShortcut(enabled = true) {
  const assistant = useAutomationAssistant();

  useHotkeys(
    AUTOMATION_SHORTCUT_KEYS.assistant,
    () => assistant?.setOpen(!assistant.open),
    {
      enabled: enabled && Boolean(assistant),
      enableOnFormTags: true,
      preventDefault: true,
      ignoreEventWhen: ignoreWhenModal,
    },
    [enabled, assistant],
  );
}
