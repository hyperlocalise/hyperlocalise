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
  children,
}: {
  loader: ContentEditorTargetBatcher | null;
  children: ReactNode;
}) {
  return <NativeTargetContext.Provider value={loader}>{children}</NativeTargetContext.Provider>;
}
