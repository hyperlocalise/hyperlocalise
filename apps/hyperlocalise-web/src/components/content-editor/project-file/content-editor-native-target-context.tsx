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
import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { ContentEditorLiveSync } from "./live-sync/content-editor-live-sync";
import {
  ContentEditorFailuresContext,
  type ContentEditorFailures,
} from "@/packages/content-editor/showing-failures/failures";
import { ContentEditorLiveSyncProvider } from "./live-sync/content-editor-live-sync-context";
import {
  ContentEditorRefusedSavesContext,
  type ContentEditorRefusedSaves,
} from "@/packages/content-editor/working-together/refused-saves";
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import {
  createTargetBatcher,
  type ContentEditorTargetBatcher,
} from "./content-editor-target-batcher";

const NativeTargetContext = createContext<ContentEditorTargetBatcher | null>(null);
export const useNativeTargetLoader = () => useContext(NativeTargetContext);

/** One batcher per native project: the queue primes it and every row reads through it. */
export function useNativeTargetBatcher({
  client,
  organizationSlug,
  projectId,
  enabled,
}: {
  client: GoSvcClient;
  organizationSlug: string;
  projectId: string;
  enabled: boolean;
}) {
  return useMemo(
    () =>
      enabled
        ? createTargetBatcher(
            async (body, signal) =>
              (
                await client.cat.targets(
                  organizationSlug,
                  projectId,
                  { ...body, includeQa: true },
                  { signal },
                )
              ).targets,
          )
        : null,
    [client, organizationSlug, projectId, enabled],
  );
}

export function NativeTargetProvider({
  loader,
  liveSync = null,
  refusedSaves = null,
  failures = null,
  children,
}: {
  loader: ContentEditorTargetBatcher | null;
  /** Set when the editor follows its strings live as well. */
  liveSync?: ContentEditorLiveSync | null;
  /** Shows refused saves in an editor without live sync. */
  refusedSaves?: ContentEditorRefusedSaves | null;
  /** Says next to a string, or above the list, what could not be done. */
  failures?: ContentEditorFailures | null;
  children: ReactNode;
}) {
  return (
    <NativeTargetContext.Provider value={loader}>
      <ContentEditorLiveSyncProvider value={liveSync}>
        <ContentEditorRefusedSavesContext.Provider value={refusedSaves}>
          <ContentEditorFailuresContext.Provider value={failures}>
            {children}
          </ContentEditorFailuresContext.Provider>
        </ContentEditorRefusedSavesContext.Provider>
      </ContentEditorLiveSyncProvider>
    </NativeTargetContext.Provider>
  );
}
