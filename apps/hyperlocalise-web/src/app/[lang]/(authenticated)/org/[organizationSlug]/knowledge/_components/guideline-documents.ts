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
import { useQueryClient, type QueryClient } from "@tanstack/react-query";

import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import {
  guidelineDocumentLocales,
  type GuidelineDocument,
} from "@/lib/go-svc/go-svc-guidelines-api";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type { Guideline } from "@/packages/guidelines/editing-guidelines/guideline";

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

/** The guideline as the packages show it. */
export function toGuideline(document: GuidelineDocument): Guideline {
  return {
    ...document,
    locales: guidelineDocumentLocales(document),
    status: guidelineDocumentDisplayStatus(document),
  };
}

/** Rejects with the reason only, which the packages show under a title that says what failed. */
export async function withGuidelineFailureReason<Result>(
  run: () => Promise<Result>,
): Promise<Result> {
  try {
    return await run();
  } catch (error) {
    throw new Error(goSvcErrorMessage(error, ""), { cause: error });
  }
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

export function guidelineAssignmentsQueryKey(organizationSlug: string) {
  return ["guideline-document-assignments", organizationSlug] as const;
}

export function guidelineAssignmentProjectsQueryKey(organizationSlug: string) {
  return ["guideline-assignment-projects", organizationSlug] as const;
}

function addedGuidelinesKey(organizationSlug: string) {
  return ["guidelines-just-added", organizationSlug] as const;
}

/** Keeps which guidelines were just added, for the list that opens next to say so. */
export function rememberAddedGuidelines(
  queryClient: QueryClient,
  organizationSlug: string,
  documentIds: string[],
) {
  queryClient.setQueryData(addedGuidelinesKey(organizationSlug), documentIds);
}

/** The guidelines that were just added, once: the next call finds none. */
export function takeAddedGuidelines(queryClient: QueryClient, organizationSlug: string): string[] {
  const queryKey = addedGuidelinesKey(organizationSlug);
  const documentIds = queryClient.getQueryData<string[]>(queryKey) ?? [];
  queryClient.removeQueries({ queryKey });
  return documentIds;
}

export type NewGuideline = { file: File; title: string; locales: string[]; isGlobal: boolean };

/** Uploads a guideline and refreshes the matching list. */
export function useUploadGuideline(organizationSlug: string, projectId?: string) {
  const queryClient = useQueryClient();
  const { client } = useGoSvcClient();

  return ({ file, ...metadata }: NewGuideline): Promise<GuidelineDocument> =>
    withGuidelineFailureReason(() =>
      client.guidelines.uploadDocument(
        organizationSlug,
        { file, filename: file.name, ...metadata },
        // projectId is deprecated; project targeting uses assignments.
        undefined,
      ),
    ).finally(
      () =>
        void queryClient.invalidateQueries({
          queryKey: guidelineDocumentsQueryKey(organizationSlug, projectId),
        }),
    );
}
