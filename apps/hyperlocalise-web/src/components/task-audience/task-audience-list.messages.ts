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

export const taskAudienceListMessages = defineMessages({
  name: {
    defaultMessage: "People and teams",
    id: "A8iO8AkK4E",
    description: "Names the list of people and teams who may do a task",
  },
  add: {
    defaultMessage: "Add person or team",
    id: "KOaX8bJt+m",
    description: "Button that opens a list of people and teams to add to those who may do a task",
  },
  search: {
    defaultMessage: "Search people and teams",
    id: "HzBs5qjg6k",
    description: "Placeholder of the search field in the list of people and teams to add to a task",
  },
  people: {
    defaultMessage: "People",
    id: "jv0RCHEaE5",
    description: "Heading over the people in the list of people and teams to add to a task",
  },
  teams: {
    defaultMessage: "Teams",
    id: "wDuqZXu8rx",
    description: "Heading over the teams in the list of people and teams to add to a task",
  },
  nobody: {
    defaultMessage: "No people or teams in this workspace yet",
    id: "91KZD17O8Z",
    description: "Shown in the list of people and teams to add to a task when it is empty",
  },
  remove: {
    defaultMessage: "Remove {name}",
    id: "dAtxBYC0uh",
    description: "Accessible label of the button that takes a person or team off a task",
  },
  personLeft: {
    defaultMessage: "Someone who left the workspace",
    id: "zqq7xaR3Wb",
    description: "In place of a name: a person who may do a task but is no longer a member",
  },
  teamDeleted: {
    defaultMessage: "A deleted team",
    id: "OiLQQIrnXP",
    description: "In place of a name: a team that may do a task but no longer exists",
  },
  roles: {
    defaultMessage: "Roles for {name}",
    id: "x1P6/5cLDm",
    description:
      "Accessible name of the menu that narrows a person or team on a task to some workspace roles",
  },
  anyRole: {
    defaultMessage: "Any role",
    id: "b74U4Kg8QY",
    description: "Value of the roles menu when a person or team on a task is not narrowed to roles",
  },
  roleAdmin: {
    defaultMessage: "Admin",
    id: "agksaK32yV",
    description: "Workspace role in the menu that narrows who may do a task",
  },
  roleLocalizationManager: {
    defaultMessage: "Localization manager",
    id: "rp0q4wucjF",
    description: "Workspace role in the menu that narrows who may do a task",
  },
  roleDeveloper: {
    defaultMessage: "Developer",
    id: "XqxV1cNCig",
    description: "Workspace role in the menu that narrows who may do a task",
  },
  roleReviewer: {
    defaultMessage: "Reviewer",
    id: "lL9q3SeubC",
    description: "Workspace role in the menu that narrows who may do a task",
  },
  roleTranslator: {
    defaultMessage: "Translator",
    id: "4mahwAw8jD",
    description: "Workspace role in the menu that narrows who may do a task",
  },
});
