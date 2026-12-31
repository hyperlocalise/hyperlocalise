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
import { defineMessages, type MessageDescriptor } from "react-intl";

/** What a search in a list left nothing of. */
export const nothingFoundTitles = defineMessages({
  domains: {
    defaultMessage: "No domains match “{query}”",
    id: "2+Y2hKscuC",
    description:
      "Title in a list of domains when a search found nothing. The query is what people typed",
  },
  members: {
    defaultMessage: "No members match “{query}”",
    id: "vcGD4pQOh2",
    description:
      "Title in a list of members when a search found nothing. The query is what people typed",
  },
  teams: {
    defaultMessage: "No teams match “{query}”",
    id: "2E6Zlfmnjm",
    description:
      "Title in a list of teams when a search found nothing. The query is what people typed",
  },
  activity: {
    defaultMessage: "No activity matches “{query}”",
    id: "qL9xGhyTU9",
    description:
      "Title in a list of activity when a search found nothing. The query is what people typed",
  },
  audiences: {
    defaultMessage: "No audiences match “{query}”",
    id: "61i9UpUM/3",
    description:
      "Title in a list of audiences when a search found nothing. The query is what people typed",
  },
  automations: {
    defaultMessage: "No automations match “{query}”",
    id: "rze6lB4rJx",
    description:
      "Title in a list of automations when a search found nothing. The query is what people typed",
  },
  branches: {
    defaultMessage: "No branches match “{query}”",
    id: "nVjB5/0KCI",
    description:
      "Title in a list of version branches when a search found nothing. The query is what people typed",
  },
  changes: {
    defaultMessage: "No changes match “{query}”",
    id: "dtsFuJSuho",
    description:
      "Title in a list of changes when a search found nothing. The query is what people typed",
  },
  checks: {
    defaultMessage: "No checks match “{query}”",
    id: "dPBCMN5psh",
    description:
      "Title in a list of checks when a search found nothing. The query is what people typed",
  },
  concepts: {
    defaultMessage: "No terms match “{query}”",
    id: "sgtyxqru6l",
    description:
      "Title in a list of terms when a search found nothing. The query is what people typed",
  },
  dictionaries: {
    defaultMessage: "No dictionaries match “{query}”",
    id: "hhaiHv9NRT",
    description:
      "Title in a list of dictionaries when a search found nothing. The query is what people typed",
  },
  distributions: {
    defaultMessage: "No distributions match “{query}”",
    id: "rpZh1bzPFV",
    description:
      "Title in a list of distributions when a search found nothing. The query is what people typed",
  },
  entries: {
    defaultMessage: "No TM entries match “{query}”",
    id: "mjjyOH+4T4",
    description:
      "Title in a list of TM entries when a search found nothing. The query is what people typed",
  },
  experiments: {
    defaultMessage: "No experiments match “{query}”",
    id: "YkJvEZ4Ru4",
    description:
      "Title in a list of experiments when a search found nothing. The query is what people typed",
  },
  files: {
    defaultMessage: "No files match “{query}”",
    id: "WHeceYOHO+",
    description:
      "Title in a list of files when a search found nothing. The query is what people typed",
  },
  findings: {
    defaultMessage: "No QA issues match “{query}”",
    id: "z6EWgQGVuH",
    description:
      "Title in a list of findings when a search found nothing. The query is what people typed",
  },
  flags: {
    defaultMessage: "No flags match “{query}”",
    id: "Cim3r1BKSn",
    description:
      "Title in a list of flags when a search found nothing. The query is what people typed",
  },
  glossaries: {
    defaultMessage: "No glossaries match “{query}”",
    id: "u4/aJBghvO",
    description:
      "Title in a list of glossaries when a search found nothing. The query is what people typed",
  },
  guidelines: {
    defaultMessage: "No guidelines match “{query}”",
    id: "hDfCMu1eUL",
    description:
      "Title in a list of guidelines when a search found nothing. The query is what people typed",
  },
  inbox: {
    defaultMessage: "No updates match “{query}”",
    id: "Nuace8qV/+",
    description:
      "Title in a list of updates when a search found nothing. The query is what people typed",
  },
  integrations: {
    defaultMessage: "No integrations match “{query}”",
    id: "ARxJO2am2K",
    description:
      "Title in a list of integrations when a search found nothing. The query is what people typed",
  },
  jobs: {
    defaultMessage: "No jobs match “{query}”",
    id: "bHCbziij3r",
    description:
      "Title in a list of jobs when a search found nothing. The query is what people typed",
  },
  keywords: {
    defaultMessage: "No keywords match “{query}”",
    id: "goRUI9ALhL",
    description:
      "Title in a list of keywords when a search found nothing. The query is what people typed",
  },
  languages: {
    defaultMessage: "No languages match “{query}”",
    id: "3dIPcmyRou",
    description:
      "Title in a list of languages when a search found nothing. The query is what people typed",
  },
  matches: {
    defaultMessage: "Nothing matches “{query}”",
    id: "BYoBz+WjQ1",
    description:
      "Title in place of the results when a search across the translation memory, glossaries and translations found nothing. The query is what people typed",
  },
  memories: {
    defaultMessage: "No translation memories match “{query}”",
    id: "g9rO1CTvMK",
    description:
      "Title in a list of translation memories when a search found nothing. The query is what people typed",
  },
  problems: {
    defaultMessage: "No problems match “{query}”",
    id: "7y/1xszGij",
    description:
      "Title in a list of problems when a search found nothing. The query is what people typed",
  },
  projects: {
    defaultMessage: "No projects match “{query}”",
    id: "55beAAFxXp",
    description:
      "Title in a list of projects when a search found nothing. The query is what people typed",
  },
  queries: {
    defaultMessage: "No queries match “{query}”",
    id: "cYQDet/i9M",
    description:
      "Title in a list of queries when a search found nothing. The query is what people typed",
  },
  releases: {
    defaultMessage: "No releases match “{query}”",
    id: "f/RfPiuQ4/",
    description:
      "Title in a list of releases when a search found nothing. The query is what people typed",
  },
  screenshots: {
    defaultMessage: "No screenshots match “{query}”",
    id: "JcOtsyWLhz",
    description:
      "Title in a list of screenshots when a search found nothing. The query is what people typed",
  },
  strings: {
    defaultMessage: "No strings match “{query}”",
    id: "dxSg8qtexT",
    description:
      "Title in a list of strings when a search found nothing. The query is what people typed",
  },
});

export type NothingFoundThings = keyof typeof nothingFoundTitles;

/** The same when nobody typed anything, and only filters narrow the list. */
export const nothingFoundFilterTitles = defineMessages({
  domains: {
    defaultMessage: "No domains match these filters",
    id: "9ltKv10h/f",
    description: "Title in a list of domains when its filters leave nothing",
  },
  members: {
    defaultMessage: "No members match these filters",
    id: "a7IfNs8yVr",
    description: "Title in a list of members when its filters leave nothing",
  },
  teams: {
    defaultMessage: "No teams match these filters",
    id: "7Bgmmx+U01",
    description: "Title in a list of teams when its filters leave nothing",
  },
  activity: {
    defaultMessage: "No activity matches your filters",
    id: "o1wJ/81Rg9",
    description:
      "Title in a list of activity when the filters that are on, such as a status, leave none",
  },
  audiences: {
    defaultMessage: "No audiences match your filters",
    id: "zca3B5q+be",
    description:
      "Title in a list of audiences when the filters that are on, such as a status, leave none",
  },
  automations: {
    defaultMessage: "No automations match your filters",
    id: "kOvGjHZuvy",
    description:
      "Title in a list of automations when the filters that are on, such as a status, leave none",
  },
  branches: {
    defaultMessage: "No branches match your filters",
    id: "iMtFNyL36q",
    description:
      "Title in a list of version branches when the filters that are on, such as merged ones, leave none",
  },
  changes: {
    defaultMessage: "No changes match your filters",
    id: "5AcOHfHydh",
    description:
      "Title in a list of changes when the filters that are on, such as a status, leave none",
  },
  checks: {
    defaultMessage: "No checks match your filters",
    id: "aNiZEENmwB",
    description:
      "Title in a list of checks when the filters that are on, such as a status, leave none",
  },
  concepts: {
    defaultMessage: "No terms match your filters",
    id: "PnPwlPRBYj",
    description:
      "Title in a list of terms when the filters that are on, such as a status, leave none",
  },
  dictionaries: {
    defaultMessage: "No dictionaries match your filters",
    id: "/52USF+oyA",
    description:
      "Title in a list of dictionaries when the filters that are on, such as a status, leave none",
  },
  distributions: {
    defaultMessage: "No distributions match your filters",
    id: "6HWdZCnqjG",
    description:
      "Title in a list of distributions when the filters that are on, such as a status, leave none",
  },
  entries: {
    defaultMessage: "No TM entries match your filters",
    id: "PlXzo5qzKb",
    description:
      "Title in a list of TM entries when the filters that are on, such as a status, leave none",
  },
  experiments: {
    defaultMessage: "No experiments match your filters",
    id: "6bihsNSWvL",
    description:
      "Title in a list of experiments when the filters that are on, such as a status, leave none",
  },
  files: {
    defaultMessage: "No files match your filters",
    id: "cPEi7dvUiE",
    description:
      "Title in a list of files when the filters that are on, such as a status, leave none",
  },
  findings: {
    defaultMessage: "No QA issues match your filters",
    id: "0KLSS25GrF",
    description:
      "Title in a list of findings when the filters that are on, such as a status, leave none",
  },
  flags: {
    defaultMessage: "No flags match your filters",
    id: "/UfNssjF+Y",
    description:
      "Title in a list of flags when the filters that are on, such as a status, leave none",
  },
  glossaries: {
    defaultMessage: "No glossaries match your filters",
    id: "+4ZK1icBp5",
    description:
      "Title in a list of glossaries when the filters that are on, such as a status, leave none",
  },
  guidelines: {
    defaultMessage: "No guidelines match your filters",
    id: "f9ZuwjlXJg",
    description:
      "Title in a list of guidelines when the filters that are on, such as a status, leave none",
  },
  inbox: {
    defaultMessage: "No updates match your filters",
    id: "6ns6PxHZ1y",
    description:
      "Title in a list of updates when the filters that are on, such as a status, leave none",
  },
  integrations: {
    defaultMessage: "No integrations match your filters",
    id: "zdPzAgwm8R",
    description:
      "Title in a list of integrations when the filters that are on, such as a status, leave none",
  },
  jobs: {
    defaultMessage: "No jobs match your filters",
    id: "pD6CR8+Kzw",
    description:
      "Title in a list of jobs when the filters that are on, such as a status, leave none",
  },
  keywords: {
    defaultMessage: "No keywords match your filters",
    id: "6R3qEcq34D",
    description:
      "Title in a list of keywords when the filters that are on, such as a status, leave none",
  },
  languages: {
    defaultMessage: "No languages match your filters",
    id: "y+3JTd7d5T",
    description:
      "Title in a list of languages when the filters that are on, such as a status, leave none",
  },
  matches: {
    defaultMessage: "Nothing matches your filters",
    id: "RTcQtfhGdb",
    description:
      "Title in place of the results of a search across the translation memory, glossaries and translations when the filters that are on leave none",
  },
  memories: {
    defaultMessage: "No translation memories match your filters",
    id: "Thyk7WDK/q",
    description:
      "Title in a list of translation memories when the filters that are on, such as a status, leave none",
  },
  problems: {
    defaultMessage: "No problems match your filters",
    id: "tEUm+2Ujct",
    description:
      "Title in a list of problems when the filters that are on, such as a status, leave none",
  },
  projects: {
    defaultMessage: "No projects match your filters",
    id: "LWX/pF1OMD",
    description:
      "Title in a list of projects when the filters that are on, such as a status, leave none",
  },
  queries: {
    defaultMessage: "No queries match your filters",
    id: "EUVlB4sp0G",
    description:
      "Title in a list of queries when the filters that are on, such as a status, leave none",
  },
  releases: {
    defaultMessage: "No releases match your filters",
    id: "V+lq/EWndT",
    description:
      "Title in a list of releases when the filters that are on, such as a status, leave none",
  },
  screenshots: {
    defaultMessage: "No screenshots match your filters",
    id: "7MMZqeiwg5",
    description:
      "Title in a list of screenshots when the filters that are on, such as a status, leave none",
  },
  strings: {
    defaultMessage: "No strings match your filters",
    id: "b5BIw2TXO9",
    description:
      "Title in a list of strings when the filters that are on, such as a status, leave none",
  },
} satisfies Record<NothingFoundThings, MessageDescriptor>);

/** Where the search of a list looks. Lists left out here say it themselves, or have no search. */
export const nothingFoundPlaces: Partial<Record<NothingFoundThings, MessageDescriptor>> =
  defineMessages({
    audiences: {
      defaultMessage: "Searched names, descriptions and rules.",
      id: "3S9LcziZuD",
      description: "Under a search of audiences that found nothing, says which texts were searched",
    },
    automations: {
      defaultMessage: "Searched automation and project names.",
      id: "630FGy/x2f",
      description:
        "Under a search of automations that found nothing, says which texts were searched",
    },
    branches: {
      defaultMessage: "Searched titles, names and the people who made them.",
      id: "XaxZcHCp+C",
      description:
        "Under a search of version branches that found nothing, says which texts were searched",
    },
    concepts: {
      defaultMessage: "Searched terms, definitions and notes in every language.",
      id: "mOw5CZVN2q",
      description: "Under a search of terms that found nothing, says which texts were searched",
    },
    dictionaries: {
      defaultMessage: "Searched names and descriptions.",
      id: "nI8QAygd82",
      description:
        "Under a search of dictionaries that found nothing, says which texts were searched",
    },
    distributions: {
      defaultMessage: "Searched names, branches and destinations.",
      id: "YIXLCtWN00",
      description:
        "Under a search of distributions that found nothing, says which texts were searched",
    },
    entries: {
      defaultMessage: "Searched source texts and translations.",
      id: "NfxBfFHn/j",
      description:
        "Under a search of TM entries that found nothing, says which texts were searched",
    },
    experiments: {
      defaultMessage: "Searched experiment names.",
      id: "fDc9Kc/B1R",
      description:
        "Under a search of experiments that found nothing, says which texts were searched",
    },
    files: {
      defaultMessage: "Searched file names and folders.",
      id: "vu1X1Ifab7",
      description: "Under a search of files that found nothing, says which texts were searched",
    },
    findings: {
      defaultMessage: "Searched keys and text.",
      id: "qxFlY76BSd",
      description: "Under a search of findings that found nothing, says which texts were searched",
    },
    flags: {
      defaultMessage: "Searched keys and descriptions.",
      id: "LMV8aCzYhj",
      description: "Under a search of flags that found nothing, says which texts were searched",
    },
    glossaries: {
      defaultMessage: "Searched names, projects and external IDs.",
      id: "mnJ8fzyX3m",
      description:
        "Under a search of glossaries that found nothing, says which texts were searched",
    },
    guidelines: {
      defaultMessage: "Searched titles and file names.",
      id: "8cSCmnSpby",
      description:
        "Under a search of guidelines that found nothing, says which texts were searched",
    },
    jobs: {
      defaultMessage: "Searched names, files, projects, people and languages.",
      id: "DmUO7xxGua",
      description: "Under a search of jobs that found nothing, says which texts were searched",
    },
    languages: {
      defaultMessage: "Searched names and language codes.",
      id: "aaUbeOOqma",
      description: "Under a search of languages that found nothing, says which texts were searched",
    },
    memories: {
      defaultMessage: "Searched names, languages and projects.",
      id: "mtHPqqmdhT",
      description:
        "Under a search of translation memories that found nothing, says which texts were searched",
    },
    projects: {
      defaultMessage: "Searched project names.",
      id: "mbfCKwzk5g",
      description: "Under a search of projects that found nothing, says which texts were searched",
    },
    queries: {
      defaultMessage: "Searched titles, descriptions, files and projects.",
      id: "B8350rsl3J",
      description: "Under a search of queries that found nothing, says which texts were searched",
    },
    screenshots: {
      defaultMessage: "Searched names, strings and keys.",
      id: "i5jVegs4br",
      description:
        "Under a search of screenshots that found nothing, says which texts were searched",
    },
    strings: {
      defaultMessage: "Searched source, translation, key and context.",
      id: "Us+gq0b1U6",
      description: "Under a search of strings that found nothing, says which texts were searched",
    },
  });

export const nothingFoundMessages = defineMessages({
  filtersOn: {
    defaultMessage: "Your filters are on too.",
    id: "KnuorMyQG9",
    description:
      "After a search that found nothing, says that filters, such as a status, also narrow the list",
  },
  clearSearch: {
    defaultMessage: "Clear search",
    id: "/cwWbz5W89",
    description: "Button that empties the search field, after a search that found nothing",
  },
  clearFilters: {
    defaultMessage: "Clear filters",
    id: "PyoHJIp5YB",
    description: "Button that turns all filters off, when nothing matches them. The search stays",
  },
});
