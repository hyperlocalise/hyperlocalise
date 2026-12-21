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

export const releaseReviewDialogMessages = defineMessages({
  openReview: {
    defaultMessage: "Review and release",
    id: "6Cy68wX+wF",
    description: "Button that opens the side-by-side review of a CDN distribution's next release",
  },
  openReviewReadOnly: {
    defaultMessage: "Review changes",
    id: "bPAv6mHpLY",
    description:
      "Button that opens the side-by-side review of a CDN distribution's next release, for members who can't release",
  },
  title: {
    defaultMessage: "Review release of {name}",
    id: "bGGvLBirpU",
    description:
      "Title of the dialog that compares a CDN distribution's next release with the live one",
  },
  comparedWithLive: {
    defaultMessage: "Compared with release #{sequence}, published {releasedAt}.",
    id: "WAF/JYU82c",
    description: "Says which live release the proposed release is compared with",
  },
  firstRelease: {
    defaultMessage: "First release: nothing is live yet, so every string is new.",
    id: "J09p0QT+w2",
    description: "Shown when a CDN distribution has never been released",
  },
  loading: {
    defaultMessage: "Comparing with the live release…",
    id: "68Tqkk45l2",
    description: "Shown while the release review loads",
  },
  loadFailed: {
    defaultMessage: "Could not load the release review.",
    id: "n2axIUHVLB",
    description: "Error when the release review cannot load",
  },
  retry: {
    defaultMessage: "Try again",
    id: "R8YCx0hV5z",
    description: "Button that reloads the release review",
  },
  summaryLabel: {
    defaultMessage: "Release summary",
    id: "mFW5W0j2bN",
    description: "Accessible name of the release summary counts",
  },
  summaryPublishes: {
    defaultMessage: "Publishes {strings} in {files}",
    id: "0xiyp/4wD0",
    description:
      "Total strings and files the release publishes, regardless of filters. {strings} and {files} are counts such as '12 strings' and '2 files'",
  },
  summaryStrings: {
    defaultMessage: "{count, plural, one {# string} other {# strings}}",
    id: "Y56fmIlhLV",
    description: "Number of strings a release publishes",
  },
  summaryFiles: {
    defaultMessage: "{count, plural, one {# file} other {# files}}",
    id: "MVMHDV9CPt",
    description: "Number of files a release publishes",
  },
  summaryAdded: {
    defaultMessage: "{count, plural, one {# added} other {# added}}",
    id: "Lko3zPo3fx",
    description: "Count of strings the release adds",
  },
  summaryUpdated: {
    defaultMessage: "{count, plural, one {# updated} other {# updated}}",
    id: "55+R74wVXL",
    description: "Count of strings the release changes",
  },
  summaryRemoved: {
    defaultMessage: "{count, plural, one {# removed} other {# removed}}",
    id: "INnUMPJFQd",
    description: "Count of live strings the release removes",
  },
  summaryLostApproval: {
    defaultMessage: "{count, plural, one {# lost approval} other {# lost approval}}",
    id: "ay4NORpoEm",
    description: "Count of live strings removed because their translation is no longer approved",
  },
  summaryExcluded: {
    defaultMessage: "{count, plural, one {# never published} other {# never published}}",
    id: "jTp9H3zcps",
    description: "Count of strings that are not approved and have never been live",
  },
  blockedNoSelection: {
    defaultMessage: "Select at least one file and one locale in settings before releasing.",
    id: "o+f8emYVHu",
    description: "Why a release cannot be published: no files or locales selected",
  },
  blockedNoChanges: {
    defaultMessage: "Nothing to release: apps already have this content.",
    id: "Qgnssg6zrD",
    description: "Why a release cannot be published: it matches the live release",
  },
  blockedEmpty: {
    defaultMessage:
      "Nothing in this release is approved yet. Approve translations before releasing, so apps don't get empty files.",
    id: "aAQ/X6+obb",
    description: "Why a release cannot be published: every file would be empty",
  },
  blockedTitle: {
    defaultMessage: "Can't release yet",
    id: "Sws9syzzaM",
    description: "Title of the alert explaining why a release is blocked",
  },
  emptiedTitle: {
    defaultMessage: "Apps will lose every string in {locales}",
    id: "7D2FcZavTx",
    description: "Warning title: the release empties locales that have strings live",
  },
  emptiedDescription: {
    defaultMessage:
      "These locales have strings live but nothing approved in this release, so they would ship empty files.",
    id: "difunvh4QI",
    description: "Explains what emptied locales mean",
  },
  emptiedAcknowledge: {
    defaultMessage: "Release them empty",
    id: "WE+2i4GNrt",
    description: "Checkbox confirming the release may ship empty files for locales that are live",
  },
  emptyLocalesNote: {
    defaultMessage: "No approved strings yet in {locales}: apps get empty files for them.",
    id: "PAJVUyB10W",
    description: "Note listing locales that ship empty files but were not live before",
  },
  experimentsTitle: {
    defaultMessage: "Running experiments use this distribution",
    id: "91RBX8A8t0",
    description: "Title of the alert listing running experiments that serve this distribution",
  },
  experimentsDescription: {
    defaultMessage:
      "Releasing changes what visitors in these variants see: {variants}. Results from before and after the release mix.",
    id: "f03n9vIcT6",
    description: "Explains the impact of a release on running experiments",
  },
  experimentVariant: {
    defaultMessage: "{experiment} ({variant})",
    id: "+Zv+/Pk3vp",
    description: "An experiment and the variant bound to this distribution",
  },
  localeFilterLabel: {
    defaultMessage: "Locale",
    id: "q8mHX4rz+Q",
    description: "Label of the locale filter in the release review",
  },
  allLocales: {
    defaultMessage: "All locales",
    id: "Aflgg631Ow",
    description: "Locale filter option that shows every locale",
  },
  localeOption: {
    defaultMessage: "{locale} · {count, plural, one {# change} other {# changes}}",
    id: "Y6OxNh9Ah1",
    description: "Locale filter option with its change count",
  },
  sourceLocale: {
    defaultMessage: "{locale} (source)",
    id: "nBgyPdS/4A",
    description: "The project's source locale in the locale filter",
  },
  changeFilterLabel: {
    defaultMessage: "Show",
    id: "bKEW3VloLq",
    description: "Accessible name of the change type filter",
  },
  filterAll: {
    defaultMessage: "All changes",
    id: "rEQrZQE+HW",
    description: "Change filter: every change",
  },
  filterAdded: {
    defaultMessage: "Added",
    id: "uN4M5RZLV0",
    description: "Change filter: added strings",
  },
  filterUpdated: {
    defaultMessage: "Updated",
    id: "jnoZGOZNFe",
    description: "Change filter: changed strings",
  },
  filterRemoved: {
    defaultMessage: "Removed",
    id: "e0I7alN0aE",
    description: "Change filter: removed strings",
  },
  filterExcluded: {
    defaultMessage: "Never published",
    id: "ekFle+kWMP",
    description: "Change filter: strings left out that have never been live",
  },
  searchLabel: {
    defaultMessage: "Search keys and text",
    id: "uouYWKE3ZC",
    description: "Accessible name of the release review search field",
  },
  searchPlaceholder: {
    defaultMessage: "Search keys and text",
    id: "r23gxqRZv5",
    description: "Placeholder of the release review search field",
  },
  noMatches: {
    defaultMessage: "No changes match these filters.",
    id: "/M8n76MvyG",
    description: "Shown when the filters hide every change",
  },
  clearFilters: {
    defaultMessage: "Clear filters",
    id: "ob8jdWFSOD",
    description: "Button that clears the release review filters",
  },
  truncated: {
    defaultMessage: "Showing the first {count, number} changes. The summary counts every change.",
    id: "oraVydsz2U",
    description: "Shown when the review lists only part of the changes",
  },
  fileRemoved: {
    defaultMessage: "No longer in this distribution",
    id: "VUSYrBHZfd",
    description: "Badge on a live file the distribution no longer selects",
  },
  columnLive: {
    defaultMessage: "Live",
    id: "TA27yrYqAF",
    description: "Heading of the column with the text apps have now",
  },
  columnProposed: {
    defaultMessage: "This release",
    id: "egVoc5SNP1",
    description: "Heading of the column with the text the release publishes",
  },
  badgeAdded: {
    defaultMessage: "Added",
    id: "S9EGVuA8GJ",
    description: "Badge on a string the release adds",
  },
  badgeUpdated: {
    defaultMessage: "Updated",
    id: "Zso+KInEDG",
    description: "Badge on a string the release changes",
  },
  badgeRemoved: {
    defaultMessage: "Removed",
    id: "ZplAySmpsW",
    description: "Badge on a live string the release removes",
  },
  badgeExcluded: {
    defaultMessage: "Not published",
    id: "lz0PgDzRXA",
    description: "Badge on a string the release leaves out that has never been live",
  },
  reasonLostApproval: {
    defaultMessage: "Lost approval",
    id: "vU254UQJO9",
    description: "Why a live string is removed: its translation is no longer approved",
  },
  reasonKeyRemoved: {
    defaultMessage: "Key deleted or hidden",
    id: "vXzOyAt/k0",
    description: "Why a live string is removed: the key is gone from the source file",
  },
  reasonFileRemoved: {
    defaultMessage: "File removed from distribution",
    id: "Vo+Chl5c1Y",
    description: "Why a live string is removed: its file is no longer selected",
  },
  reasonLocaleRemoved: {
    defaultMessage: "Locale removed from distribution",
    id: "22JSWXmNNl",
    description: "Why a live string is removed: its locale is no longer selected",
  },
  reasonUntranslated: {
    defaultMessage: "Not translated",
    id: "k/mnFyw214",
    description: "Why a string is left out: it has no translation",
  },
  reasonNotApproved: {
    defaultMessage: "Not approved",
    id: "4GM8RBZR68",
    description: "Why a string is left out: its translation is not approved",
  },
  reasonSourceOutdated: {
    defaultMessage: "Source changed, needs review",
    id: "ATtxmqu8SF",
    description: "Why a string is left out: its source changed since approval",
  },
  whitespaceOnly: {
    defaultMessage: "Whitespace only",
    id: "F4vmF/nOXR",
    description: "Badge on a change that only moves leading or trailing spaces or line breaks",
  },
  emptyValue: {
    defaultMessage: "Not in this version",
    id: "9W/3j9RPbZ",
    description: "Placeholder for a side of the comparison that has no text",
  },
  openInEditor: {
    defaultMessage: "Open {key} in the Content Editor",
    id: "hTe75hM8w4",
    description: "Accessible name of the link that opens a string in the Content Editor",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "LpAevTMzPS",
    description: "Button that closes the release review",
  },
  publish: {
    defaultMessage: "Publish {count, plural, one {# string} other {# strings}}",
    id: "1Wh8m5H9a+",
    description: "Button that publishes the reviewed release, with the total string count",
  },
  staleToast: {
    defaultMessage: "The content changed while you were reviewing. Check the updated comparison.",
    id: "enXo+u9Pag",
    description: "Toast when the release changed after the review loaded",
  },
});
