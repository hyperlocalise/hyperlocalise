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
import type { AvailabilityPeriod } from "@/packages/workspace/sharing-availability/availability";

import { myTeamMessages as messages } from "./my-team.messages";

/** The roles a team's manager can give someone. */
export const TEAM_ROLES = ["translator", "reviewer"] as const;
export type TeamRole = (typeof TEAM_ROLES)[number];

export type TeamMember = {
  id: string;
  name: string;
  email: string;
  /** The role in the workspace. One a manager can't give is shown as another role. */
  role: string;
  isManager: boolean;
  /** Invited, and has not joined yet. */
  isInvited: boolean;
  isCurrentUser: boolean;
  canRemove: boolean;
  /** When they are away or have time, now or soon. */
  availability?: readonly AvailabilityPeriod[];
};

export type Team = { name: string; members: readonly TeamMember[] };

export const TEAM_ROLE_LABELS = {
  translator: messages.roleTranslator,
  reviewer: messages.roleReviewer,
} as const satisfies Record<TeamRole, typeof messages.roleTranslator>;

export function teamRoleLabel(role: string) {
  return role === "translator" || role === "reviewer" ? TEAM_ROLE_LABELS[role] : messages.roleOther;
}
