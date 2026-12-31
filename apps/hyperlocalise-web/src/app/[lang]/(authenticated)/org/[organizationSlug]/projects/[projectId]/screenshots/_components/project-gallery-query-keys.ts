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
import { useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { contextCoverageQueryKey } from "@/components/visual-context/context-coverage-model";

export const projectScreenshotsQueryKey = (organizationSlug: string, projectId: string) =>
  ["project-screenshots", organizationSlug, projectId] as const;

export const projectCapturesQueryKey = (organizationSlug: string, projectId: string) =>
  ["project-captures", organizationSlug, projectId] as const;

export const projectCaptureBindingsQueryKey = (
  organizationSlug: string,
  projectId: string,
  revisionId: string | null,
) => ["project-capture-bindings", organizationSlug, projectId, revisionId] as const;

/** Every screenshot's detail; add an id for one. */
export const projectScreenshotDetailsQueryKey = (organizationSlug: string, projectId: string) =>
  ["project-screenshot", organizationSlug, projectId] as const;

/** The gallery, the open item and the figures all change with the strings that are linked. */
export function useInvalidateGallery(organizationSlug: string, projectId: string) {
  const queryClient = useQueryClient();
  return useCallback(
    () =>
      Promise.all(
        [
          projectScreenshotsQueryKey,
          projectCapturesQueryKey,
          projectScreenshotDetailsQueryKey,
          contextCoverageQueryKey,
        ].map((key) =>
          queryClient.invalidateQueries({ queryKey: key(organizationSlug, projectId) }),
        ),
      ),
    [queryClient, organizationSlug, projectId],
  );
}
