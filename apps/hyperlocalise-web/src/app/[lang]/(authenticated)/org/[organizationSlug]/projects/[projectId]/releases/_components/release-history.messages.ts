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
import { defineMessages } from "react-intl";

export const releaseHistoryMessages = defineMessages({
  historyLoadFailed: {
    defaultMessage: "Could not load the release history.",
    id: "YSeqGMdf8i",
    description: "Error when the release history of a distribution fails to load",
  },
  comparisonLoadFailed: {
    defaultMessage: "Could not load this release.",
    id: "hiquBwb9lX",
    description: "Error when the comparison of a release fails to load",
  },
  activityLoadFailed: {
    defaultMessage: "Could not load the release activity.",
    id: "BWWgj9FDIU",
    description: "Error when the Releases activity feed fails to load",
  },
  overviewTab: {
    defaultMessage: "Overview",
    id: "vrzGYydYhU",
    description: "Tab on a distribution page with its current state and settings",
  },
  historyTab: {
    defaultMessage: "History",
    id: "o9lkQlpZPA",
    description: "Tab on a distribution page that lists its releases",
  },
  viewsLabel: {
    defaultMessage: "Distribution sections",
    id: "0h6xMq4IcN",
    description: "Accessible label for the tabs on a distribution page",
  },
  viewActivity: {
    defaultMessage: "View all activity",
    id: "gxrh7qY9EF",
    description: "Link from a distribution to the activity feed filtered to that distribution",
  },
  historyTitle: {
    defaultMessage: "Release history",
    id: "JeFlI1SG75",
    description: "Heading above the list of releases of a distribution",
  },
  releaseCount: {
    defaultMessage: "{count, plural, one {# release} other {# releases}}",
    id: "/taa36cw/M",
    description: "Number of releases the history list has with its current filters",
  },
  columnRelease: {
    defaultMessage: "Release",
    id: "mwCUs5KJ2+",
    description: "History table column header for the release number",
  },
  columnPublished: {
    defaultMessage: "Published",
    id: "0udi0I6kND",
    description: "History table column header for when a release was published",
  },
  columnPublishedBy: {
    defaultMessage: "Published by",
    id: "r8/SYA4y+s",
    description: "History table column header for the member who published a release",
  },
  columnTranslations: {
    defaultMessage: "Translations changed",
    id: "hzcxuNoXI6",
    description: "History table column header for how many translations a release changed",
  },
  columnLocales: {
    defaultMessage: "Locales changed",
    id: "fiw03ICGkV",
    description: "History table column header for how many locales a release changed",
  },
  columnActions: {
    defaultMessage: "Actions",
    id: "qHzEmqCpId",
    description:
      "Screen-reader header of the history table column with the button that opens a release",
  },
  releaseName: {
    defaultMessage: "Release {sequence, number}",
    id: "Q3RcpUGk/b",
    description: "Name of a release, by its number",
  },
  live: {
    defaultMessage: "Live",
    id: "qmSRWYoVVY",
    description: "Badge on the release apps get now",
  },
  failed: {
    defaultMessage: "Failed",
    id: "TbjoVItbLn",
    description: "Badge on a release that did not reach apps",
  },
  notRecorded: {
    defaultMessage: "Not recorded",
    id: "Sjp7205vuS",
    description: "Shown for older releases whose number of changes was not saved",
  },
  localesChanged: {
    defaultMessage: "{changed, number} of {total, number}",
    id: "3V3peJg9rU",
    description: "How many of the locales in a release changed, for example 3 of 6",
  },
  viewChanges: {
    defaultMessage: "View changes",
    id: "8BRM5T//4q",
    description: "Button that opens the comparison of a release with the one before it",
  },
  viewChangesLabel: {
    defaultMessage: "View changes in release {sequence, number}",
    id: "Ii5L7NkqOq",
    description: "Accessible label for the button that opens the comparison of a release",
  },
  historyEmptyTitle: {
    defaultMessage: "No releases yet",
    id: "nkl+kSv4ru",
    description: "Title of the history tab when a distribution was never released",
  },
  historyEmptyDescription: {
    defaultMessage: "Every release of this distribution will be listed here.",
    id: "rQlCBr105h",
    description: "Guidance on the history tab when a distribution was never released",
  },
  filterLabel: {
    defaultMessage: "Filter",
    id: "tAlMfcFb8X",
    description: "Accessible label for the filter menu above the release history or activity",
  },
  publisherFilter: {
    defaultMessage: "Published by",
    id: "CEYVI6RRg8",
    description: "Name of the history filter for the member who published",
  },
  personFilter: {
    defaultMessage: "Person",
    id: "q0tDrHavvM",
    description: "Name of the activity filter for the member who made a change",
  },
  distributionFilter: {
    defaultMessage: "Distribution",
    id: "hA3mo2J/ft",
    description: "Name of the activity filter for one distribution",
  },
  dateFilter: {
    defaultMessage: "Date",
    id: "0lgIvYDzjX",
    description: "Name of the date range filter",
  },
  dateRange: {
    defaultMessage: "Date range",
    id: "WqDBNoAW27",
    description: "Button that opens the date range filter",
  },
  dateFrom: {
    defaultMessage: "From",
    id: "cQxOmzp21z",
    description: "Label for the first day of the date range filter",
  },
  dateTo: {
    defaultMessage: "To",
    id: "YDrIh7dQap",
    description: "Label for the last day of the date range filter",
  },
  dateClear: {
    defaultMessage: "Clear dates",
    id: "eUyvEWDV0Z",
    description: "Button that removes the date range filter",
  },
  dateSince: {
    defaultMessage: "From {from}",
    id: "0qKUyQPkGH",
    description: "Date range filter with only a first day",
  },
  dateUntil: {
    defaultMessage: "Until {to}",
    id: "dEs50L9k0Q",
    description: "Date range filter with only a last day",
  },
  dateBetween: {
    defaultMessage: "{from} – {to}",
    id: "mUUZeGNZZl",
    description: "Date range filter with a first and a last day",
  },
  unknownPerson: {
    defaultMessage: "Unknown member",
    id: "F4dt4cSDVQ",
    description: "Shown when who made a change is not known or their account was deleted",
  },
  unnamedPerson: {
    defaultMessage: "Unnamed member",
    id: "xskyrgV/Ks",
    description: "Shown for a member who has not set a name",
  },
  unknownDistribution: {
    defaultMessage: "Unknown distribution",
    id: "ECPvEqhhYN",
    description: "Shown in the filter when the chosen distribution no longer exists",
  },
  backToHistory: {
    defaultMessage: "{name} / History",
    id: "LkTsne+Ti8",
    description:
      "Button that goes back from a release to the history of the distribution called name",
  },
  publishedByLine: {
    defaultMessage: "Published by {name}",
    id: "iCKr1RdLiO",
    description: "Who published the release being viewed",
  },
  copyManifestUrl: {
    defaultMessage: "Copy manifest URL",
    id: "qUkjFGNBvs",
    description: "Button that copies the public manifest URL of the live release",
  },
  comparedWith: {
    defaultMessage: "Compared with release {sequence, number}",
    id: "SlyxSf9F4s",
    description: "Which release the shown release is compared with",
  },
  comparedWithNothing: {
    defaultMessage: "First release: there is nothing to compare it with, so every string is new.",
    id: "FylLeH7w00",
    description: "Shown instead of the compared release for a first release",
  },
  changeCount: {
    defaultMessage: "{count, plural, one {# change} other {# changes}}",
    id: "HiQIdai253",
    description: "How many strings a release changed, next to the number of locales and files",
  },
  localeCount: {
    defaultMessage: "{count, plural, one {# locale} other {# locales}}",
    id: "vJbRwNsYbn",
    description: "How many locales a release changed, next to other counts",
  },
  fileCount: {
    defaultMessage: "{count, plural, one {# file} other {# files}}",
    id: "q3xeIZFt/Q",
    description: "How many files a release changed, next to other counts",
  },
  formatChanged: {
    defaultMessage: "The file format changed between these two releases.",
    id: "CJ3oAh/zRs",
    description: "Note on a release comparison when the format differs from the previous release",
  },
  filterAll: {
    defaultMessage: "All changes {count, number}",
    id: "Be09HvSmG3",
    description: "Filter on a release comparison that shows every change, with the count",
  },
  filterAdded: {
    defaultMessage: "Added {count, number}",
    id: "JYc7W4F5am",
    description: "Filter on a release comparison that shows added strings, with the count",
  },
  filterUpdated: {
    defaultMessage: "Updated {count, number}",
    id: "R1Ccs4RxPv",
    description: "Filter on a release comparison that shows updated strings, with the count",
  },
  filterRemoved: {
    defaultMessage: "Removed {count, number}",
    id: "X+wBPoYO8Q",
    description: "Filter on a release comparison that shows removed strings, with the count",
  },
  changeFilterLabel: {
    defaultMessage: "Filter by change",
    id: "/acRMh7PE9",
    description: "Accessible label for the change type filter on a release comparison",
  },
  localeFilter: {
    defaultMessage: "Locale",
    id: "cuPp8JIfsl",
    description: "Name of the locale filter on a release comparison",
  },
  fileFilter: {
    defaultMessage: "File",
    id: "iK1xBoM4uL",
    description: "Name of the file filter on a release comparison",
  },
  columnKey: {
    defaultMessage: "Key and locale",
    id: "JRC7Hr6XKm",
    description: "Comparison table column header for the string key and its locale",
  },
  columnBefore: {
    defaultMessage: "Before",
    id: "iABePTgKy2",
    description:
      "Comparison table column header for the previous value when there is no previous release",
  },
  valueRemoved: {
    defaultMessage: "Previous value:",
    id: "VfiHwikzAX",
    description: "Screen-reader text before the old value of a string in a release comparison",
  },
  valueAdded: {
    defaultMessage: "New value:",
    id: "eZwtgRMTvx",
    description: "Screen-reader text before the new value of a string in a release comparison",
  },
  notPublished: {
    defaultMessage: "Not published",
    id: "hxKw5eLDF0",
    description: "Shown in a release comparison when a release does not have the string",
  },
  emptyText: {
    defaultMessage: "Empty",
    id: "NZTI40B38K",
    description: "Shown in a release comparison when the published value is an empty string",
  },
  truncated: {
    defaultMessage:
      "Showing the first {count, plural, one {# change} other {# changes}}. The counts include every change.",
    id: "CqCdl1E7Gx",
    description: "Note when a release comparison has too many changes to list",
  },
  noChangesTitle: {
    defaultMessage: "No strings changed",
    id: "O42sPDNfPI",
    description: "Title when a release has the same strings as the one before it",
  },
  noChangesDescription: {
    defaultMessage: "This release has the same strings as the one before it.",
    id: "aKNuDcvord",
    description: "Description when a release has the same strings as the one before it",
  },
  contentMissingTitle: {
    defaultMessage: "These releases can no longer be compared",
    id: "Fc7pEbwDEG",
    description: "Title when the saved files of a release are missing",
  },
  contentMissingDescription: {
    defaultMessage:
      "The saved files of {releases} are missing. The release details above are still correct.",
    id: "76P3h4ImbM",
    description:
      'Explains which releases have no saved files; releases is a list such as "release 3 and release 4"',
  },
  contentMissingRelease: {
    defaultMessage: "release {sequence, number}",
    id: "GE/btBBT9/",
    description: "A release inside the list of releases whose saved files are missing",
  },
  releaseNotFoundTitle: {
    defaultMessage: "Release not found",
    id: "SI/BGpjpU0",
    description: "Title when a link points to a release that does not exist",
  },
  releaseNotFoundDescription: {
    defaultMessage: "It may belong to another distribution, or it was deleted.",
    id: "DxjeW46tvS",
    description: "Description when a link points to a release that does not exist",
  },
  backToHistoryShort: {
    defaultMessage: "Back to history",
    id: "zMvwdjN+hy",
    description: "Button that returns to the release history",
  },
  categoryLabel: {
    defaultMessage: "Kind of activity",
    id: "3OblIyBnNX",
    description: "Accessible label for the activity category filter",
  },
  categoryAll: {
    defaultMessage: "All activity",
    id: "QHgMhcQnCD",
    description: "Activity filter that shows everything",
  },
  categoryPublishing: {
    defaultMessage: "Publishing",
    id: "mZcR+xFVvX",
    description: "Activity filter that shows releases",
  },
  categoryDistributions: {
    defaultMessage: "Distributions",
    id: "hdYMcqdnVD",
    description: "Activity filter that shows changes to distributions such as moves and settings",
  },
  categoryExperiments: {
    defaultMessage: "Experiments",
    id: "0bu2FhbbCd",
    description: "Activity filter that shows changes to experiments",
  },
  today: {
    defaultMessage: "Today · {date}",
    id: "PIslO3maNA",
    description: "Day heading in the activity feed for the current day",
  },
  yesterday: {
    defaultMessage: "Yesterday · {date}",
    id: "DEy5z0dXes",
    description: "Day heading in the activity feed for the previous day",
  },
  timeZone: {
    defaultMessage: "Times in {timeZone}",
    id: "cBd/lAKhTi",
    description:
      "Which time zone the activity feed uses; timeZone is a name such as Australia/Sydney",
  },
  loadOlder: {
    defaultMessage: "Load older activity",
    id: "dc/5gF3Z26",
    description: "Button that loads the next page of the activity feed",
  },
  loadOlderFailed: {
    defaultMessage: "Could not load older activity.",
    id: "NUARGf0Lls",
    description: "Error when the next page of the activity feed fails to load",
  },
  endOfActivity: {
    defaultMessage: "That is all the activity.",
    id: "NWdMbygrn4",
    description: "Shown at the end of the activity feed",
  },
  activityReleased: {
    defaultMessage: "Release {sequence, number} of {name} was published",
    id: "x0Ylc7UNEr",
    description: "Activity entry for a published release of the distribution called name",
  },
  activityReleaseFailed: {
    defaultMessage: "Release {sequence, number} of {name} failed",
    id: "+tfLmg8N3o",
    description: "Activity entry for a failed release of the distribution called name",
  },
  activityUpdated: {
    defaultMessage: "The settings of {name} were changed",
    id: "oVfE76afJT",
    description: "Activity entry when the settings of the distribution called name were edited",
  },
  translationCount: {
    defaultMessage: "{count, plural, one {# translation changed} other {# translations changed}}",
    id: "9i1N8lBfcA",
    description: "How many translations a release changed, in the activity feed",
  },
  activityMovedFromTo: {
    defaultMessage: "From {from} to {to}",
    id: "eJYq6JCNyg",
    description: "Detail of a move in the activity feed; from and to are destination names",
  },
  activityChangedFields: {
    defaultMessage: "Changed: {fields}",
    id: "ICtJ5HFcZv",
    description: "Detail of a settings change in the activity feed; fields is a list",
  },
  fieldName: {
    defaultMessage: "name",
    id: "hIFU7JIzqu",
    description: "Distribution setting inside a list of changed settings",
  },
  fieldFormat: {
    defaultMessage: "format",
    id: "1VWTkt6Pn1",
    description: "Distribution setting inside a list of changed settings",
  },
  fieldFiles: {
    defaultMessage: "files",
    id: "mfSoo13hcy",
    description: "Distribution setting inside a list of changed settings",
  },
  fieldLocales: {
    defaultMessage: "locales",
    id: "AZTgRh5nGU",
    description: "Distribution setting inside a list of changed settings",
  },
  fieldDestination: {
    defaultMessage: "destination",
    id: "OnZOfzC5C6",
    description: "Distribution setting inside a list of changed settings",
  },
  fieldAvailability: {
    defaultMessage: "language availability",
    id: "sGBCVAhfv1",
    description: "Distribution setting inside a list of changed settings",
  },
  fieldDisplayNames: {
    defaultMessage: "display names",
    id: "Y3mXibDPtk",
    description: "Distribution setting inside a list of changed settings",
  },
  fieldLanguageMapping: {
    defaultMessage: "language mapping",
    id: "8Ey21zBd/8",
    description: "Distribution setting inside a list of changed settings",
  },
  experimentCreated: {
    defaultMessage: "Experiment {name} was created",
    id: "X16LInO/DY",
    description: "Activity entry when a Hyperlab experiment was created",
  },
  experimentUpdated: {
    defaultMessage: "Experiment {name} was updated",
    id: "Q12v60opX7",
    description: "Activity entry when a Hyperlab experiment was edited",
  },
  experimentActivated: {
    defaultMessage: "Experiment {name} was activated",
    id: "fe8InACjVY",
    description: "Activity entry when a Hyperlab experiment became active",
  },
  experimentArchived: {
    defaultMessage: "Experiment {name} was archived",
    id: "y0JmPZHMbi",
    description: "Activity entry when a Hyperlab experiment was archived",
  },
  experimentDrafted: {
    defaultMessage: "Experiment {name} went back to draft",
    id: "Dx+DJYMHj/",
    description: "Activity entry when a Hyperlab experiment was set back to draft",
  },
  partPacks: {
    defaultMessage: "Language packs",
    id: "qRw6Vcnv6A",
    description: "Part of an experiment that was edited, in the activity feed",
  },
  partVariants: {
    defaultMessage: "Variants",
    id: "KLDXpsYP5G",
    description: "Part of an experiment that was edited, in the activity feed",
  },
  partTraffic: {
    defaultMessage: "Traffic",
    id: "a9Y8jAnClX",
    description: "Part of an experiment that was edited, in the activity feed",
  },
  partFlags: {
    defaultMessage: "Flags",
    id: "QbRop+k2Nb",
    description: "Part of an experiment that was edited, in the activity feed",
  },
});
