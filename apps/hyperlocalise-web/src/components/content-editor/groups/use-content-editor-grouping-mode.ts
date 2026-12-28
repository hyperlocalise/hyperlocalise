"use client";

/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License 1.1,
 * use of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@workos-inc/authkit-nextjs/components";
import { useQuery } from "@tanstack/react-query";

import {
  readBrowserLocalStorageItem,
  removeBrowserLocalStorageItem,
  writeBrowserLocalStorageItem,
} from "@/lib/primitives/browser-local-storage/browser-local-storage";
import { useHarmoniaReads } from "@/lib/harmonia/harmonia-provider";
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import {
  attemptCatPageNavigation,
  type ContentEditorPageNavigationGuardRef,
} from "../workspace/content-editor-page-navigation-guard";
import type { ContentEditorGroupingViewMode } from "@/packages/content-editor/using-toolbar/view-menu";

type View = ContentEditorGroupingViewMode;

export type ContentEditorGroupingMode = {
  view: View;
  preference: View | null;
  changeView: (next: View | null) => void;
  /** False until the personal preference and project default are known. */
  ready: boolean;
};

/**
 * Resolves whether the queue loads one row per string or one row per identical source
 * text. A personal preference wins over the project default; a direct segment link
 * always opens individual strings so the linked row exists in the queue.
 */
export function useContentEditorGroupingMode(input: {
  client: GoSvcClient;
  organizationSlug: string;
  projectId: string;
  enabled: boolean;
  /**
   * False for someone who reaches the project only through a task: they cannot read the
   * project's settings, so they start on individual strings until they choose otherwise.
   */
  readsProjectDefault?: boolean;
  initialSegmentKey?: string | null;
  navigationGuardRef: ContentEditorPageNavigationGuardRef;
}): ContentEditorGroupingMode {
  const { user } = useAuth();
  const storageKey = `cat-grouping-v1:${user?.id ?? "anonymous"}:${input.organizationSlug}:${input.projectId}`;
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [preference, setPreference] = useState<View | null>(null);
  const readsProjectDefault = input.readsProjectDefault ?? true;
  const [defaultView, setDefaultView] = useState<View | null>(
    readsProjectDefault ? null : "individual",
  );
  const [openedDirectly, setOpenedDirectly] = useState(Boolean(input.initialSegmentKey));

  useEffect(() => {
    setOpenedDirectly(Boolean(input.initialSegmentKey));
  }, [input.initialSegmentKey]);

  useEffect(() => {
    const value = readBrowserLocalStorageItem(storageKey);
    setPreference(value === "individual" || value === "grouped" ? value : null);
    setLoadedKey(storageKey);
  }, [storageKey]);

  // With live reads, a file opened before shows at once: start from the default last read here.
  // A default changed since then applies the next time.
  const rememberedDefaultKey = `cat-grouping-default-v1:${user?.id ?? "anonymous"}:${input.organizationSlug}:${input.projectId}`;
  const remembersDefault = useHarmoniaReads() !== null && readsProjectDefault;
  if (defaultView === null && remembersDefault && loadedKey === storageKey) {
    const remembered = readBrowserLocalStorageItem(rememberedDefaultKey);
    if (remembered === "individual" || remembered === "grouped") setDefaultView(remembered);
  }

  const needsDefault = input.enabled && loadedKey === storageKey && !preference;
  const behavior = useQuery({
    queryKey: ["cat-grouping-default", input.organizationSlug, input.projectId],
    queryFn: ({ signal }) =>
      input.client.project.contentEditorBehavior(input.organizationSlug, input.projectId, {
        signal,
      }),
    enabled: needsDefault && (defaultView === null || remembersDefault),
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    retry: false,
  });
  // Snapshot the default once. A later policy refresh must not regroup an active draft.
  if (defaultView === null && (behavior.data || behavior.isError)) {
    setDefaultView(
      behavior.data?.contentEditorBehavior.automaticallyGroupIdenticalStrings
        ? "grouped"
        : "individual",
    );
  }

  const currentDefault = behavior.data?.contentEditorBehavior.automaticallyGroupIdenticalStrings;
  useEffect(() => {
    if (remembersDefault && currentDefault !== undefined) {
      writeBrowserLocalStorageItem(rememberedDefaultKey, currentDefault ? "grouped" : "individual");
    }
  }, [currentDefault, rememberedDefaultKey, remembersDefault]);

  const changeView = useCallback(
    (next: View | null) =>
      attemptCatPageNavigation(input.navigationGuardRef, () => {
        setOpenedDirectly(false);
        setPreference(next);
        if (next === null) removeBrowserLocalStorageItem(storageKey);
        else writeBrowserLocalStorageItem(storageKey, next);
      }),
    [input.navigationGuardRef, storageKey],
  );

  if (!input.enabled) {
    return { view: "individual", preference, changeView, ready: true };
  }
  const view = openedDirectly ? "individual" : (preference ?? defaultView ?? "individual");
  const ready =
    loadedKey === storageKey && (openedDirectly || preference !== null || defaultView !== null);
  return { view, preference, changeView, ready };
}
