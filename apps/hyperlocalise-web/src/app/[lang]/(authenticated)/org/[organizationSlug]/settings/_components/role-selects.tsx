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
import {
  BriefcaseIcon,
  CodeIcon,
  ShieldStarIcon,
  TranslateIcon,
  UserCheckIcon,
  UserGearIcon,
  UserIcon,
  type Icon,
} from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { OptionSelect } from "@/components/ui/option-row";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import type { TeamRole } from "@/lib/teams/team.schema";

import {
  getTeamRoleDescription,
  getTeamRoleLabel,
} from "../teams/_components/teams-settings-view-model";

import { getRoleDescription, getRoleLabel } from "./members-settings-view-model";

const ROLE_ICONS = {
  admin: ShieldStarIcon,
  localization_manager: BriefcaseIcon,
  developer: CodeIcon,
  reviewer: UserCheckIcon,
  translator: TranslateIcon,
  member: UserIcon,
} satisfies Record<OrganizationMembershipRole, Icon>;

const TEAM_ROLE_ICONS = {
  manager: UserGearIcon,
  member: UserIcon,
} satisfies Record<TeamRole, Icon>;

const TEAM_ROLES = ["member", "manager"] as const satisfies readonly TeamRole[];

/** A role in the workspace, in an `OptionRow`. The list says what each one can do. */
export function WorkspaceRoleSelect({
  roles,
  ...props
}: {
  label: string;
  value: OrganizationMembershipRole;
  /** The roles that the person may give. */
  roles: readonly OrganizationMembershipRole[];
  disabled?: boolean;
  onValueChange: (role: OrganizationMembershipRole) => void;
}) {
  const intl = useIntl();
  // The role someone has now may be one that this person can't give.
  const listed = roles.includes(props.value) ? roles : [props.value, ...roles];
  return (
    <OptionSelect
      {...props}
      options={listed.map((role) => {
        const RoleIcon = ROLE_ICONS[role];
        return {
          value: role,
          label: getRoleLabel(role, intl),
          description: getRoleDescription(role, intl),
          icon: <RoleIcon aria-hidden className="size-4" />,
        };
      })}
    />
  );
}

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
