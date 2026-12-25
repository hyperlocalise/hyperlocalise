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
import type { SavedViewFormat } from "@/packages/workspace/saving-views/saved-view";

import type { AutomationListFilters } from "./automations-page-view-model";

const STATUSES: readonly AutomationListFilters["status"][] = ["all", "active", "paused", "draft"];
const TYPES: readonly AutomationListFilters["type"][] = ["all", "agent", "workflow"];

/** Saved in place of a project, for the automations of the whole workspace. */
const WORKSPACE = "workspace";

/**
 * Views are for the workspace's list and for every project's. A list doesn't show a view with a
 * filter that it doesn't offer, as nobody could see or clear that filter there.
 */
export function automationsViewFormat({
  offersProject,
  offersType,
}: {
  offersProject: boolean;
  offersType: boolean;
}): SavedViewFormat<AutomationListFilters> {
  return {
    write: ({ status, type, projectId, query }) => ({
      ...(query.trim() ? { query: query.trim() } : {}),
      ...(status !== "all" ? { status } : {}),
      ...(type !== "all" ? { type } : {}),
      ...(projectId !== undefined ? { projectId: projectId ?? WORKSPACE } : {}),
    }),
    read: (saved) => {
      const type = TYPES.find((value) => value === saved.type) ?? "all";
      const projectId = typeof saved.projectId === "string" ? saved.projectId : undefined;
      if ((projectId && !offersProject) || (type !== "all" && !offersType)) return null;
      return {
        query: typeof saved.query === "string" ? saved.query : "",
        status: STATUSES.find((value) => value === saved.status) ?? "all",
        type,
        projectId: projectId === WORKSPACE ? null : projectId,
      };
    },
  };
}
