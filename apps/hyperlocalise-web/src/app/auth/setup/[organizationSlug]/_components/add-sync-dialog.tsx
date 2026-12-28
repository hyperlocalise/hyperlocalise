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
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { projectContentSourcesQueryKey } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/sync/_components/use-project-content-sources";
import { useSyncConnections } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/sync/_components/content-sync-requests";
import {
  NO_CONTENT,
  useSyncContent,
} from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/sync/_components/use-sync-content";
import type { SyncDraft, SyncProvider } from "@/packages/projects/syncing-content/content-sync";
import { CreateSyncDialog } from "@/packages/projects/syncing-content/create-sync-dialog";
import { syncForm } from "@/packages/projects/syncing-content/sync-form";

import { useWorkspaceSetupController } from "../store/workspace-setup-store-context";

/** Adds a sync to the project that setup created. Stays on the step, unlike the Sync page. */
export function AddSyncDialog({
  organizationSlug,
  projectId,
  startWith,
  onClose,
}: {
  organizationSlug: string;
  projectId: string;
  startWith: readonly SyncProvider[];
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const controller = useWorkspaceSetupController();
  const [draft, setDraft] = useState<SyncDraft | null>(null);
  const connections = useSyncConnections({
    organizationSlug,
    projectId,
    syncId: null,
    gitlabConnectionId: draft?.gitlabConnectionId || null,
    contentfulConnectionId: (draft?.provider === "contentful" && draft.connectionId) || null,
    enabled: true,
  });
  const { values } = syncForm({
    saved: null,
    draft,
    connections,
    content: NO_CONTENT,
    canManage: true,
    startWith,
    onDraftChange: setDraft,
  });
  const content = useSyncContent({ organizationSlug, draft: values, enabled: true });

  return (
    <CreateSyncDialog
      connections={connections}
      content={content}
      draft={draft}
      startWith={startWith}
      renderIntegrationsLink={({ children, ...props }) => (
        // oxlint-disable-next-line hyperlocalise/own-pages-same-tab -- Setup would be gone after leaving this page.
        <a href={`/org/${organizationSlug}/integrations`} target="_blank" rel="noopener" {...props}>
          {children}
        </a>
      )}
      onDraftChange={setDraft}
      onClose={onClose}
      onCreate={async (sync) => {
        await controller.addSync(sync);
        void queryClient.invalidateQueries({
          queryKey: projectContentSourcesQueryKey(organizationSlug, projectId),
        });
        onClose();
      }}
    />
  );
}
