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
import type { WorkloadCounts } from "@/components/ui/workload";
import {
  mainAvailability,
  type AvailabilityPeriod,
} from "@/packages/workspace/sharing-availability/availability";

/** What helps to choose between people. The lists of people from go-svc have it. */
export type PersonFacts = {
  /** Languages they have translated or reviewed into, the most words first. */
  languages?: readonly string[];
  /** Left out for people who can't give out jobs. */
  workload?: WorkloadCounts;
  /** When they are away or have time, now or soon. */
  availability?: readonly AvailabilityPeriod[];
};

/** Someone to give work to. */
export type PersonChoice = PersonFacts & {
  /** What the field holds. */
  id: string;
  name: string;
  /** Finds them, and tells two people with one name apart. */
  email?: string;
  /** A second line where nothing is known about their work, such as a role. */
  description?: string;
  /** Gives the person the same color as everywhere else. */
  userId?: string | null;
  avatarUrl?: string | null;
  isCurrentUser?: boolean;
};

/** A team to give work to. */
export type TeamChoice = {
  id: string;
  name: string;
  memberCount?: number;
  languages?: readonly string[];
  /** Instead of how many people it has. */
  description?: string;
};

function parts(locale: string) {
  const [language = "", ...rest] = locale.toLowerCase().replaceAll("_", "-").split("-");
  return { language, rest: rest.join("-") };
}

/** German is German for Germany, but Portuguese for Brazil is not Portuguese for Portugal. */
function isSameLanguage(one: string, other: string) {
  const a = parts(one);
  const b = parts(other);
  return a.language === b.language && (a.rest === b.rest || !a.rest || !b.rest);
}

const isOneOf = (language: string, locales: readonly string[]) =>
  locales.some((locale) => isSameLanguage(locale, language));

/** How many of the work's languages they have worked in. */
export function coveredLanguages(
  languages: readonly string[] | undefined,
  locales: readonly string[],
) {
  return locales.filter((locale) => isOneOf(locale, languages ?? [])).length;
}

/** The work's languages first, so that they are never behind "+3". */
export function languagesInOrder(
  languages: readonly string[] | undefined,
  locales: readonly string[],
) {
  const all = languages ?? [];
  return [
    ...all.filter((language) => isOneOf(language, locales)),
    ...all.filter((language) => !isOneOf(language, locales)),
  ];
}

function isAwayNow({ availability }: PersonFacts) {
  const period = mainAvailability(availability);
  return period?.kind === "away" && period.isNow;
}

/**
 * Who fits the work best comes first: most of its languages, then not away, then the fewest open
 * jobs, then by name.
 */
export function sortPeople<P extends PersonChoice>(
  people: readonly P[],
  locales: readonly string[] = [],
): P[] {
  return people.toSorted(
    (a, b) =>
      coveredLanguages(b.languages, locales) - coveredLanguages(a.languages, locales) ||
      Number(isAwayNow(a)) - Number(isAwayNow(b)) ||
      (a.workload?.openJobs ?? 0) - (b.workload?.openJobs ?? 0) ||
      a.name.localeCompare(b.name),
  );
}

/** A bar this full or fuller means a lot of work, however little the others have. */
const FULL_BAR_AT_LEAST = 8;

/** How many open jobs fill the bar: as many as the busiest person has. */
export function fullBarOf(people: readonly PersonFacts[]) {
  return Math.max(FULL_BAR_AT_LEAST, ...people.map(({ workload }) => workload?.openJobs ?? 0));
}
