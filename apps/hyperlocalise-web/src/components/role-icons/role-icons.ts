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
  UserIcon,
  type Icon,
} from "@phosphor-icons/react";

import type { OrganizationMembershipRole } from "@/lib/database/types";

/** One icon for each role in a workspace, the same wherever a role is shown or chosen. */
export const WORKSPACE_ROLE_ICONS = {
  admin: ShieldStarIcon,
  localization_manager: BriefcaseIcon,
  developer: CodeIcon,
  reviewer: UserCheckIcon,
  translator: TranslateIcon,
  member: UserIcon,
} satisfies Record<OrganizationMembershipRole, Icon>;
