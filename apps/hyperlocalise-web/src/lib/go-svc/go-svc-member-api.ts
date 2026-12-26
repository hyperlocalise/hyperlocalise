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

import type { AccountAvailabilityPeriod } from "./go-svc-account-api";
import type {
  GoSvcRequestOptions,
  LeaveWorkspacePreview,
  MemberRecord,
  MembersResponse,
} from "./go-svc-client.types";
import type { ProjectAccessPath } from "./go-svc-project-grant-api";
import { orgPath, type GoSvcRequest } from "./go-svc-request";

export type InviteMemberBody = {
  email: string;
  role?: OrganizationMembershipRole;
  teamId?: string;
};

export type UpdateMemberBody = {
  role: OrganizationMembershipRole;
};

export type VendorTeamRole = "translator" | "reviewer";

export type VendorTeamMember = {
  workosUserId: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  displayName: string;
  role: OrganizationMembershipRole;
  teamRole: "manager" | "member";
  status: "active" | "invited";
  isCurrentUser: boolean;
  canRemove: boolean;
  createdAt: string;
  /** When they are away or have time, now or within two weeks. */
  availability: AccountAvailabilityPeriod[];
};

export type VendorTeamMembersResponse = {
  team: { id: string; name: string };
  members: VendorTeamMember[];
  roles: VendorTeamRole[];
};

export type MemberProjectAccessSummary = { allProjects: boolean; projectCount: number };

export type MemberProjectAccess = {
  allProjects: boolean;
  totalProjects: number;
  projects: { projectId: string; projectName: string; access: ProjectAccessPath[] }[];
};

export class GoSvcMemberApi {
  constructor(private readonly request: GoSvcRequest) {}

  /**
   * Each member's latest activity in the last 180 days, keyed by WorkOS user id. Members missing
   * from the map have none. Read on demand by people who manage members.
   */
  lastActive(organizationSlug: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ lastActive: Record<string, string> }>(
      orgPath(organizationSlug, "members", "last-active"),
      options,
    );
  }

  /** How many projects each member reaches, keyed by WorkOS user id. Read on demand. */
  projectAccess(organizationSlug: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{
      projectAccess: Record<string, MemberProjectAccessSummary>;
      totalProjects: number;
    }>(orgPath(organizationSlug, "members", "project-access"), options);
  }

  /** The projects one member reaches and how. */
  memberProjectAccess(
    organizationSlug: string,
    workosUserId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<MemberProjectAccess>(
      orgPath(organizationSlug, "members", workosUserId, "project-access"),
      options,
    );
  }

  /** A vendor team's manager: the people in their team. */
  listVendorTeam(organizationSlug: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<VendorTeamMembersResponse>(
      orgPath(organizationSlug, "vendor-team", "members"),
      options,
    );
  }

  inviteToVendorTeam(
    organizationSlug: string,
    body: { email: string; role: VendorTeamRole },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ member: MemberRecord }>(
      orgPath(organizationSlug, "vendor-team", "members"),
      { method: "POST", body, ...options },
    );
  }

  removeFromVendorTeam(
    organizationSlug: string,
    workosUserId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.empty(orgPath(organizationSlug, "vendor-team", "members", workosUserId), {
      method: "DELETE",
      ...options,
    });
  }

  list(organizationSlug: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<MembersResponse>(orgPath(organizationSlug, "members"), options);
  }

  invite(organizationSlug: string, body: InviteMemberBody, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ member: MemberRecord }>(orgPath(organizationSlug, "members"), {
      method: "POST",
      body,
      ...options,
    });
  }

  update(
    organizationSlug: string,
    workosUserId: string,
    body: UpdateMemberBody,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ member: MemberRecord }>(
      orgPath(organizationSlug, "members", workosUserId),
      { method: "PATCH", body, ...options },
    );
  }

  remove(organizationSlug: string, workosUserId: string, options: GoSvcRequestOptions = {}) {
    return this.request.empty(orgPath(organizationSlug, "members", workosUserId), {
      method: "DELETE",
      ...options,
    });
  }

  leavePreview(organizationSlug: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<LeaveWorkspacePreview>(
      orgPath(organizationSlug, "members", "leave"),
      options,
    );
  }

  leave(organizationSlug: string, options: GoSvcRequestOptions = {}) {
    return this.request.empty(orgPath(organizationSlug, "members", "leave"), {
      method: "POST",
      ...options,
    });
  }
}
