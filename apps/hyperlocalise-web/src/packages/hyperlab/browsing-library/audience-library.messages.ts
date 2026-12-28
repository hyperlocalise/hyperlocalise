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

export const audienceLibraryMessages = defineMessages({
  tableLabel: {
    defaultMessage: "Audiences",
    id: "7aXR5GE17f",
    description: "Names the list of audiences for screen readers",
  },
  actionsColumn: {
    defaultMessage: "Actions",
    id: "EWDNm0y6Mp",
    description: "Hidden heading of the Hyperlab table column that holds the row actions",
  },
  audiencesEmptyTitle: {
    defaultMessage: "No audiences yet",
    id: "JL3JSNfNKu",
    description: "Empty state title for the audiences list",
  },
  audiencesEmpty: {
    defaultMessage: "Create a group, then reuse it on any experiment.",
    id: "ti9NrEzw0g",
    description: "Empty state for the audiences list",
  },
  searchAudiences: {
    defaultMessage: "Search audiences",
    id: "6H2xSJUVPo",
    description: "Search field of the audience library",
  },
  columnAudience: {
    defaultMessage: "Audience",
    id: "4lds4q0Az+",
    description: "Audience library column",
  },
  columnRules: {
    defaultMessage: "Rules",
    id: "w0M0FGfm7+",
    description: "Audience library column for who matches",
  },
  columnUsedBy: {
    defaultMessage: "Used by",
    id: "T/uYEge+vn",
    description: "Audience library column for the experiments that use it",
  },
  columnUpdated: {
    defaultMessage: "Last updated",
    id: "IYpwwMUbAR",
    description: "Hyperlab library column",
  },
  rulesAll: {
    defaultMessage: "{count, plural, one {# rule} other {# rules}} · Match all",
    id: "jJptCh29k6",
    description: "Number of rules of an audience that must all match",
  },
  rulesAny: {
    defaultMessage: "{count, plural, one {# rule} other {# rules}} · Match any",
    id: "P6oAaSbTRH",
    description: "Number of rules of an audience of which one must match",
  },
  rulesOne: {
    defaultMessage: "{count, plural, one {# rule} other {# rules}}",
    id: "XGhO3+fRXB",
    description: "Number of rules of an audience",
  },
  usedByExperiments: {
    defaultMessage: "{count, plural, one {# experiment} other {# experiments}}",
    id: "j1xZYCT3xV",
    description: "Number of experiments that use a shared item",
  },
  usedByProjects: {
    defaultMessage: "{count, plural, one {# project} other {# projects}}",
    id: "UEiURABsGj",
    description: "Number of projects whose experiments use a shared item",
  },
  usedByHidden: {
    defaultMessage: "Includes projects you cannot open",
    id: "ErKwW4NrUe",
    description: "Shown when projects the member has no access to use a shared item",
  },
  usedByNoProject: {
    defaultMessage: "No project linked",
    id: "KovaOjeeNp",
    description: "Shown when the experiments that use a shared item belong to no project",
  },
  unused: {
    defaultMessage: "Unused",
    id: "ZWhliAwTkR",
    description: "Shown for a shared audience that no experiment uses",
  },
  audienceCount: {
    defaultMessage: "{count, plural, one {# audience} other {# audiences}}",
    id: "5Q1yvjJHBC",
    description: "Number of audiences in the library",
  },
  audienceNote: {
    defaultMessage: "Editing a shared audience changes targeting in every experiment that uses it.",
    id: "YxCP/IAiuh",
    description: "Note below the audience library",
  },
});
