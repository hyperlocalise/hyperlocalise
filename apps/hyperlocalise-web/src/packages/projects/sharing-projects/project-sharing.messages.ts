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
  owningTeamLanguagesSaveFailed: {
    defaultMessage: "Couldn't save the owning team's languages.",
    id: "t/eHY/AtVQ",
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
    defaultMessage: "Couldn't load everyone with access.",
    id: "ZlPf1uETB+",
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
    defaultMessage: "Couldn't load who has access.",
    id: "9Bq1IduK8q",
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
  removeFailed: {
    defaultMessage: "Couldn't remove access.",
    id: "KTx6AdIcoS",
    description: "Error removing a grant",
  },
  saveFailed: {
    defaultMessage: "Couldn't save access.",
    id: "d2qqdHqYv/",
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
  choosePrincipal: {
    defaultMessage: "Choose a team or a person",
    id: "FfoAfxWjIz",
    description: "Shown while nobody is chosen to share a project with, and in the search field",
  },
  principalMissing: {
    defaultMessage: "Choose who to share the project with.",
    id: "TVG5Ww1ZX0",
    description: "Error when sharing a project without choosing a team or a person",
  },
  nobodyToShareWith: {
    defaultMessage: "Everyone has access already.",
    id: "gtWJq1UO+9",
    description: "Shown when there is no team or person left to share a project with",
  },
  teamsHeading: {
    defaultMessage: "Teams",
    id: "mb9ToTRQqs",
    description: "Heading over the teams to share a project with. The people are under People",
  },
  allLanguagesNote: {
    defaultMessage: "All languages, including ones added later",
    id: "zP0UHE1XDg",
    description: "Shown while no language is chosen, so a team or person works on all of them",
  },
  languageCount: {
    defaultMessage: "{count, plural, one {# language} other {# languages}}",
    id: "JAZIebc4qO",
    description: "How many languages the owning team works on",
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
  removedEffect: {
    defaultMessage: "No longer sees this project, unless their team owns it.",
    id: "rUPZ9OeT+W",
    description:
      "Shown under a team or person after their access to the project was removed, beside an Undo button",
  },
  undoRemove: {
    defaultMessage: "Undo removing {name}",
    id: "/8ymaaTlYn",
    description: "Name for screen readers of the Undo button after someone's access was removed",
  },
  restoreFailed: {
    defaultMessage: "Couldn't give access back",
    id: "8RSxdjO73E",
    description: "Title of the failure when undoing the removal of someone's access",
  },
  removeOwnTitle: {
    defaultMessage: "Remove your own access?",
    id: "iCBAN2Qbrc",
    description: "Question before people remove their own access to a project",
  },
  removeOwnDescription: {
    defaultMessage:
      "You no longer see this project, unless your team owns it or you manage the workspace.",
    id: "iKw1IJq7NE",
    description: "What happens when people remove their own access to a project",
  },
  removeOwnWarning: {
    defaultMessage: "You can't give yourself access again. Someone else has to.",
    id: "YWH60ALBOb",
    description: "Warning before people remove their own access to a project",
  },
  removeOwnConfirm: {
    defaultMessage: "Remove my access",
    id: "w6zMvvsTK6",
    description: "Button that removes people's own access to a project",
  },
});
