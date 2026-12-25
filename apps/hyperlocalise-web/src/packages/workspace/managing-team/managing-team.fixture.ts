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
import type { Team, TeamMember } from "./team-member";

export function storyTeamMember(
  id: string,
  name: string,
  values: Partial<TeamMember> = {},
): TeamMember {
  return {
    id,
    name,
    email: `${name.toLowerCase().replace(" ", ".")}@example.com`,
    role: "translator",
    isManager: false,
    isInvited: false,
    isCurrentUser: false,
    canRemove: true,
    ...values,
  };
}

export const storyTeam: Team = {
  name: "Lingua Partners",
  members: [
    storyTeamMember("user_1", "Ana Souza", {
      isManager: true,
      isCurrentUser: true,
      canRemove: false,
    }),
    storyTeamMember("user_2", "Lena Vogel", { role: "reviewer" }),
    storyTeamMember("user_3", "Marc Petit", { isInvited: true }),
  ],
};
