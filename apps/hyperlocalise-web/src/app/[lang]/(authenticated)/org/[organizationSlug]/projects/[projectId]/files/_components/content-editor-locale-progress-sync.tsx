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
import { useEffect } from "react";
import { observer } from "mobx-react-lite";

import { useContentEditorWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-context";
import { useProjectLocaleProgressQuery } from "@/lib/projects/use-project-locale-progress";

/** Loads how much of the project is done in each language, for the header's language list. */
export const ContentEditorLocaleProgressSync = observer(function ContentEditorLocaleProgressSync({
  organizationSlug,
  projectId,
  branch = null,
}: {
  organizationSlug: string;
  projectId: string;
  /** Branch whose strings count; the default branch when null. */
  branch?: string | null;
}) {
  const page = useContentEditorWorkspace().page;
  const enabled = page.targetLocales.length > 1;
  const progressQuery = useProjectLocaleProgressQuery(organizationSlug, projectId, {
    enabled,
    branch,
  });
  const rows = enabled ? progressQuery.data : undefined;

  useEffect(() => {
    page.setLocaleProgress(
      rows
        ? new Map(
            rows.map((row) => [
              row.locale,
              { translated: row.translationProgress, approved: row.approvalProgress },
            ]),
          )
        : undefined,
    );
  }, [page, rows]);

  return null;
});
