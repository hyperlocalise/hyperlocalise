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
    id: "dPHAPN4xlZ",
    description: "Names the list of people and teams who may do a job",
  },
  add: {
    defaultMessage: "Add person or team",
    id: "o+a606aeTr",
    description: "Button that opens a list of people and teams to add to those who may do a job",
  },
  search: {
    defaultMessage: "Search people and teams",
    id: "w7g0b+ClZZ",
    description: "Placeholder of the search field in the list of people and teams to add to a job",
  },
  people: {
    defaultMessage: "People",
    id: "WG/xwx265R",
    description: "Heading over the people in the list of people and teams to add to a job",
  },
  teams: {
    defaultMessage: "Teams",
    id: "YzBnjdJnZm",
    description: "Heading over the teams in the list of people and teams to add to a job",
  },
  nobody: {
    defaultMessage: "No people or teams in this workspace yet",
    id: "mRDf519S0o",
    description: "Shown in the list of people and teams to add to a job when it is empty",
  },
  remove: {
    defaultMessage: "Remove {name}",
    id: "Yz2GvdmlRn",
    description: "Accessible label of the button that takes a person or team off a job",
  },
  personLeft: {
    defaultMessage: "Someone who left the workspace",
    id: "6RSzNFkw1N",
    description: "In place of a name: a person who may do a job but is no longer a member",
  },
  teamDeleted: {
    defaultMessage: "A deleted team",
    id: "XxeB76UWiC",
    description: "In place of a name: a team that may do a job but no longer exists",
  },
  roles: {
    defaultMessage: "Roles for {name}",
    id: "Aa/RPX1mRP",
    description:
      "Accessible name of the menu that narrows a person or team on a job to some workspace roles",
  },
  anyRole: {
    defaultMessage: "Any role",
    id: "rBowYxT1ZT",
    description: "Value of the roles menu when a person or team on a job is not narrowed to roles",
  },
  roleAdmin: {
    defaultMessage: "Admin",
    id: "BY1t3fGKl9",
    description: "Workspace role in the menu that narrows who may do a job",
  },
  roleLocalizationManager: {
    defaultMessage: "Localization manager",
    id: "8PbhS1p53s",
    description: "Workspace role in the menu that narrows who may do a job",
  },
  roleDeveloper: {
    defaultMessage: "Developer",
    id: "9Sdk0t9NIT",
    description: "Workspace role in the menu that narrows who may do a job",
  },
  roleReviewer: {
    defaultMessage: "Reviewer",
    id: "8xNvNPY8Ty",
    description: "Workspace role in the menu that narrows who may do a job",
  },
  roleTranslator: {
    defaultMessage: "Translator",
    id: "EkEhhX3wfs",
    description: "Workspace role in the menu that narrows who may do a job",
  },
});
