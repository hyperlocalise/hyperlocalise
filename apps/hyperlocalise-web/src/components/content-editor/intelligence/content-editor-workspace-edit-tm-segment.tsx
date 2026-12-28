"use client";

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
import { useMemo } from "react";

import { useOptionalCatWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-context";
import { apiClient } from "@/lib/api-client-instance";
import { readApiError } from "@/lib/api-error";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  ContentEditorEditTmSegmentDialog,
  type ContentEditorEditTmSegmentDialogProps,
} from "@/packages/content-editor/reusing-translations/edit-tm-segment";
import type { ContentEditorTmSegmentRequests } from "@/packages/content-editor/reusing-translations/tm-segment";
import type { ContentEditorTmSegmentRef } from "@/packages/strings/describing-strings/string-types";

type ExternalRef = Extract<ContentEditorTmSegmentRef, { kind: "external" }>;

function externalResource(ref: ExternalRef, sourceLocale: string) {
  return {
    kind: "external" as const,
    providerKind: "crowdin" as const,
    resourceId: ref.resourceId,
    externalResourceId: ref.externalResourceId,
    externalSegmentId: ref.externalSegmentId,
    sourceLocale,
  };
}

/** Rejects with the reason the server gave, when there is one. */
async function withServerReason<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    throw new Error(goSvcErrorMessage(error, error instanceof Error ? error.message : ""), {
      cause: error,
    });
  }
}

/** Reads and changes memory entries, in our own memories or in Crowdin's. */
function useTmSegmentRequests({
  organizationSlug,
  projectId,
  sourceLocale,
}: {
  organizationSlug: string;
  projectId: string;
  sourceLocale: string;
}): ContentEditorTmSegmentRequests {
  const { client } = useGoSvcClient();
  const workspace = useOptionalCatWorkspace();

  return useMemo(() => {
    const tmSegments =
      apiClient.api.orgs[":organizationSlug"].projects[":projectId"].files.detail.cat[
        "tm-segments"
      ];
    return {
      targetLocale: () =>
        workspace?.selectedSegmentView?.targetLocale || workspace?.fileContext.targetLocale,
      async load(ref) {
        if (ref.kind === "native") {
          return (await client.cat.tmSegment(organizationSlug, projectId, ref.entryId)).tmSegment;
        }
        const response = await tmSegments.$get({
          param: { organizationSlug, projectId },
          query: externalResource(ref, sourceLocale),
        });
        if (!response.ok) {
          throw new Error(await readApiError(response, "Couldn't load the TM segment"));
        }
        const body = await response.json();
        if (!("tmSegment" in body)) {
          throw new Error("Couldn't load the TM segment");
        }
        return body.tmSegment;
      },
      async save(ref, { sourceText, records }) {
        if (ref.kind === "native") {
          await withServerReason(
            client.cat.updateTmSegment(organizationSlug, projectId, ref.entryId, {
              sourceText,
              records,
            }),
          );
          return;
        }
        const response = await tmSegments.$patch({
          param: { organizationSlug, projectId },
          json: {
            ...externalResource(ref, sourceLocale),
            sourceText,
            records: records.map(({ id, text }) => ({ id, text })),
          },
        });
        if (!response.ok) {
          throw new Error(await readApiError(response, "Couldn't save the TM segment"));
        }
      },
      async removeRecord(ref, recordId) {
        if (ref.kind === "native") {
          await withServerReason(
            client.cat.deleteTmSegmentRecord(organizationSlug, projectId, ref.entryId, recordId),
          );
          return;
        }
        const response = await tmSegments.records[":recordId"].$delete({
          param: { organizationSlug, projectId, recordId },
          query: externalResource(ref, sourceLocale),
        });
        if (!response.ok) {
          throw new Error(await readApiError(response, "Couldn't delete this locale from the TM"));
        }
      },
    };
  }, [client, organizationSlug, projectId, sourceLocale, workspace]);
}

/** The dialog that changes a memory entry, in our own memories or in Crowdin's. */
export function ContentEditorWorkspaceEditTmSegment({
  organizationSlug,
  projectId,
  sourceLocale,
  ...props
}: ContentEditorEditTmSegmentDialogProps & {
  organizationSlug: string;
  projectId: string;
  sourceLocale: string;
}) {
  const requests = useTmSegmentRequests({ organizationSlug, projectId, sourceLocale });
  return <ContentEditorEditTmSegmentDialog {...props} requests={requests} />;
}
