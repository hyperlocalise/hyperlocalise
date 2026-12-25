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
import { createContext, useContext, useEffect, type ReactNode } from "react";

import { ContentEditorLiveEditingContext } from "@/packages/content-editor/working-together/live-editing";

import type { ContentEditorLiveSync } from "./content-editor-live-sync";

const ContentEditorLiveSyncContext = createContext<ContentEditorLiveSync | null>(null);

/** Follows the open files live, for the editor and for what shows the other people in it. */
export function ContentEditorLiveSyncProvider({
  value,
  children,
}: {
  value: ContentEditorLiveSync | null;
  children: ReactNode;
}) {
  return (
    <ContentEditorLiveSyncContext.Provider value={value}>
      <ContentEditorLiveEditingContext.Provider value={value}>
        {children}
      </ContentEditorLiveEditingContext.Provider>
    </ContentEditorLiveSyncContext.Provider>
  );
}

/** The open editor's live reads, or null where it reads over REST alone. */
export const useContentEditorLiveSync = () => useContext(ContentEditorLiveSyncContext);

/** Keeps these languages of the open list live while the component that shows them is mounted. */
export function useContentEditorLiveLocales(targetLocales: readonly string[]) {
  const liveSync = useContentEditorLiveSync();
  const key = targetLocales.join("\0");
  useEffect(() => {
    liveSync?.showLocales(key ? key.split("\0") : []);
  }, [liveSync, key]);
  useEffect(() => () => liveSync?.showLocales([]), [liveSync]);
}
