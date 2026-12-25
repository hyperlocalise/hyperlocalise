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
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useIntl } from "react-intl";

import { useUnsavedChangesLeaveGuard } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/unsaved-changes-leave-guard";
import { buildProjectPath } from "@/components/app-shell/navigation-config";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import type { SyncDraft } from "@/packages/projects/syncing-content/content-sync";
import { projectContentSyncPanelMessages as messages } from "@/packages/projects/syncing-content/content-sync-panel.messages";
import { CreateSyncDialog } from "@/packages/projects/syncing-content/create-sync-dialog";
import { syncForm } from "@/packages/projects/syncing-content/sync-form";

import {
  contentSyncBody,
  contentSyncRoute,
  readContentSyncError,
  useSyncConnections,
} from "./content-sync-requests";
import { NO_CONTENT, useSyncContent } from "./use-sync-content";

/** Sets up a new sync of a project, then opens its page. */
export function ProjectCreateSyncDialog({
  organizationSlug,
  projectId,
  onClose,
}: {
  organizationSlug: string;
  projectId: string;
  onClose: () => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<SyncDraft | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const { leaveGuardDialog, leaveTo } = useUnsavedChangesLeaveGuard(isDirty);
  const connections = useSyncConnections({
    organizationSlug,
    projectId,
    syncId: null,
    gitlabConnectionId: draft?.gitlabConnectionId || null,
    contentfulConnectionId: (draft?.provider === "contentful" && draft.connectionId) || null,
    enabled: true,
  });
  // A new sync starts with the first service that is set up, which the form decides.
  const { values } = syncForm({
    saved: null,
    draft,
    connections,
    content: NO_CONTENT,
    canManage: true,
    onDraftChange: setDraft,
  });
  const content = useSyncContent({ organizationSlug, draft: values, enabled: true });

  return (
    <>
      <CreateSyncDialog
        connections={connections}
        content={content}
        draft={draft}
        renderIntegrationsLink={(props) => (
          <OrgNavLink href={`/org/${organizationSlug}/integrations`} {...props} />
        )}
        onDraftChange={setDraft}
        onDirtyChange={setIsDirty}
        onClose={onClose}
        onCreate={async (sync) => {
          const response = await contentSyncRoute().$post({
            param: { organizationSlug, projectId },
            json: contentSyncBody(sync),
          });
          if (!response.ok) {
            throw new Error(
              await readContentSyncError(response, intl.formatMessage(messages.addError), intl),
            );
          }
          const { sync: created } = await response.json();
          void queryClient.invalidateQueries({
            queryKey: ["project-content-sources", organizationSlug, projectId],
          });
          leaveTo(`${buildProjectPath(organizationSlug, projectId, "sync")}/${created.id}`);
        }}
      />
      {leaveGuardDialog}
    </>
  );
}
