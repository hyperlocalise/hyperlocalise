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
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { LanguageList } from "@/components/ui/language";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { Text } from "@/components/ui/typography";
import { Workload } from "@/components/ui/workload";
import { AvailabilityBadge } from "@/packages/workspace/sharing-availability/availability-badge";

import { languagesInOrder, type PersonChoice, type PersonFacts } from "./person-choice";

const SHOWN_FLAGS = 3;

/** The languages someone has worked in, as flags. Those of the work come first. */
export function PersonLanguages({
  languages,
  locales = [],
}: {
  languages: readonly string[] | undefined;
  /** The languages of the work. */
  locales?: readonly string[];
}) {
  return (
    <LanguageList locales={languagesInOrder(languages, locales)} show="flag" limit={SHOWN_FLAGS} />
  );
}

/** Whether `PersonFactsLine` has something to say. */
export function hasFacts({ workload, availability }: PersonFacts) {
  return workload !== undefined || Boolean(availability?.length);
}

/** The line under a person's name: how much they have to do, and whether they are away. */
export function PersonFactsLine({
  facts: { workload, availability },
  full,
}: {
  facts: PersonFacts;
  /** How many open jobs fill the bar, from `fullBarOf` the whole list. */
  full: number;
}) {
  return (
    <Row tagName="span" spacing="1u" spacingY="0.5u" alignY="center" wrap="wrap">
      {workload ? <Workload {...workload} full={full} /> : null}
      <AvailabilityBadge periods={availability} />
    </Row>
  );
}

/** Someone in a menu of actions, such as a row's. Elsewhere `peopleGroups` makes the rows. */
export function PersonMenuRow({
  person,
  locales,
  full,
}: {
  person: PersonChoice;
  /** The languages of the work. */
  locales?: readonly string[];
  full: number;
}) {
  return (
    <>
      <PersonAvatar
        name={person.name}
        userId={person.userId}
        avatarUrl={person.avatarUrl}
        size="xs"
      />
      <Rows tagName="span" spacing="0.5u">
        <Row tagName="span" spacing="1u" alignY="center">
          <Text
            tagName="span"
            size="inherit"
            lineClamp={2}
            minWidth="0"
            breakBehavior="anywhere"
            dir="auto"
            lang=""
          >
            {person.name}
          </Text>
          {person.languages?.length ? (
            <Box tagName="span" flexSize="fixed" pushToEnd textSize="xsmall" textTone="subtle">
              <PersonLanguages languages={person.languages} locales={locales} />
            </Box>
          ) : null}
        </Row>
        {hasFacts(person) ? <PersonFactsLine facts={person} full={full} /> : null}
      </Rows>
    </>
  );
}
