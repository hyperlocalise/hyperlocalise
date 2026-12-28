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
import type { IntlShape } from "react-intl";

import {
  EVERYONE_MENTION_HREF,
  mentionHrefForTeam,
  type MarkdownMentionGroupSuggestion,
} from "./mention-links";
import { mentioningMessages as messages } from "./mentioning/mentioning.messages";

/** Everyone on the project and the teams found for `query`, with how many people each one tells. */
export function mentionGroups(
  intl: IntlShape,
  query: string,
  found: {
    everyoneCount?: number;
    teams?: readonly { teamId: string; name: string; memberCount: number }[];
  },
): MarkdownMentionGroupSuggestion[] {
  const everyone = intl.formatMessage(messages.mentionEveryone);
  const typed = query.trim().toLocaleLowerCase(intl.locale);
  const matches = [everyone.toLocaleLowerCase(intl.locale), "everyone", "all"].some((name) =>
    name.startsWith(typed),
  );
  const description = (count: number) => intl.formatMessage(messages.mentionGroupPeople, { count });
  return [
    ...(found.everyoneCount && matches
      ? [
          {
            kind: "group" as const,
            id: "everyone",
            href: EVERYONE_MENTION_HREF,
            displayName: everyone,
            description: description(found.everyoneCount),
          },
        ]
      : []),
    ...(found.teams ?? []).map((team) => ({
      kind: "group" as const,
      id: `team:${team.teamId}`,
      href: mentionHrefForTeam(team.teamId),
      displayName: team.name,
      description: description(team.memberCount),
    })),
  ];
}
