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
import { UserCircleDashedIcon } from "@phosphor-icons/react";
import type { IntlShape } from "react-intl";

import { PersonAvatar } from "@/components/ui/person-avatar";
import type { PropertyMenuGroup } from "@/components/ui/property-menu";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { AGENT_DISPLAY_NAME } from "@/lib/projects/issue-sheet/issue-comment-agent";
import {
  peopleGroups,
  teamsGroup,
  withTeams,
} from "@/packages/workspace/choosing-people/people-options";
import type {
  PersonChoice,
  PersonFacts,
  TeamChoice,
} from "@/packages/workspace/choosing-people/person-choice";

import { issueAssigneeOptionsMessages as messages } from "./issue-assignee-options.messages";

/** Someone a query or a task can be given to. */
export type AssignableIssueMember = PersonFacts & {
  userId: string;
  workosUserId: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  displayName: string;
  avatarUrl: string | null;
  isCurrentUser: boolean;
};

export function memberPrimaryLabel(member: Pick<AssignableIssueMember, "displayName" | "email">) {
  const name = member.displayName.trim();
  return name.length > 0 ? name : member.email;
}

export function personFromMember(member: AssignableIssueMember): PersonChoice {
  const { userId, email, avatarUrl, isCurrentUser, languages, workload, availability } = member;
  return {
    id: userId,
    userId,
    name: memberPrimaryLabel(member),
    email,
    avatarUrl,
    isCurrentUser,
    languages,
    workload,
    availability,
  };
}

export function AssigneeAvatar({
  label,
  avatarUrl,
  seed,
}: {
  label: string;
  avatarUrl?: string | null;
  seed: string;
}) {
  return <PersonAvatar userId={seed} name={label} avatarUrl={avatarUrl} size="xs" />;
}

/** Who a query or a job can be given to: nobody, the agent, people and vendor teams. */
export function assigneeGroups(
  intl: IntlShape,
  {
    members,
    locales,
    noAssignee,
    chosen,
    onChange,
    onAskAgent,
    teams = [],
    onSelectTeam,
  }: {
    members: readonly AssignableIssueMember[];
    /** The languages of the query or job. */
    locales?: readonly string[];
    /** The row that takes it away from whoever has it. */
    noAssignee: string;
    /** Left out for an action on several things, which have no one assignee. */
    chosen?: { userId: string | null; teamId: string | null };
    onChange: (userId: string | null) => void;
    /** Lists the agent, which finds context and does not become the assignee. */
    onAskAgent?: () => void;
    teams?: readonly TeamChoice[];
    onSelectTeam?: (teamId: string) => void;
  },
): PropertyMenuGroup[] {
  const people = peopleGroups(intl, {
    people: members.map(personFromMember),
    locales,
    isChecked: chosen ? (id) => id === chosen.userId : undefined,
    onSelect: onChange,
  });
  return [
    {
      id: "first",
      options: [
        {
          value: "__unassigned__",
          label: noAssignee,
          icon: <UserCircleDashedIcon className="size-5 text-subtle-foreground" />,
          checked: chosen ? chosen.userId === null && chosen.teamId === null : undefined,
          onSelect: () => onChange(null),
        },
        ...(onAskAgent
          ? [
              {
                value: "__agent__",
                label: AGENT_DISPLAY_NAME,
                icon: <UnicornIcon className="size-5" />,
                description: intl.formatMessage(messages.agentFindsContext),
                onSelect: onAskAgent,
              },
            ]
          : []),
      ],
    },
    ...(onSelectTeam
      ? withTeams(
          people,
          teamsGroup(intl, {
            teams,
            locales,
            areVendors: true,
            isChecked: (id) => id === chosen?.teamId,
            onSelect: onSelectTeam,
          }),
        )
      : people),
  ];
}
