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
import { observer } from "mobx-react-lite";
import { useCallback, useEffect, useState } from "react";
import { FormattedMessage } from "react-intl";

import {
  useEditorRowPreferences,
  useOptionalUserPreferences,
} from "@/components/user-preferences/user-preferences-provider";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { useHotkeys } from "@/hooks/use-hotkeys";
import { contentEditorRowSizeMessages } from "@/packages/content-editor/choosing-row-size/row-size.messages";
import {
  nextContentEditorTextSize,
  type ContentEditorTextSize,
} from "@/packages/content-editor/choosing-row-size/text-size";
import { getCatShortcutHotkey } from "@/packages/content-editor/using-shortcuts/keyboard-shortcuts";

import type { ContentEditorDensity } from "@/packages/content-editor/browsing-strings/row-density";
import { useContentEditorWorkspace } from "./content-editor-workspace-context";

/**
 * Copies the account's row size, text size and One line per segment setting into the editor
 * once they load, and again whenever they change (from Settings, or when a save
 * fails and rolls back). Until then the editor uses this browser's copy.
 */
export const ContentEditorRowPreferencesSync = observer(function ContentEditorRowPreferencesSync() {
  const store = useContentEditorWorkspace();
  const account = useEditorRowPreferences();
  const editorDensity = account?.editorDensity;
  const editorOneLine = account?.editorOneLine;
  const editorTextSize = account?.editorTextSize;

  useEffect(() => {
    if (
      editorDensity === undefined ||
      editorOneLine === undefined ||
      editorTextSize === undefined
    ) {
      return;
    }
    store.ui.setDensity(editorDensity);
    store.ui.setOneLine(editorOneLine);
    store.ui.setTextSize(editorTextSize);
  }, [editorDensity, editorOneLine, editorTextSize, store]);

  return null;
});

/**
 * Changes the editor's row and text size settings at once and saves them to the account, so they
 * follow the person to other browsers. Outside the preferences provider (Storybook,
 * tests) only the editor and this browser change.
 */
export function useContentEditorRowPreferenceActions() {
  const store = useContentEditorWorkspace();
  const preferences = useOptionalUserPreferences();
  // Saving before the account loads would overwrite it with defaults.
  const update = preferences && !preferences.isLoading ? preferences.update : undefined;

  const setDensity = useCallback(
    (density: ContentEditorDensity) => {
      store.ui.setDensity(density);
      // The provider shows a toast and rolls back when the save fails.
      void update?.({ editorDensity: density }).catch(() => undefined);
    },
    [store, update],
  );

  const setOneLine = useCallback(
    (oneLine: boolean) => {
      store.ui.setOneLine(oneLine);
      void update?.({ editorOneLine: oneLine }).catch(() => undefined);
    },
    [store, update],
  );

  const setTextSize = useCallback(
    (textSize: ContentEditorTextSize) => {
      store.ui.setTextSize(textSize);
      void update?.({ editorTextSize: textSize }).catch(() => undefined);
    },
    [store, update],
  );

  return { setDensity, setOneLine, setTextSize };
}

const WHILE_TYPING_OPTIONS = {
  enableOnFormTags: true,
  enableOnContentEditable: true,
  preventDefault: true,
} as const;

/** Makes the text larger or smaller from the keyboard, and tells screen readers the new size. */
export const ContentEditorTextSizeShortcuts = observer(function ContentEditorTextSizeShortcuts() {
  const store = useContentEditorWorkspace();
  const { setTextSize } = useContentEditorRowPreferenceActions();
  const [announced, setAnnounced] = useState<ContentEditorTextSize | null>(null);

  const change = useCallback(
    (direction: "larger" | "smaller") => {
      const next = nextContentEditorTextSize(store.ui.textSize, direction);
      if (next !== null) {
        setTextSize(next);
      }
      setAnnounced(store.ui.textSize);
    },
    [setTextSize, store],
  );

  useHotkeys(
    getCatShortcutHotkey("largerText"),
    () => change("larger"),
    // A US keyboard types a colon with another key.
    { ...WHILE_TYPING_OPTIONS, ignoreEventWhen: (event) => event.code === "Semicolon" },
    [change],
  );
  useHotkeys(
    getCatShortcutHotkey("smallerText"),
    () => change("smaller"),
    { ...WHILE_TYPING_OPTIONS, ignoreEventWhen: (event) => event.code === "Semicolon" },
    [change],
  );

  return (
    <VisuallyHidden role="status">
      {announced === null ? null : (
        <FormattedMessage
          {...contentEditorRowSizeMessages.textSizeAnnouncement}
          values={{ size: announced / 100 }}
        />
      )}
    </VisuallyHidden>
  );
});
