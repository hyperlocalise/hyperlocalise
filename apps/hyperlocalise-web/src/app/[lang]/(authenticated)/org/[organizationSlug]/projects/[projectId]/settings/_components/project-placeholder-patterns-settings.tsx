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
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { ApiResponseError, readApiResponseError } from "@/lib/api-error";
import { apiClient } from "@/lib/api-client-instance";
import { normalizePlaceholderPatterns } from "@/lib/i18n/placeholder-patterns";
import { PlaceholderPatternsSettings } from "@/packages/projects/setting-editor-behavior/placeholder-patterns-settings";
import { projectPlaceholderPatternsSettingsMessages as messages } from "@/packages/projects/setting-editor-behavior/placeholder-patterns-settings.messages";

function placeholderPatternsApi() {
  return apiClient.api.orgs[":organizationSlug"].projects[":projectId"]["placeholder-patterns"];
}

export function projectPlaceholderPatternsQueryKey(organizationSlug: string, projectId: string) {
  return ["project-placeholder-patterns", organizationSlug, projectId] as const;
}

/** Loads and saves the placeholder patterns of a project of the workspace. */
export function ProjectPlaceholderPatternsSettings({
  organizationSlug,
  projectId,
  canManage,
  onDirtyChange,
}: {
  organizationSlug: string;
  projectId: string;
  canManage: boolean;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const queryKey = projectPlaceholderPatternsQueryKey(organizationSlug, projectId);

  const patternsQuery = useQuery({
    queryKey,
    queryFn: async () => {
      const fallback = intl.formatMessage(messages.loadFailed);
      try {
        const response = await placeholderPatternsApi().$get({
          param: { organizationSlug, projectId },
        });
        if (response.status !== 200) {
          throw await readApiResponseError(response, fallback);
        }
        const body = await response.json();
        return normalizePlaceholderPatterns(body.placeholderPatterns);
      } catch (error) {
        if (error instanceof ApiResponseError) {
          throw error;
        }
        throw new Error(fallback, { cause: error instanceof Error ? error : undefined });
      }
    },
  });

  return (
    <PlaceholderPatternsSettings
      patterns={patternsQuery.data}
      loadError={patternsQuery.error?.message ?? null}
      canManage={canManage}
      onDirtyChange={onDirtyChange}
      onRetry={() => void patternsQuery.refetch()}
      onSave={async (placeholderPatterns) => {
        const response = await placeholderPatternsApi().$put({
          param: { organizationSlug, projectId },
          json: { placeholderPatterns },
        });
        if (response.status !== 200) {
          throw await readApiResponseError(response, intl.formatMessage(messages.saveFailed));
        }
        const body = await response.json();
        queryClient.setQueryData(queryKey, normalizePlaceholderPatterns(body.placeholderPatterns));
        // Files that use the project's patterns change with them.
        void queryClient.invalidateQueries({ queryKey: ["project-file-message-format"] });
      }}
    />
  );
}
