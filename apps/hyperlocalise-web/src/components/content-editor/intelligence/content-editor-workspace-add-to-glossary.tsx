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
import { withGoSvcErrorReason } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  ContentEditorAddToGlossary,
  type ContentEditorAddToGlossaryProps,
  type ContentEditorAddToGlossaryRequests,
} from "@/packages/content-editor/using-glossaries/add-to-glossary";

/** The form that adds a concept to a team's glossary, saved through go-svc. */
export function ContentEditorWorkspaceAddToGlossary({
  organizationSlug,
  projectId,
  ...props
}: ContentEditorAddToGlossaryProps & { organizationSlug?: string; projectId?: string }) {
  const { client } = useGoSvcClient();
  const workspace = useOptionalCatWorkspace();
  const requests = useMemo<ContentEditorAddToGlossaryRequests | undefined>(() => {
    if (!organizationSlug || !projectId) return undefined;
    return {
      createGlossary: async ({ name, sourceLocale, teamId }) => {
        const { glossary } = await withGoSvcErrorReason(
          client.glossary.create(organizationSlug, {
            name,
            sourceLocale,
            controlLevel: "team",
            teamId,
            projectIds: [projectId],
          }),
        );
        return glossary;
      },
      createConcept: (glossaryId, concept) =>
        withGoSvcErrorReason(
          client.glossary.concepts.create(organizationSlug, glossaryId, {
            ...concept,
            proposalSource: "content_editor",
          }),
        ),
    };
  }, [client, organizationSlug, projectId]);

  return (
    <ContentEditorAddToGlossary
      {...props}
      requests={requests}
      store={workspace?.intelligenceState.addToGlossary}
    />
  );
}
