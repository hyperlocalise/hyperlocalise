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

import { organizationImages } from "@/lib/files/organization-images";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  hasEditableText,
  type Guideline,
} from "@/packages/guidelines/editing-guidelines/guideline";
import {
  GuidelineTextDialog,
  type GuidelineChange,
} from "@/packages/guidelines/editing-guidelines/guideline-text-dialog";

import {
  guidelineDocumentsQueryKey,
  PROCESSING_POLL_MS,
  useUploadGuideline,
  withGuidelineFailureReason,
} from "./guideline-documents";

/** `GuidelineTextDialog` that loads the text of a guideline and saves it. */
export function WorkspaceGuidelineTextDialog({
  open,
  onOpenChange,
  organizationSlug,
  projectId,
  guideline = null,
  initialLocales = [],
  initialIsGlobal = false,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  projectId?: string;
  /** Leave it out to create a guideline. */
  guideline?: Guideline | null;
  /** Where a new guideline applies. */
  initialLocales?: string[];
  initialIsGlobal?: boolean;
  /** Once the page has what was saved. */
  onSaved?: (guidelineId: string) => void;
}) {
  const queryClient = useQueryClient();
  const { client, loading } = useGoSvcClient();
  const upload = useUploadGuideline(organizationSlug, projectId);
  const contentQueryKey = [
    "guideline-document-content",
    organizationSlug,
    projectId,
    guideline?.id,
  ];
  const contentQuery = useQuery({
    queryKey: contentQueryKey,
    enabled: open && guideline != null && hasEditableText(guideline) && !loading,
    queryFn: ({ signal }) =>
      client.guidelines.getDocument(organizationSlug, guideline!.id, projectId, { signal }),
    // Do not open with a cached copy: it can be older than the saved text.
    gcTime: 0,
    // The text is empty until the worker has read the file.
    refetchInterval: (query) =>
      query.state.data?.status === "processing" ? PROCESSING_POLL_MS : false,
  });
  const saved = contentQuery.data?.status === "processing" ? null : contentQuery.data;

  const create = async ({ title, file }: GuidelineChange) => {
    if (!file) return;
    const document = await upload({
      file,
      title,
      locales: initialLocales,
      isGlobal: initialIsGlobal,
    });
    onSaved?.(document.id);
  };

  const update = async (listed: Guideline, next: GuidelineChange) => {
    const { id, title } = listed;
    if (next.file) {
      // The list can come from an earlier visit, so where it applies is what was just loaded.
      const { locales, isGlobal } = saved ?? listed;
      await client.guidelines.replaceDocument(
        organizationSlug,
        id,
        { file: next.file, filename: next.file.name, title: next.title, locales, isGlobal },
        projectId,
      );
    } else if (next.title !== title) {
      await client.guidelines.updateDocument(
        organizationSlug,
        id,
        { title: next.title },
        projectId,
      );
    }
    queryClient.removeQueries({ queryKey: contentQueryKey });
    // The dialog closes meanwhile.
    void Promise.all([
      queryClient.invalidateQueries({
        queryKey: guidelineDocumentsQueryKey(organizationSlug, projectId),
      }),
      queryClient.invalidateQueries({
        queryKey: ["guideline-document", organizationSlug, projectId, id],
      }),
    ]).then(() => onSaved?.(id));
  };

  return (
    <GuidelineTextDialog
      open={open}
      onOpenChange={onOpenChange}
      guideline={guideline}
      savedText={saved ? { guidelineId: saved.id, content: saved.content ?? "" } : null}
      savedTextFailed={contentQuery.isError}
      images={organizationImages({ organizationSlug, projectId })}
      onSave={(change) =>
        guideline ? withGuidelineFailureReason(() => update(guideline, change)) : create(change)
      }
    />
  );
}
