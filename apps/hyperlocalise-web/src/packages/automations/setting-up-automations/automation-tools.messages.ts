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

export const automationToolsMessages = defineMessages({
  groupLookUp: {
    defaultMessage: "Looks things up",
    id: "ruoN7hZ2YY",
    description: "Group of automation tools that only read",
  },
  groupContent: {
    defaultMessage: "Brings in and sends back content",
    id: "CE3onlcX+K",
    description:
      "Group of automation tools that import content from a service and return translations",
  },
  groupWork: {
    defaultMessage: "Starts work",
    id: "mg1sPhMTgu",
    description: "Group of automation tools that start something, such as a job",
  },
  groupTell: {
    defaultMessage: "Tells people",
    id: "9I8xPpkB/I",
    description: "Group of automation tools that send a message",
  },
  needConnection: {
    defaultMessage: "{count, plural, one {# needs a connection} other {# need a connection}}",
    id: "tdgYytu2EC",
    description: "How many tools in the list can't run yet, beside the title of the list",
  },
  chooseConnection: {
    defaultMessage: "Choose a connection",
    id: "EQJwymFyHK",
    description: "Button in the row of a tool that has no connection chosen",
  },
  connectService: {
    defaultMessage: "Connect in Integrations",
    id: "keBsep8gAM",
    description: "Link in the row of a tool whose service the workspace hasn't connected",
  },
  noConnection: {
    defaultMessage: "No connection",
    id: "Cu23yZllpi",
    description: "Row of a tool without a connection, for people who can't change it",
  },
  fromSkill: {
    defaultMessage: "From a skill",
    id: "aDat3QWasv",
    description: "Under the name of a tool that a skill brought",
  },
  fromSkillHint: {
    defaultMessage:
      "{count, plural, one {Added by the skill {skills}. Remove the skill to remove it.} other {Added by the skills {skills}. Remove them to remove it.}}",
    id: "H3Cih5FqHA",
    description: "Says why a tool has no remove button",
  },
  settings: {
    defaultMessage: "Settings",
    id: "vnIr3xpbav",
    description: "Button that opens the settings of one tool",
  },
  settingsOf: {
    defaultMessage: "Settings of {tool}",
    id: "ITlm2zg6li",
    description: "Names the button that opens the settings of one tool, for screen readers",
  },
  done: {
    defaultMessage: "Done",
    id: "9QZ6EbeEpP",
    description: "Closes the settings of a tool. The page's own button saves them",
  },
  search: {
    defaultMessage: "Search {name}",
    id: "/3e60SL+cX",
    description:
      "Search field of the list that changes one value of a tool, such as Search Collections",
  },
  repository: {
    defaultMessage: "Repository",
    id: "VgzJ0WDawC",
    description: "Names the repository a tool works in",
  },
  chooseRepository: {
    defaultMessage: "Choose a repository",
    id: "KrGnKUESUu",
    description: "In place of the repository of a tool, while none is chosen",
  },
  noRepositories: {
    defaultMessage: "No repositories found",
    id: "woD3t/Cq/W",
    description: "List of repositories without any",
  },
  chooseProject: {
    defaultMessage: "Choose a project",
    id: "KxBKVuV3pJ",
    description: "In place of the project of a tool, while none is chosen",
  },
  project: {
    defaultMessage: "Project",
    id: "208FoOmRFa",
    description: "Names the project a tool works in",
  },
  connection: {
    defaultMessage: "Connection",
    id: "3HWb6lCU9b",
    description: "Names the connection a tool uses",
  },
  noConnections: {
    defaultMessage: "No connections found",
    id: "A/7SejqBXg",
    description: "List of connections without any",
  },
  languages: {
    defaultMessage: "Languages",
    id: "lFJ2eybWYz",
    description: "Names the languages a tool translates into",
  },
  chooseLanguages: {
    defaultMessage: "Choose languages",
    id: "2xf3tOkRzn",
    description: "In place of the languages of a tool, while none is chosen",
  },
  projectLanguages: {
    defaultMessage: "All project languages",
    id: "ayLYebGDuV",
    description: "The tool translates into every language of the project",
  },
  workflows: {
    defaultMessage: "Workflows",
    id: "TiTS3i9pgc",
    description: "Names what the GitHub sync tool does",
  },
  chooseWorkflows: {
    defaultMessage: "Choose what to run",
    id: "6a1nEuADb+",
    description: "In place of what the GitHub sync tool does, while everything is off",
  },
  options: {
    defaultMessage: "Options",
    id: "P/AwN6CT/V",
    description: "Names the options of a tool that are on, in its row",
  },
  noOptions: {
    defaultMessage: "No checks or drafts",
    id: "g3+wcu1p6Z",
    description: "The Contentful tool has all its options off",
  },
  recipients: {
    defaultMessage: "Recipients",
    id: "GE3mlC+aER",
    description: "Names who gets the email",
  },
  addRecipients: {
    defaultMessage: "Add recipients",
    id: "quGmyk2XCq",
    description: "In place of the recipients of the email tool, while there are none",
  },
  moreRecipients: {
    defaultMessage: "{first} +{count, number}",
    id: "zbYs+Es5qG",
    description: "The first two email addresses, and how many more there are",
  },
  addSender: {
    defaultMessage: "Add a sender address",
    id: "W128xkIs+D",
    description: "In the row of the email tool, while it has no address to send from",
  },
  viaProvider: {
    defaultMessage: "via {provider}",
    id: "05H3wzrFA/",
    description: "The email service that sends the message, such as via Resend",
  },
  searchTools: {
    defaultMessage: "Find a tool or a service…",
    id: "PFxXWp0SXa",
    description: "Search field of the list to add a tool from",
  },
  toolList: {
    defaultMessage: "Tools to add",
    id: "YeguLqQwRI",
    description: "Names the list to add a tool from",
  },
  connect: {
    defaultMessage: "Connect",
    id: "jqsaYneT5C",
    description:
      "At the end of a tool whose service isn't connected yet. Opens Integrations in a new tab",
  },
  addEntry: {
    defaultMessage: "Add an entry ID",
    id: "pyF1T3awod",
    description:
      "In the row of the Contentful tool, which needs an entry when it runs on a schedule",
  },
});
