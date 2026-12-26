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
import type { ProjectIcon } from "@/packages/projects/choosing-project-icons/project-icon";

import type { GoSvcRequestOptions } from "./go-svc-client.types";
import { orgPath, type GoSvcRequest } from "./go-svc-request";

/** A view of a list that the signed-in person saved. Its list reads and writes `state`. */
export type SavedViewRecord = {
  id: string;
  list: string;
  projectId: string | null;
  name: string;
  description: string;
  icon: ProjectIcon | null;
  state: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
};

export type SavedViewCreateBody = {
  list: string;
  projectId?: string;
  name: string;
  description?: string;
  /** Null takes the icon off. */
  icon?: ProjectIcon | null;
  state: Readonly<Record<string, unknown>>;
};

/** What is left out stays as it is. */
export type SavedViewUpdateBody = Partial<Omit<SavedViewCreateBody, "list" | "projectId">>;

/** Saved views on go-svc's `/v1/orgs/{slug}/saved-views`. People only see their own. */
export class GoSvcSavedViewApi {
  constructor(private readonly request: GoSvcRequest) {}

  async list(
    organizationSlug: string,
    { list, projectId }: { list: string; projectId?: string },
    options: GoSvcRequestOptions = {},
  ) {
    const { savedViews } = await this.request.json<{ savedViews: SavedViewRecord[] }>(
      orgPath(organizationSlug, "saved-views"),
      { ...options, query: { list, ...(projectId ? { projectId } : {}) } },
    );
    return savedViews;
  }

  async create(
    organizationSlug: string,
    body: SavedViewCreateBody,
    options: GoSvcRequestOptions = {},
  ) {
    const { savedView } = await this.request.json<{ savedView: SavedViewRecord }>(
      orgPath(organizationSlug, "saved-views"),
      { method: "POST", body, ...options },
    );
    return savedView;
  }

  async update(
    organizationSlug: string,
    viewId: string,
    body: SavedViewUpdateBody,
    options: GoSvcRequestOptions = {},
  ) {
    const { savedView } = await this.request.json<{ savedView: SavedViewRecord }>(
      orgPath(organizationSlug, "saved-views", viewId),
      { method: "PATCH", body, ...options },
    );
    return savedView;
  }

  delete(organizationSlug: string, viewId: string, options: GoSvcRequestOptions = {}) {
    return this.request.empty(orgPath(organizationSlug, "saved-views", viewId), {
      method: "DELETE",
      ...options,
    });
  }
}
