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
import Link from "next/link";

import { RolePermissionsPageView } from "@/packages/workspace/managing-members/role-permissions-page-view";

import { WorkspacePeopleNav } from "../../_components/workspace-people-nav";

/** What each role can do, with this workspace's links. */
export function WorkspaceRolePermissions({ organizationSlug }: { organizationSlug: string }) {
  return (
    <RolePermissionsPageView
      navigation={<WorkspacePeopleNav organizationSlug={organizationSlug} />}
      membersLink={<Link href={`/org/${organizationSlug}/settings/members`} />}
    />
  );
}
