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
import type { OrganizationMembershipRole } from "@/lib/database/types";

import type { GoSvcRequestOptions } from "./go-svc-client.types";
import { orgPath, type GoSvcRequest } from "./go-svc-request";

/** Keep in step with `grantRoleActions` in apps/go-svc/project-access.go. */
export type ProjectGrantRole = "viewer" | "translator" | "reviewer" | "manager";

export type ProjectGrantPrincipal =
  | { kind: "team"; teamId: string; teamName: string }
  | {
      kind: "user";
      workosUserId: string;
      email: string;
      firstName?: string | null;
      lastName?: string | null;
    };

export type ProjectGrant = {
  id: string;
  principal: ProjectGrantPrincipal;
  role: ProjectGrantRole;
  /** Empty means every language of the project. */
  locales: string[];
  createdAt: string;
  updatedAt: string;
};

export type ProjectGrantList = {
  grants: ProjectGrant[];
  owningTeam: { id: string; name: string; slug: string } | null;
  /** Languages the owning team works on. Empty means every language. */
  owningTeamLocales: string[];
  targetLocales: string[];
};

/** One way someone reaches a project. Keep in step with apps/go-svc/project-access-members.go. */
export type ProjectAccessPath = {
  kind: "workspace_role" | "owning_team" | "direct_grant" | "team_grant";
  teamId?: string;
  teamName?: string;
  /** The grant role, for grants only. */
  role?: ProjectGrantRole;
  /** Empty means every language. */
  locales: string[];
};

export type ProjectAccessPerson = {
  workosUserId: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  avatarUrl: string | null;
  workspaceRole: OrganizationMembershipRole;
  access: ProjectAccessPath[];
};

export type TeamProjectGrant = {
  grantId: string;
  projectId: string;
  projectName: string;
  role: ProjectGrantRole;
  locales: string[];
};

export type CreateProjectGrantBody = (
  | { teamId: string; workosUserId?: never }
  | { workosUserId: string; teamId?: never }
) & { role: ProjectGrantRole; locales: string[] };

export class GoSvcProjectGrantApi {
  constructor(private readonly request: GoSvcRequest) {}

  list(organizationSlug: string, projectId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<ProjectGrantList>(
      orgPath(organizationSlug, "projects", projectId, "access-grants"),
      options,
    );
  }

  create(
    organizationSlug: string,
    projectId: string,
    body: CreateProjectGrantBody,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ grant: ProjectGrant }>(
      orgPath(organizationSlug, "projects", projectId, "access-grants"),
      { method: "POST", body, ...options },
    );
  }

  update(
    organizationSlug: string,
    projectId: string,
    grantId: string,
    body: { role?: ProjectGrantRole; locales?: string[] },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ grant: ProjectGrant }>(
      orgPath(organizationSlug, "projects", projectId, "access-grants", grantId),
      { method: "PATCH", body, ...options },
    );
  }

  delete(
    organizationSlug: string,
    projectId: string,
    grantId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.empty(
      orgPath(organizationSlug, "projects", projectId, "access-grants", grantId),
      { method: "DELETE", ...options },
    );
  }

  /** Everyone who can see the project and how, for those who may share it. */
  accessPeople(organizationSlug: string, projectId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ people: ProjectAccessPerson[] }>(
      orgPath(organizationSlug, "projects", projectId, "access-people"),
      options,
    );
  }

  /** Limits the owning team to some languages. An empty list means every language. */
  updateOwningTeamLocales(
    organizationSlug: string,
    projectId: string,
    locales: string[],
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ owningTeamLocales: string[] }>(
      orgPath(organizationSlug, "projects", projectId, "owning-team-locales"),
      { method: "PUT", body: { locales }, ...options },
    );
  }

  listForTeam(organizationSlug: string, teamId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ projects: TeamProjectGrant[] }>(
      orgPath(organizationSlug, "teams", teamId, "project-grants"),
      options,
    );
  }
}
