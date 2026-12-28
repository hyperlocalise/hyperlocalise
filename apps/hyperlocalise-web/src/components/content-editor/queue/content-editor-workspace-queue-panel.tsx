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
import type { ComponentProps } from "react";

import { ContentEditorSectionErrorBoundary } from "@/components/content-editor/workspace/content-editor-section-error-boundary";
import { ContentEditorQueuePanel } from "@/packages/content-editor/browsing-strings/string-list-panel";

import { ContentEditorWorkspaceNewStringsNotice } from "./content-editor-new-strings-notice";
import { useRenderTranslatedByOptions } from "./content-editor-workspace-queue-filters";

/** The list of strings, with the new strings of the open file and the names behind its filters. */
export function ContentEditorWorkspaceQueuePanel({
  organizationSlug,
  projectId,
  ...props
}: Omit<
  ComponentProps<typeof ContentEditorQueuePanel>,
  "renderTranslatedByOptions" | "newStringsNotice" | "RowBoundary"
> & {
  organizationSlug?: string;
  projectId?: string;
}) {
  return (
    <ContentEditorQueuePanel
      {...props}
      renderTranslatedByOptions={useRenderTranslatedByOptions({ organizationSlug, projectId })}
      newStringsNotice={<ContentEditorWorkspaceNewStringsNotice />}
      RowBoundary={ContentEditorSectionErrorBoundary}
    />
  );
}
