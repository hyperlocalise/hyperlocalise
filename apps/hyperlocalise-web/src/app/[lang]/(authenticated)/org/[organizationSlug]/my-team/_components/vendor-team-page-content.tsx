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
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { goSvcErrorMessage, withGoSvcErrorReason } from "@/lib/go-svc/go-svc-error";
import type { VendorTeamMembersResponse } from "@/lib/go-svc/go-svc-member-api";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { MyTeam } from "@/packages/workspace/managing-team/my-team";
import type { Team } from "@/packages/workspace/managing-team/team-member";

function toTeam({ team, members }: VendorTeamMembersResponse): Team {
  return {
    name: team.name,
    members: members.map((member) => ({
      id: member.workosUserId,
      name: member.displayName,
      email: member.email,
      role: member.role,
      isManager: member.teamRole === "manager",
      isInvited: member.status === "invited",
      isCurrentUser: member.isCurrentUser,
      canRemove: member.canRemove,
      availability: member.availability,
    })),
  };
}

export function VendorTeamPageContent({ organizationSlug }: { organizationSlug: string }) {
  const queryClient = useQueryClient();
  const { client, loading } = useGoSvcClient();
  const queryKey = ["vendor-team-members", organizationSlug];
  const teamQuery = useQuery({
    queryKey,
    enabled: !loading,
    queryFn: () => client.member.listVendorTeam(organizationSlug),
    select: toTeam,
  });

  return (
    <MyTeam
      team={teamQuery.data}
      loadError={teamQuery.isError ? goSvcErrorMessage(teamQuery.error, "") : undefined}
      onInvite={async (input) => {
        const { member } = await withGoSvcErrorReason(
          client.member.inviteToVendorTeam(organizationSlug, input),
        );
        return member.workosUserId;
      }}
      onRemove={(member) =>
        withGoSvcErrorReason(client.member.removeFromVendorTeam(organizationSlug, member.id))
      }
      onReload={() => queryClient.invalidateQueries({ queryKey })}
    />
  );
}
