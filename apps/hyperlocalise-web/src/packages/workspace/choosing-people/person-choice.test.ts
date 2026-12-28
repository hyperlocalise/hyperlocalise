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
import { describe, expect, it } from "vite-plus/test";

import {
  coveredLanguages,
  fullBarOf,
  languagesInOrder,
  sortPeople,
  type PersonChoice,
} from "./person-choice";

const jobs = (openJobs: number) => ({ openJobs, dueSoonJobs: 0, overdueJobs: 0 });
const ids = (people: readonly PersonChoice[]) => people.map(({ id }) => id);

describe("sortPeople", () => {
  it("puts who covers the most languages first, then who is here, then who has the least to do", () => {
    const away = [
      { id: "p", kind: "away" as const, startsOn: "2026-12-24", endsOn: "2027-01-02", isNow: true },
    ];
    const people: PersonChoice[] = [
      { id: "other", name: "A", languages: ["ja-JP"], workload: jobs(0) },
      { id: "away", name: "B", languages: ["de-DE"], workload: jobs(0), availability: away },
      { id: "busy", name: "C", languages: ["de-DE"], workload: jobs(9) },
      { id: "free", name: "D", languages: ["de-DE"], workload: jobs(1) },
      { id: "both", name: "E", languages: ["fr-FR", "de-DE"], workload: jobs(20) },
    ];
    expect(ids(sortPeople(people, ["de-DE", "fr-FR"]))).toEqual([
      "both",
      "free",
      "busy",
      "away",
      "other",
    ]);
  });

  it("goes by name where nothing is known", () => {
    expect(
      ids(
        sortPeople([
          { id: "2", name: "Otto" },
          { id: "1", name: "Mina" },
        ]),
      ),
    ).toEqual(["1", "2"]);
  });

  it("keeps someone who is away later in their place", () => {
    const soon = [
      {
        id: "p",
        kind: "away" as const,
        startsOn: "2027-01-02",
        endsOn: "2027-01-05",
        isNow: false,
      },
    ];
    const people: PersonChoice[] = [
      { id: "busy", name: "A", workload: jobs(3) },
      { id: "soon", name: "B", workload: jobs(1), availability: soon },
    ];
    expect(ids(sortPeople(people))).toEqual(["soon", "busy"]);
  });
});

describe("coveredLanguages", () => {
  it.each([
    [["de-DE"], ["de"], 1],
    [["de"], ["de-AT"], 1],
    [["pt-PT"], ["pt-BR"], 0],
    [["zh_Hant"], ["zh-Hant"], 1],
    [["zh-Hans"], ["zh-Hant"], 0],
    [undefined, ["de"], 0],
  ])("%j for %j", (languages, locales, covered) => {
    expect(coveredLanguages(languages, locales)).toBe(covered);
  });
});

it("shows the work's languages first", () => {
  expect(languagesInOrder(["sv-SE", "da-DK", "de-DE"], ["de-DE"])).toEqual([
    "de-DE",
    "sv-SE",
    "da-DK",
  ]);
});

it("fills the bar at the busiest person, but never at less than 8 jobs", () => {
  expect(fullBarOf([{ workload: jobs(2) }, {}])).toBe(8);
  expect(fullBarOf([{ workload: jobs(14) }, { workload: jobs(2) }])).toBe(14);
});
