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
import { useParams } from "next/navigation";
import type { ComponentProps } from "react";

import { TestDataPanel } from "@/packages/workflows/testing-steps/test-data-panel";

import { WorkspacePastSyncPicker } from "./workspace-past-sync-picker";

/** A step's Test tab, with the workspace's past syncs to try a Source upload trigger with. */
export function WorkspaceTestDataPanel({
  organizationSlug,
  visualWorkflowId,
  ...panel
}: Omit<ComponentProps<typeof TestDataPanel>, "pastSyncPicker"> & {
  /** The workspace and the saved workflow; read from the page's address when not given. */
  organizationSlug?: string;
  visualWorkflowId?: string;
}) {
  const params = useParams<{ organizationSlug?: string; visualWorkflowId?: string }>();
  const workspaceSlug = organizationSlug ?? params?.organizationSlug;
  const workflowId = visualWorkflowId ?? params?.visualWorkflowId;
  return (
    <TestDataPanel
      {...panel}
      pastSyncPicker={
        workspaceSlug
          ? (picker) => (
              <WorkspacePastSyncPicker
                organizationSlug={workspaceSlug}
                visualWorkflowId={workflowId}
                {...picker}
              />
            )
          : undefined
      }
    />
  );
}
