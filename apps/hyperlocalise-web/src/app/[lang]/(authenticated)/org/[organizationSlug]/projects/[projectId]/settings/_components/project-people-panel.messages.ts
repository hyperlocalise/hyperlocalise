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
"use client";

import { defineMessages } from "react-intl";

export const projectPeoplePanelMessages = defineMessages({
  title: {
    defaultMessage: "People",
    id: "AJI6xGYqsA",
    description: "Project settings People section title",
  },
  description: {
    defaultMessage:
      "The owning team works on the whole project. Share it with other teams or people for some languages, with a role that can only lower what their workspace role allows.",
    id: "uFCRM6KHca",
    description: "Project settings People section description",
  },
  owningTeamLabel: {
    defaultMessage: "Owning team",
    id: "rjVZLrU4lB",
    description: "Label for the team that owns the project",
  },
  owningTeamHint: {
    defaultMessage:
      "Everyone in this team works with their workspace role, in the languages you pick. Leave it on All languages to include ones added later.",
    id: "LPyLdmRc1a",
    description: "Hint under the owning team and its languages",
  },
  owningTeamLanguagesLabel: {
    defaultMessage: "Owning team languages",
    id: "iVMmB2EIpu",
    description:
      "Accessible label of the control that picks the languages the owning team works on",
  },
  changeLanguages: {
    defaultMessage: "Change",
    id: "mH0IeLfRbp",
    description: "Button that opens the dialog to pick the owning team's languages",
  },
  owningTeamLanguagesTitle: {
    defaultMessage: "Owning team languages",
    id: "doTgWG2oYz",
    description: "Title of the dialog that picks the languages the owning team works on",
  },
  owningTeamLanguagesDescription: {
    defaultMessage:
      "{team} reads, translates and reviews only these languages. They can still change the project's files, jobs and settings if their workspace role allows it.",
    id: "l4STwhw9iJ",
    description: "Description of the dialog that limits the owning team to some languages",
  },
  owningTeamLanguagesSaved: {
    defaultMessage: "Owning team languages saved",
    id: "OiacPJCkyo",
    description: "Toast after saving the owning team's languages",
  },
  owningTeamLanguagesSaveFailed: {
    defaultMessage: "Could not save the owning team's languages.",
    id: "SFbs3D5J8K",
    description: "Error when saving the owning team's languages fails",
  },
  everyoneTitle: {
    defaultMessage: "Everyone with access",
    id: "Fwgc95V4y9",
    description: "Heading of the list of everyone who can see the project",
  },
  everyoneDescription: {
    defaultMessage:
      "Admins and localization managers see every project. Everyone else needs the owning team or a share.",
    id: "7g/pTG/K/Q",
    description: "Explains who can see a project, above the list of everyone with access",
  },
  everyoneCount: {
    defaultMessage: "{count, plural, one {# person} other {# people}}",
    id: "8IcYlFfpdT",
    description: "How many people can see the project",
  },
  columnPerson: {
    defaultMessage: "Person",
    id: "tbFXwotgbB",
    description: "Column header for the person in the list of everyone with access",
  },
  columnAccessThrough: {
    defaultMessage: "Access through",
    id: "WZmBvd4e7i",
    description: "Column header for how someone reaches the project",
  },
  columnLanguages: {
    defaultMessage: "Languages",
    id: "XRo6wUCEwK",
    description: "Column header for the languages someone works on in the project",
  },
  accessPeopleLoadFailed: {
    defaultMessage: "Could not load everyone with access.",
    id: "hcipgNeIWb",
    description: "Error when the list of everyone with access cannot be loaded",
  },
  sharedWithLabel: {
    defaultMessage: "Shared with",
    id: "qwtE7VqLlY",
    description: "Heading for the list of project access grants",
  },
  empty: {
    defaultMessage: "Not shared beyond the owning team.",
    id: "ofu/bfVYHK",
    description: "Empty state for project access grants",
  },
  share: {
    defaultMessage: "Share project",
    id: "g7BcvVN+bZ",
    description: "Button to add a project access grant",
  },
  loadFailed: {
    defaultMessage: "Could not load who has access.",
    id: "ZiQG60+7ow",
    description: "Error loading project access grants",
  },
  notManager: {
    defaultMessage:
      "Only admins, localization managers, and managers of the owning team can change who has access.",
    id: "MnKPIBoR66",
    description: "Shown when the viewer cannot manage project access",
  },
  allLanguages: {
    defaultMessage: "All languages",
    id: "dW6EpKwwdg",
    description: "Grant covers every project language",
  },
  teamBadge: {
    defaultMessage: "Team",
    id: "Cx3xOTkymA",
    description: "Badge for a team grant",
  },
  personBadge: {
    defaultMessage: "Person",
    id: "EXgA9eeaKG",
    description: "Badge for a person grant",
  },
  edit: {
    defaultMessage: "Edit",
    id: "Byg1N8lWxX",
    description: "Edit grant button",
  },
  remove: {
    defaultMessage: "Remove",
    id: "gYYIf4WakI",
    description: "Remove grant button",
  },
  removeTitle: {
    defaultMessage: "Remove access?",
    id: "8KQdzOyQ3b",
    description: "Remove grant confirmation title",
  },
  removeDescription: {
    defaultMessage: "{name} will no longer see this project, unless their team owns it.",
    id: "D5fF6kcZjg",
    description: "Remove grant confirmation description",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "qz9XeGmw0N",
    description: "Cancel button",
  },
  removed: {
    defaultMessage: "Access removed",
    id: "hM8Whu7T/h",
    description: "Toast after removing a grant",
  },
  removeFailed: {
    defaultMessage: "Could not remove access.",
    id: "0JwMm9z5Xu",
    description: "Error removing a grant",
  },
  saved: {
    defaultMessage: "Access saved",
    id: "UJICuo8Z1/",
    description: "Toast after saving a grant",
  },
  saveFailed: {
    defaultMessage: "Could not save access.",
    id: "0OgCZMd8r/",
    description: "Error saving a grant",
  },
  dialogTitleCreate: {
    defaultMessage: "Share project",
    id: "HnA3yDs6nZ",
    description: "Dialog title when adding a grant",
  },
  dialogTitleEdit: {
    defaultMessage: "Edit access",
    id: "l3xY2NaITF",
    description: "Dialog title when editing a grant",
  },
  dialogDescription: {
    defaultMessage: "Pick who, their role on this project, and the languages they work on.",
    id: "+i54uQYIk4",
    description: "Grant dialog description",
  },
  principalKindLabel: {
    defaultMessage: "Share with",
    id: "B8UieV2icn",
    description: "Label for team or person choice",
  },
  principalTeam: {
    defaultMessage: "A team",
    id: "HkWCFt44Y1",
    description: "Choice: share with a team",
  },
  principalPerson: {
    defaultMessage: "A person",
    id: "tEPS75ibUx",
    description: "Choice: share with a person",
  },
  teamLabel: {
    defaultMessage: "Team",
    id: "yHGK9U2Fsk",
    description: "Team select label",
  },
  personLabel: {
    defaultMessage: "Person",
    id: "wEdpL2pbCG",
    description: "Person select label",
  },
  selectPlaceholder: {
    defaultMessage: "Choose…",
    id: "OhuyLfINMz",
    description: "Select placeholder",
  },
  roleLabel: {
    defaultMessage: "Role on this project",
    id: "FWhZdgATfa",
    description: "Grant role select label",
  },
  roleHint: {
    defaultMessage:
      "Their workspace role still applies: a translator shared as a reviewer cannot approve.",
    id: "Ox3jQnBJvI",
    description: "Hint under the grant role select",
  },
  languagesLabel: {
    defaultMessage: "Languages",
    id: "M5uAv1LKH7",
    description: "Grant languages field label",
  },
  languagesHint: {
    defaultMessage: "Leave all unticked for every language, including ones added later.",
    id: "gtAwiMugZi",
    description: "Hint under grant languages",
  },
  save: {
    defaultMessage: "Save",
    id: "zZIWeNHkBv",
    description: "Save grant button",
  },
  roleViewer: {
    defaultMessage: "Viewer",
    id: "ayfn8egIWN",
    description: "Grant role viewer",
  },
  roleTranslator: {
    defaultMessage: "Translator",
    id: "P49IPz6KqS",
    description: "Grant role translator",
  },
  roleReviewer: {
    defaultMessage: "Reviewer",
    id: "djB6a5xdYK",
    description: "Grant role reviewer",
  },
  roleManager: {
    defaultMessage: "Manager",
    id: "UBZciCxCWY",
    description: "Grant role manager",
  },
  roleViewerDescription: {
    defaultMessage: "Sees the project and its strings.",
    id: "wkszhCK+cz",
    description: "Grant role viewer description",
  },
  roleTranslatorDescription: {
    defaultMessage: "Translates in their languages.",
    id: "ziQlX3RedO",
    description: "Grant role translator description",
  },
  roleReviewerDescription: {
    defaultMessage: "Translates and approves in their languages.",
    id: "Kb4T3HuWHM",
    description: "Grant role reviewer description",
  },
  roleManagerDescription: {
    defaultMessage: "Also changes the project's files, jobs and settings.",
    id: "hZxNUdCgFB",
    description: "Grant role manager description",
  },
});
