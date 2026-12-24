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
import { useQuery } from "@tanstack/react-query";

import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

/**
 * What a translation needs before the project delivers it: undefined until it is loaded, and
 * `unknown` when it could not be.
 */
export function useProjectDeliveryRequirement(input: {
  organizationSlug: string;
  projectId: string;
  enabled: boolean;
}) {
  const { client } = useGoSvcClient();
  const { data, isError } = useQuery({
    // Shared with the settings page, so a change there shows here at once.
    queryKey: ["project-content-editor-behavior", input.organizationSlug, input.projectId],
    queryFn: async () => {
      const body = await client.project.contentEditorBehavior(
        input.organizationSlug,
        input.projectId,
      );
      return body.contentEditorBehavior;
    },
    enabled: input.enabled,
  });
  if (!data && isError) return "unknown" as const;
  return data?.deliveryRequirement;
}
