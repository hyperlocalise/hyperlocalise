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
"use client";

import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { Text } from "@/components/ui/typography";

import type { ReleasePersonInfo } from "./release-comparisons";
import { releaseHistoryMessages as messages } from "./release-history.messages";

export function personName(intl: IntlShape, person: ReleasePersonInfo | null): string {
  return person
    ? (person.name ?? intl.formatMessage(messages.unnamedPerson))
    : intl.formatMessage(messages.unknownPerson);
}

/** Who made a change, or that nobody can tell any more. */
export function ReleasePerson({ person }: { person: ReleasePersonInfo | null }) {
  const intl = useIntl();
  if (!person) {
    return (
      <Text tagName="span" tone="subtle" size="inherit">
        <FormattedMessage {...messages.unknownPerson} />
      </Text>
    );
  }
  const name = personName(intl, person);
  return (
    <Box tagName="span" display="inline-flex" minWidth="0" alignY="center" spacing="1u">
      <PersonAvatar userId={person.id} name={name} />
      <Text tagName="span" minWidth="0" breakBehavior="word" size="inherit">
        {name}
      </Text>
    </Box>
  );
}
