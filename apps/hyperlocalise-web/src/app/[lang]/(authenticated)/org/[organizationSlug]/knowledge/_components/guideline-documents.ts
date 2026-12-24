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
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";
import { toast } from "sonner";

import type { GuidelineDocument } from "@/lib/go-svc/go-svc-guidelines-api";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { guidelineDocumentsSectionMessages as messages } from "./guideline-documents-section.messages";

export const PROCESSING_POLL_MS = 3000;
const ENQUEUE_RECOVERY_POLL_MS = 15_000;

/** Transient SQS publish failure; go-svc sweep moves these back to processing. */
export const GUIDELINE_INGEST_ENQUEUE_FAILED = "guideline_ingest_enqueue_failed";

export function guidelineDocumentIsIndexing(document: GuidelineDocument): boolean {
  return document.status === "ready" && !document.indexed;
}

export function guidelineDocumentDisplayStatus(
  document: GuidelineDocument,
): GuidelineDocument["status"] {
  if (guidelineDocumentIsIndexing(document)) {
    return "processing";
  }
  return document.status;
}

export function guidelineDocumentsRefetchInterval(
  documents: GuidelineDocument[] | undefined,
): number | false {
  if (!documents) {
    return false;
  }
  if (
    documents.some(
      (document) => document.status === "processing" || guidelineDocumentIsIndexing(document),
    )
  ) {
    return PROCESSING_POLL_MS;
  }
  if (
    documents.some(
      (document) =>
        document.status === "failed" && document.errorCode === GUIDELINE_INGEST_ENQUEUE_FAILED,
    )
  ) {
    return ENQUEUE_RECOVERY_POLL_MS;
  }
  return false;
}

export function guidelineDocumentsQueryKey(organizationSlug: string, projectId?: string) {
  return ["guideline-documents", organizationSlug, projectId ?? null] as const;
}

/** Uploads one file and refreshes the matching document list. The caller shows a failure. */
export function useGuidelineDocumentUpload(
  organizationSlug: string,
  {
    projectId,
    onStart,
    onError,
  }: {
    projectId?: string;
    onStart: () => void;
    onError: (error: Error, file: File) => void;
  },
) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client } = useGoSvcClient();

  return useMutation({
    onMutate: onStart,
    mutationFn: (
      input: File | { file: File; title?: string; locales?: string[]; isGlobal?: boolean },
    ) => {
      const file = input instanceof File ? input : input.file;
      const title = input instanceof File ? undefined : input.title;
      const locales = input instanceof File ? undefined : input.locales;
      const isGlobal = input instanceof File ? undefined : input.isGlobal;
      return client.guidelines.uploadDocument(
        organizationSlug,
        {
          file,
          filename: file.name,
          ...(title === undefined ? {} : { title }),
          ...(locales === undefined ? {} : { locales }),
          ...(isGlobal === undefined ? {} : { isGlobal }),
        },
        // projectId is deprecated; project targeting uses assignments.
        undefined,
      );
    },
    onSuccess: (_document, input) => {
      const file = input instanceof File ? input : input.file;
      toast.success(intl.formatMessage(messages.uploadStarted, { filename: file.name }));
    },
    onError: (error, input) => onError(error, input instanceof File ? input : input.file),
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: guidelineDocumentsQueryKey(organizationSlug, projectId),
      }),
  });
}
