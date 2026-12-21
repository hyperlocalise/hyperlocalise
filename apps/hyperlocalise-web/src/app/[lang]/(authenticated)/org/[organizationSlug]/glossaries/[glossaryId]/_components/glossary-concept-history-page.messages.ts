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

export const glossaryConceptHistoryMessages = defineMessages({
  back: {
    defaultMessage: "Back to concept",
    id: "jEOEOLKA4l",
    description: "Link from a concept history page back to the concept",
  },
  title: {
    defaultMessage: "History of “{term}”",
    id: "XR9iX8rWFp",
    description: "Heading of a concept history page",
  },
  titleFallback: {
    defaultMessage: "Concept history",
    id: "Ot2k0nnx2C",
    description: "Heading of a concept history page before the concept has loaded",
  },
  compare: {
    defaultMessage: "Compare versions",
    id: "Pq1MWYktkD",
    description: "Button that opens a side-by-side comparison of two versions of a concept",
  },
  filterLabel: {
    defaultMessage: "Kind of change",
    id: "rh3UU1i+Ac",
    description: "Accessible label of the concept history filter by kind of change",
  },
  filterAll: {
    defaultMessage: "All changes",
    id: "Si/zjmIbDi",
    description: "Concept history filter option",
  },
  filterTerms: {
    defaultMessage: "Terms",
    id: "fK7iVuKWf2",
    description: "Concept history filter option",
  },
  filterStatus: {
    defaultMessage: "Status and review",
    id: "Ufqa8youEv",
    description: "Concept history filter option",
  },
  filterFields: {
    defaultMessage: "Concept fields",
    id: "u3LNxTePyE",
    description: "Concept history filter option",
  },
  languageLabel: {
    defaultMessage: "Language",
    id: "6dE1eyHL1d",
    description: "Accessible label of the concept history filter by language",
  },
  allLanguages: {
    defaultMessage: "All languages",
    id: "EYgnKR+tk4",
    description: "Concept history filter option: changes in every language",
  },
  restore: {
    defaultMessage: "Restore",
    id: "FDQejZeRq/",
    description: "Button that puts back the values from before a change",
  },
  restoreLabel: {
    defaultMessage: "Restore the version before: {summary}",
    id: "0CRx2JWi42",
    description: "Accessible label of the Restore button on one history entry",
  },
  restored: {
    defaultMessage: "The earlier values are back",
    id: "ECFdo+OgIj",
    description: "Toast after a change in the concept history was undone",
  },
  restoreFailed: {
    defaultMessage: "Unable to restore this version",
    id: "dJWQUP8rtQ",
    description: "Toast when a change in the concept history could not be undone",
  },
  showMore: {
    defaultMessage: "{count, plural, one {Show # more change} other {Show # more changes}}",
    id: "Vq9NuW2qUZ",
    description: "Button that shows the hidden entries in a long run of similar history entries",
  },
  empty: {
    defaultMessage: "No changes yet",
    id: "GqMp1Ysd9y",
    description: "Empty state of a concept history page",
  },
  noMatches: {
    defaultMessage: "No changes match these filters",
    id: "jfVS4cuHVP",
    description: "Empty state when concept history filters match nothing",
  },
  compareDescription: {
    defaultMessage: "Pick two versions to see what is different.",
    id: "59G8lFZyX0",
    description: "Description of the version comparison dialog",
  },
  olderVersion: {
    defaultMessage: "Earlier version",
    id: "f91q/oOggp",
    description: "Label of the older version picker in the comparison",
  },
  newerVersion: {
    defaultMessage: "Later version",
    id: "Nxwcs7G1y3",
    description: "Label of the newer version picker in the comparison",
  },
  versionOption: {
    defaultMessage: "{date} · {actor}",
    id: "/MCWxNFg8i",
    description: "One version in the comparison pickers: when and who",
  },
  fieldColumn: {
    defaultMessage: "Field",
    id: "MPXHDw5s0N",
    description: "Comparison table column with the field or language",
  },
  compareFailed: {
    defaultMessage: "Unable to load these versions",
    id: "GblR8eUL7j",
    description: "Error when the versions to compare could not be loaded",
  },
  compareSame: {
    defaultMessage: "These two versions are the same.",
    id: "rPd+UqpB0V",
    description: "Shown when the compared versions have no differences",
  },
  compareChanged: {
    defaultMessage: "Changed",
    id: "Vpxq8fiizt",
    description: "Accessible label of a comparison row whose values differ",
  },
  loadMore: {
    defaultMessage: "Load earlier changes",
    id: "w/5Jip1Ytz",
    description: "Button that loads older entries of a concept history",
  },
});
