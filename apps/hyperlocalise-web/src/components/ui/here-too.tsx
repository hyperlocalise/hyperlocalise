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

import { AvatarGroup } from "@/components/ui/avatar";
import { Box } from "@/components/ui/layout/box";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text } from "@/components/ui/typography";

import { hereTooMessages as messages } from "./here-too.messages";

const AVATARS = 3;
/** More names than this do not fit beside a title. */
const NAMES = 2;

/**
 * The other people who have the same page open, for the line of facts at the top of it. Those who are
 * changing its text come first, because the last save wins. Nothing when nobody else is there.
 */
export function HereToo({
  people,
}: {
  people: readonly { userId: string; name: string; editing?: boolean }[];
}) {
  const intl = useIntl();
  if (people.length === 0) return null;
  const nameOf = ({ name }: { name: string }) => name || intl.formatMessage(messages.someone);
  const say = (message: (typeof messages)["here" | "editing"], who: typeof people) =>
    intl.formatMessage(message, {
      names: intl.formatList(who.map(nameOf), { type: "conjunction" }),
      count: who.length,
    });
  const writing = people.filter(({ editing }) => editing);
  const shown = [...writing, ...people.filter(({ editing }) => !editing)];
  const everyone = say(messages.here, shown);
  const label =
    writing.length > 0 && writing.length <= NAMES
      ? say(messages.editing, writing)
      : people.length <= NAMES
        ? everyone
        : intl.formatMessage(messages.several, { count: people.length });
  const line = (
    <Box
      tagName="span"
      display="inline-flex"
      minWidth="0"
      alignY="center"
      spacing="1u"
      textSize="small"
      textTone="subtle"
    >
      <AvatarGroup aria-hidden>
        {shown.slice(0, AVATARS).map((person) => (
          <PersonAvatar
            key={person.userId}
            size="xs"
            userId={person.userId}
            name={nameOf(person)}
          />
        ))}
      </AvatarGroup>
      <Text tagName="span" size="inherit" lineClamp={1}>
        {label}
      </Text>
    </Box>
  );
  if (label === everyone) return line;
  return (
    <Tooltip>
      <TooltipTrigger render={line} />
      <TooltipContent keepMounted>{everyone}</TooltipContent>
    </Tooltip>
  );
}
