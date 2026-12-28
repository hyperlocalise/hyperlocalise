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

import { TeamsIcon } from "@/components/ui/app-icons";
import { PersonAvatar } from "@/components/ui/person-avatar";
import type { PropertyMenuGroup, PropertyMenuOption } from "@/components/ui/property-menu";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";

import { choosingPeopleMessages as messages } from "./choosing-people.messages";
import {
  coveredLanguages,
  fullBarOf,
  sortPeople,
  type PersonChoice,
  type TeamChoice,
} from "./person-choice";
import { hasFacts, PersonFactsLine, PersonLanguages } from "./person-facts";

const NAMED_LANGUAGES = 2;

/** A language is found by its name and its code. */
function languageKeywords(intl: IntlShape, languages: readonly string[] | undefined) {
  return (languages ?? []).flatMap((locale) => [formatLocaleDisplayName(intl, locale), locale]);
}

function nameLanguages(intl: IntlShape, locales: readonly string[]) {
  if (locales.length > NAMED_LANGUAGES) return null;
  return intl.formatList(
    locales.map((locale) => formatLocaleDisplayName(intl, locale)),
    { type: "disjunction" },
  );
}

/**
 * People as the groups of a `PropertyMenu`: those who have worked in the languages of the work
 * first, and in each group whoever has the most time first. Each row says the languages, the open
 * jobs and the time off that are known.
 */
export function peopleGroups(
  intl: IntlShape,
  {
    people,
    locales = [],
    isChecked,
    onSelect,
  }: {
    people: readonly PersonChoice[];
    /** The languages of the work. Leave them out where work has none, such as an automation. */
    locales?: readonly string[];
    /** Leave it out where a row is an action on several things, which have no one person. */
    isChecked?: (id: string) => boolean;
    onSelect: (id: string) => void;
  },
): PropertyMenuGroup[] {
  const full = fullBarOf(people);
  const nameCounts = new Map<string, number>();
  for (const { name } of people) nameCounts.set(name, (nameCounts.get(name) ?? 0) + 1);

  const option = (person: PersonChoice): PropertyMenuOption => {
    const facts = hasFacts(person);
    const isAmbiguous = (nameCounts.get(person.name) ?? 0) > 1;
    const about = isAmbiguous
      ? (person.description ?? person.email)
      : person.workload
        ? undefined
        : person.description;
    return {
      value: person.id,
      label: person.isCurrentUser
        ? intl.formatMessage(messages.you, { name: person.name })
        : person.name,
      labelEnd: person.languages?.length ? (
        <PersonLanguages languages={person.languages} locales={locales} />
      ) : undefined,
      // Two people with one name are told apart by their address.
      description: about === person.name ? undefined : about,
      note: facts ? <PersonFactsLine facts={person} full={full} /> : undefined,
      keywords: [
        ...(person.isCurrentUser ? [intl.formatMessage(messages.assignToMe)] : []),
        ...(person.email ? [person.email] : []),
        ...(person.description ? [person.description] : []),
        ...languageKeywords(intl, person.languages),
      ],
      icon: (
        <PersonAvatar
          name={person.name}
          userId={person.userId}
          avatarUrl={person.avatarUrl}
          size="xs"
        />
      ),
      checked: isChecked?.(person.id),
      onSelect: () => onSelect(person.id),
    };
  };

  const sorted = sortPeople(people, locales);
  // Where nobody's languages are known, a heading about them would be wrong.
  if (locales.length === 0 || !people.some(({ languages }) => languages?.length)) {
    return [
      { id: "people", heading: intl.formatMessage(messages.people), options: sorted.map(option) },
    ];
  }
  const languages = nameLanguages(intl, locales);
  const fits = sorted.filter((person) => coveredLanguages(person.languages, locales) > 0);
  const others = sorted.filter((person) => !fits.includes(person));
  return [
    {
      id: "people-who-fit",
      heading: languages
        ? intl.formatMessage(messages.knowsLanguages, { languages })
        : intl.formatMessage(messages.knowsManyLanguages),
      options: fits.map(option),
    },
    {
      id: "other-people",
      heading:
        fits.length > 0
          ? intl.formatMessage(messages.otherPeople)
          : languages
            ? intl.formatMessage(messages.nobodyKnows, { languages })
            : intl.formatMessage(messages.nobodyKnowsMany),
      options: others.map(option),
    },
  ];
}

/** Teams as a group of a `PropertyMenu`, with their languages and how many people they have. */
export function teamsGroup(
  intl: IntlShape,
  {
    teams,
    locales = [],
    areVendors = false,
    isChecked,
    onSelect,
  }: {
    teams: readonly TeamChoice[];
    locales?: readonly string[];
    /** Their managers hand the work on. */
    areVendors?: boolean;
    isChecked: (id: string) => boolean;
    onSelect: (id: string) => void;
  },
): PropertyMenuGroup {
  return {
    id: "teams",
    heading: intl.formatMessage(areVendors ? messages.vendorTeams : messages.teams),
    options: teams.map((team) => ({
      value: `team:${team.id}`,
      label: team.name,
      labelEnd: team.languages?.length ? (
        <PersonLanguages languages={team.languages} locales={locales} />
      ) : undefined,
      description:
        team.description ??
        (team.memberCount === undefined
          ? undefined
          : intl.formatMessage(areVendors ? messages.vendorTeamSize : messages.teamSize, {
              count: team.memberCount,
            })),
      keywords: languageKeywords(intl, team.languages),
      icon: <TeamsIcon className="size-5 text-muted-foreground" />,
      checked: isChecked(team.id),
      onSelect: () => onSelect(team.id),
    })),
  };
}

/** Puts the teams after the people who fit, and before the others. */
export function withTeams(groups: readonly PropertyMenuGroup[], teams: PropertyMenuGroup) {
  const others = groups.filter(({ id }) => id === "other-people");
  return [...groups.filter((group) => !others.includes(group)), teams, ...others];
}
