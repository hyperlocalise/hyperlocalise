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
import { useQuery } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { fetchProjectFileContentEditorLabels } from "@/components/content-editor/project-file/project-file-content-editor-api";
import { useContentEditorTaskScope } from "@/components/content-editor/shared/content-editor-task-scope-context";

/** The project's tags, for its filters and `tag:` search. */
export function useContentEditorProjectLabels({
  organizationSlug,
  projectId,
  enabled,
}: {
  organizationSlug?: string;
  projectId?: string;
  enabled: boolean;
}) {
  const intl = useIntl();
  // The project's tags are closed to someone here through a task.
  const { taskScoped } = useContentEditorTaskScope();
  return useQuery({
    queryKey: ["content-editor-cat-labels", organizationSlug, projectId],
    queryFn: () =>
      fetchProjectFileContentEditorLabels({
        organizationSlug: organizationSlug!,
        projectId: projectId!,
        intl,
      }),
    enabled: enabled && !taskScoped && Boolean(organizationSlug && projectId),
    staleTime: 60_000,
  });
}
