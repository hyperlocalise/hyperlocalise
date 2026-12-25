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
import { useIntl } from "react-intl";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  fetchTranslationMemory,
  translationMemoryQueryKey,
} from "@/lib/memory/translation-memory-query";
import type { FilesToAlign } from "@/packages/memories/aligning-files/align-files";
import { AlignFilesPage } from "@/packages/memories/aligning-files/align-files-page";
import { alignFilesPageMessages as messages } from "@/packages/memories/aligning-files/align-files-page.messages";

import { useStartMemoryImport } from "../../_components/use-start-memory-import";

/** Aligns two files for a memory. */
export function WorkspaceAlignFilesPage({
  organizationSlug,
  memoryId,
}: {
  organizationSlug: string;
  memoryId: string;
}) {
  const intl = useIntl();
  const { client, loading } = useGoSvcClient();
  const startImport = useStartMemoryImport({ organizationSlug, memoryId });
  const memoryQuery = useQuery({
    queryKey: translationMemoryQueryKey(organizationSlug, memoryId),
    enabled: !loading,
    queryFn: ({ signal }) =>
      fetchTranslationMemory({
        client,
        organizationSlug,
        memoryId,
        signal,
        fallbackMessage: intl.formatMessage(messages.loadFailedDescription),
      }),
  });
  const memory = memoryQuery.data;
  const align = async (files: FilesToAlign) => {
    try {
      return await client.memory.entries.align(organizationSlug, memoryId, files);
    } catch (error) {
      throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.alignFailed)), {
        cause: error,
      });
    }
  };

  return (
    <AlignFilesPage
      memory={
        memory
          ? {
              id: memoryId,
              name: memory.name,
              localeCoverage: memory.localeCoverage,
              canEdit: memory.capabilities?.edit.allowed ?? false,
            }
          : null
      }
      isLoading={memoryQuery.isPending}
      loadError={memoryQuery.error?.message}
      isRetrying={memoryQuery.isFetching}
      onRetry={() => void memoryQuery.refetch()}
      memoryLink={<OrgNavLink href={`/org/${organizationSlug}/translation-memories/${memoryId}`} />}
      onAlign={align}
      onImport={startImport}
    />
  );
}
