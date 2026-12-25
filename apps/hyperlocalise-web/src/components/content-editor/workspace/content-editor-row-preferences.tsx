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
import { useCallback, useEffect } from "react";

import {
  useEditorRowPreferences,
  useOptionalUserPreferences,
} from "@/components/user-preferences/user-preferences-provider";

import type { ContentEditorDensity } from "@/packages/content-editor/browsing-strings/row-density";
import { useContentEditorWorkspace } from "./content-editor-workspace-context";

/**
 * Copies the account's row size and One line per segment setting into the editor
 * once they load, and again whenever they change (from Settings, or when a save
 * fails and rolls back). Until then the editor uses this browser's copy.
 */
export const ContentEditorRowPreferencesSync = observer(function ContentEditorRowPreferencesSync() {
  const store = useContentEditorWorkspace();
  const account = useEditorRowPreferences();
  const editorDensity = account?.editorDensity;
  const editorOneLine = account?.editorOneLine;

  useEffect(() => {
    if (editorDensity === undefined || editorOneLine === undefined) {
      return;
    }
    store.ui.setDensity(editorDensity);
    store.ui.setOneLine(editorOneLine);
  }, [editorDensity, editorOneLine, store]);

  return null;
});

/**
 * Changes the editor's row settings at once and saves them to the account, so they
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

  return { setDensity, setOneLine };
}
