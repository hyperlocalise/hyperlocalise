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

import { withGoSvcErrorReason } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  ContentEditorEditGlossaryTermDialog,
  type ContentEditorEditGlossaryTermDialogProps,
  type ContentEditorGlossaryTermRequests,
} from "@/packages/content-editor/using-glossaries/edit-glossary-term";

/** The dialog that changes or deletes one glossary term, saved through go-svc. */
export function ContentEditorWorkspaceEditGlossaryTerm({
  organizationSlug,
  ...props
}: ContentEditorEditGlossaryTermDialogProps & { organizationSlug: string }) {
  const { client } = useGoSvcClient();
  const requests = useMemo<ContentEditorGlossaryTermRequests>(() => {
    const { concepts } = client.glossary;
    return {
      load: async (glossaryId, conceptId) =>
        (await withGoSvcErrorReason(concepts.get(organizationSlug, glossaryId, conceptId))).concept,
      save: (glossaryId, conceptId, patch) =>
        withGoSvcErrorReason(concepts.update(organizationSlug, glossaryId, conceptId, patch)),
      deleteConcept: (glossaryId, conceptId) =>
        withGoSvcErrorReason(concepts.delete(organizationSlug, glossaryId, conceptId)),
    };
  }, [client, organizationSlug]);

  return <ContentEditorEditGlossaryTermDialog {...props} requests={requests} />;
}
