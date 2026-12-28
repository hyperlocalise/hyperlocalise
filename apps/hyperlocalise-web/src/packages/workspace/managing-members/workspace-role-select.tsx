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
import { useIntl } from "react-intl";

import { WORKSPACE_ROLE_ICONS } from "@/components/role-icons/role-icons";
import { OptionSelect } from "@/components/ui/option-row";

import { getRoleDescription, getRoleLabel, type WorkspaceRole } from "./members";

/** A role in the workspace, in an `OptionRow`. The list says what each one can do. */
export function WorkspaceRoleSelect({
  roles,
  ...props
}: {
  label: string;
  value: WorkspaceRole;
  /** The roles that the person may give. */
  roles: readonly WorkspaceRole[];
  disabled?: boolean;
  onValueChange: (role: WorkspaceRole) => void;
}) {
  const intl = useIntl();
  // The role someone has now may be one that this person can't give.
  const listed = roles.includes(props.value) ? roles : [props.value, ...roles];
  return (
    <OptionSelect
      {...props}
      options={listed.map((role) => {
        const RoleIcon = WORKSPACE_ROLE_ICONS[role];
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
