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

export const glossarySettingsTabMessages = defineMessages({
  tab: {
    defaultMessage: "Settings",
    id: "wPEU0pa5ZQ",
    description: "Glossary detail tab with the glossary settings",
  },
  matchingTitle: {
    defaultMessage: "Matching for new terms",
    id: "UsfMzx7uV7",
    description: "Settings section heading",
  },
  matchingDescription: {
    defaultMessage:
      "New terms start with these settings. You can change them for each term in the concept editor.",
    id: "3bzee518TV",
    description: "Settings section description",
  },
  wordForms: {
    defaultMessage: "Include word forms",
    id: "aGCbp33Dck",
    description: "Setting: a term also matches its other forms",
  },
  wordFormsHelp: {
    defaultMessage: "“Label” also matches “labels” and “labeled”.",
    id: "8powbhqFri",
    description: "Help for the word forms setting",
  },
  caseSensitive: {
    defaultMessage: "Case-sensitive",
    id: "+GqI7Tjs2F",
    description: "Setting: a term matches only with the same capital letters",
  },
  caseSensitiveHelp: {
    defaultMessage: "“Label” does not match “label”.",
    id: "Ewj4AdgA48",
    description: "Help for the case-sensitive setting",
  },
  requiredTitle: {
    defaultMessage: "Required languages",
    id: "5yhc3jDIkp",
    description: "Settings section heading",
  },
  requiredDescription: {
    defaultMessage: "Every concept should have a preferred term in these languages.",
    id: "YYtpxufQZG",
    description: "Settings section description",
  },
  requiredEmpty: {
    defaultMessage: "No required languages",
    id: "C1Jb4CFIES",
    description: "Shown when no language is required",
  },
  addLanguage: {
    defaultMessage: "Add language",
    id: "bB2SOd9+aY",
    description: "Button that adds a required language",
  },
  searchLanguages: {
    defaultMessage: "Search languages",
    id: "U9o0IwQVEp",
    description: "Placeholder of the required language search",
  },
  noLanguages: {
    defaultMessage: "No languages found.",
    id: "ir9u3xbcaB",
    description: "Shown when the language search finds nothing",
  },
  removeLanguage: {
    defaultMessage: "Remove {language}",
    id: "Q7ovsUAcyV",
    description: "Accessible label of the button that removes a required language",
  },
  missing: {
    defaultMessage:
      "{count, plural, one {# concept is missing a required language} other {# concepts are missing a required language}}",
    id: "GDiMAPowtE",
    description: "Warning in the settings of a glossary",
  },
  proposalsTitle: {
    defaultMessage: "Proposals",
    id: "XTUE5hVAe0",
    description: "Settings section heading",
  },
  allowProposals: {
    defaultMessage: "Let contributors propose terms",
    id: "BjLGxz7aGd",
    description: "Setting: contributors may send terms for review",
  },
  allowProposalsHelp: {
    defaultMessage: "A glossary manager approves each term before it is used.",
    id: "euxt47Gu0G",
    description: "Help for the proposals setting",
  },
  priorityTitle: {
    defaultMessage: "Priority in projects",
    id: "43gA2/OpDe",
    description: "Settings section heading",
  },
  priorityDescription: {
    defaultMessage:
      "When two glossaries in a project have the same term, the one higher in the order wins.",
    id: "KNOgDMwpEu",
    description: "Settings section description",
  },
  saved: {
    defaultMessage: "Settings saved",
    id: "s4IfHydK8L",
    description: "Toast after a glossary setting was saved",
  },
  saveFailed: {
    defaultMessage: "Unable to save the settings",
    id: "aFaTH/vPRE",
    description: "Toast when a glossary setting could not be saved",
  },
  readOnly: {
    defaultMessage: "Only glossary managers can change these settings.",
    id: "YxE30eVXRs",
    description: "Shown to people who can only read the settings",
  },
});
