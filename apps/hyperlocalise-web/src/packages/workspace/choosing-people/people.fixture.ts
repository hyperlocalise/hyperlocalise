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

import type { PersonChoice, TeamChoice } from "./person-choice";

const jobs = (openJobs: number, dueSoonJobs = 0, overdueJobs = 0) => ({
  openJobs,
  dueSoonJobs,
  overdueJobs,
});

const period = (
  kind: AvailabilityPeriod["kind"],
  startsOn: string,
  endsOn: string,
  isNow: boolean,
): AvailabilityPeriod[] => [{ id: `${kind}-${startsOn}`, kind, startsOn, endsOn, isNow }];

/** People with languages, work and time off, for stories. */
export const peopleFixture: PersonChoice[] = [
  {
    id: "user_mina",
    userId: "user_mina",
    name: "Mina Chen",
    email: "mina@example.com",
    isCurrentUser: true,
    languages: ["zh-CN", "zh-TW"],
    workload: jobs(3),
  },
  {
    id: "user_otto",
    userId: "user_otto",
    name: "Otto Klein",
    email: "otto@example.com",
    languages: ["de-DE", "de-AT", "nl-NL", "da-DK", "sv-SE", "fr-FR"],
    workload: jobs(4, 1),
  },
  {
    id: "user_lea",
    userId: "user_lea",
    name: "Lea Hoffmann",
    email: "lea@example.com",
    languages: ["fr-FR", "de-DE"],
    workload: jobs(1),
    availability: period("has_time", "2026-12-20", "2027-01-08", true),
  },
  {
    id: "user_jonas",
    userId: "user_jonas",
    name: "Jonas Weber",
    email: "jonas@example.com",
    languages: ["de-DE"],
    workload: jobs(11, 2, 3),
  },
  {
    id: "user_greta",
    userId: "user_greta",
    name: "Greta Lindqvist",
    email: "greta@example.com",
    languages: ["de-DE", "sv-SE"],
    workload: jobs(0),
    availability: period("away", "2026-12-24", "2027-01-02", true),
  },
  {
    id: "user_tomas",
    userId: "user_tomas",
    name: "Tomás Almeida",
    email: "tomas@example.com",
    languages: ["pt-BR"],
    workload: jobs(5, 0, 1),
  },
  {
    id: "user_noor",
    userId: "user_noor",
    name: "نور الهدى عبد الرحمن",
    email: "noor@example.com",
    languages: ["ar"],
    workload: jobs(2),
    availability: period("away", "2027-01-04", "2027-01-09", false),
  },
  {
    id: "user_sam",
    userId: "user_sam",
    name: "Sam Okafor",
    email: "sam@example.com",
    languages: [],
    workload: jobs(0),
  },
];

export const teamsFixture: TeamChoice[] = [
  {
    id: "team_lingua",
    name: "Lingua Partners",
    memberCount: 6,
    languages: ["fr-FR", "de-DE", "it-IT", "es-ES", "pl-PL"],
  },
  { id: "team_nordic", name: "Nordic Words", memberCount: 1, languages: ["sv-SE", "da-DK"] },
];
