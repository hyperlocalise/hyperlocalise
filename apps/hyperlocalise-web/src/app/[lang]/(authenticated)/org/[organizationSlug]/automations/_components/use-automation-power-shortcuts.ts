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
import { useState } from "react";
import { useHotkeys } from "react-hotkeys-hook";

import {
  hasForeignShortcutModal,
  hasOpenShortcutModal,
  isEditableShortcutTarget,
} from "./automation-shortcut-keys";
import { useAutomationAssistant } from "./automation-assistant-session-provider";

function ignoreWhenModal(): boolean {
  return hasOpenShortcutModal();
}

function ignoreWhenTypingOrModal(event: KeyboardEvent): boolean {
  return isEditableShortcutTarget(event.target) || ignoreWhenModal();
}

/**
 * Binds the shared automation shortcuts and owns the shortcuts dialog. Save and
 * the primary action (run, create, or test) work in fields. Unmodified keys do not.
 */
export function useAutomationPowerShortcuts({
  enabled = true,
  onSave,
  onPrimary,
  onAddNode,
  onFitView,
  onDuplicate,
  onCopySelection,
  onPasteSelection,
}: {
  enabled?: boolean;
  onSave?: () => void;
  onPrimary?: () => void;
  onAddNode?: () => void;
  onFitView?: () => void;
  onDuplicate?: () => void;
  onCopySelection?: () => void;
  onPasteSelection?: () => void;
}): {
  shortcutsOpen: boolean;
  setShortcutsOpen: (open: boolean) => void;
} {
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  useHotkeys(
    "mod+s",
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
    "mod+enter",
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
    "n",
    () => onAddNode?.(),
    {
      enabled: enabled && Boolean(onAddNode),
      enableOnFormTags: false,
      preventDefault: true,
      useKey: true,
      ignoreEventWhen: ignoreWhenTypingOrModal,
    },
    [enabled, onAddNode],
  );

  useHotkeys(
    "mod+d",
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
    "f",
    () => onFitView?.(),
    {
      enabled: enabled && Boolean(onFitView),
      enableOnFormTags: false,
      preventDefault: true,
      useKey: true,
      ignoreEventWhen: ignoreWhenTypingOrModal,
    },
    [enabled, onFitView],
  );

  useHotkeys(
    "?",
    () => setShortcutsOpen((open) => !open),
    {
      enabled,
      enableOnFormTags: false,
      preventDefault: true,
      useKey: true,
      ignoreEventWhen: (event) =>
        isEditableShortcutTarget(event.target) || hasForeignShortcutModal(),
    },
    [enabled],
  );

  return { shortcutsOpen, setShortcutsOpen };
}

export function useAutomationAssistantShortcut(enabled = true) {
  const assistant = useAutomationAssistant();

  useHotkeys(
    "mod+/",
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
