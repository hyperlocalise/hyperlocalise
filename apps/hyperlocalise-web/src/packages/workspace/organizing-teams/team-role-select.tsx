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
import { UserGearIcon, UserIcon, type Icon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { OptionSelect } from "@/components/ui/option-row";

import { getTeamRoleDescription, getTeamRoleLabel, type TeamRole } from "./teams";

const TEAM_ROLE_ICONS = {
  manager: UserGearIcon,
  member: UserIcon,
} satisfies Record<TeamRole, Icon>;

const TEAM_ROLES = ["member", "manager"] as const satisfies readonly TeamRole[];

/** A role in one team, in an `OptionRow`. */
export function TeamRoleSelect({
  isVendorTeam,
  ...props
}: {
  label: string;
  value: TeamRole;
  isVendorTeam: boolean;
  disabled?: boolean;
  onValueChange: (role: TeamRole) => void;
}) {
  const intl = useIntl();
  return (
    <OptionSelect
      {...props}
      options={TEAM_ROLES.map((role) => {
        const RoleIcon = TEAM_ROLE_ICONS[role];
        return {
          value: role,
          label: getTeamRoleLabel(role, intl),
          description: getTeamRoleDescription(role, intl, isVendorTeam),
          icon: <RoleIcon aria-hidden className="size-4" />,
        };
      })}
    />
  );
}
