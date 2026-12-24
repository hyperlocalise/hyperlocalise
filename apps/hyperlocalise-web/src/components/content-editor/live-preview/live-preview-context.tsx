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
import { createContext, use, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";

import {
  LivePreviewController,
  type LivePreviewSessionResult,
} from "./store/live-preview-controller";
import { LivePreviewStore } from "./store/live-preview-store";

export type LivePreview = {
  /** The staging pages that the project's settings list. Never empty. */
  sites: readonly string[];
  store: LivePreviewStore;
  controller: Pick<LivePreviewController, "open" | "focus" | "close" | "changeLocale" | "show">;
};

/** Null where the project has no staging page that shows drafts. */
export const LivePreviewContext = createContext<LivePreview | null>(null);

export function useLivePreview() {
  return use(LivePreviewContext);
}

/** One live preview for the open editor. It ends when the editor closes. */
export function useProjectLivePreview(input: {
  client: Pick<GoSvcClient, "project">;
  organizationSlug: string;
  projectId: string;
  sites: readonly string[] | undefined;
}): LivePreview | null {
  const { client, organizationSlug, projectId, sites } = input;
  const [store] = useState(() => new LivePreviewStore());
  // The client is a new one when the sign-in changes, which must not end an open preview.
  const clientRef = useRef(client);
  useLayoutEffect(() => {
    clientRef.current = client;
  }, [client]);
  const controller = useMemo(
    () =>
      new LivePreviewController(
        store,
        projectId,
        async (origin): Promise<LivePreviewSessionResult> => {
          try {
            const { livePreviewSession } = await clientRef.current.project.createLivePreviewSession(
              organizationSlug,
              projectId,
              origin,
            );
            return { ok: true, ...livePreviewSession };
          } catch (error) {
            const refused =
              error instanceof GoSvcClientError && (error.status === 403 || error.status === 404);
            return { ok: false, problem: refused ? "notAuthorized" : "unavailable" };
          }
        },
      ),
    [organizationSlug, projectId, store],
  );
  useEffect(() => controller.close, [controller]);

  return useMemo(
    () => (sites?.length ? { sites, store, controller } : null),
    [controller, sites, store],
  );
}
