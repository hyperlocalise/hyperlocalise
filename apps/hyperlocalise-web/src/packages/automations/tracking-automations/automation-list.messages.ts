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

export const automationListMessages = defineMessages({
  loadingAutomations: {
    defaultMessage: "Loading automations",
    id: "o1Kg4Vat6I",
    description: "Accessible label while the automations list is loading",
  },
  columnAutomation: {
    defaultMessage: "Automation",
    id: "phMXmlQCix",
    description: "Automations list column header for name",
  },
  columnStatus: {
    defaultMessage: "Status",
    id: "g/SyG0phTI",
    description: "Automations list column header for status",
  },
  columnType: {
    defaultMessage: "Type",
    id: "1qL0M/R6/C",
    description: "Automations list column header for whether a row is an agent or a workflow",
  },
  columnLastRun: {
    defaultMessage: "Last run",
    id: "MKBXn3R7sQ",
    description: "Automations list column header for when the automation last ran",
  },
  columnProject: {
    defaultMessage: "Project",
    id: "zSzXVga8mZ",
    description: "Column header for the project an automation belongs to in the automations list",
  },
  projectWorkspace: {
    defaultMessage: "Workspace",
    id: "0hsNq4zC9N",
    description:
      "Project column value for an automation that belongs to the whole workspace rather than one project",
  },
  projectUnknown: {
    defaultMessage: "Unknown project",
    id: "otIWkXduRW",
    description:
      "Accessible label for the project column when the automation's project could not be found",
  },
  statusDraft: {
    defaultMessage: "Draft",
    id: "GDAIerdtbH",
    description: "Badge label when a workflow has not been published yet",
  },
  statusActive: {
    defaultMessage: "Active",
    id: "MyhfQjH0sE",
    description: "Badge label when an automation is active",
  },
  statusPaused: {
    defaultMessage: "Paused",
    id: "+5c87/Ii+m",
    description: "Badge label when an automation is paused",
  },
  typeAgent: {
    defaultMessage: "Agent",
    id: "EivWPiu4Ba",
    description:
      "Type of automation where an AI agent works out the steps from plain-language instructions",
  },
  typeWorkflow: {
    defaultMessage: "Workflow",
    id: "mxeQQYVS7G",
    description: "Type of automation whose steps are drawn on a canvas",
  },
  noMatches: {
    defaultMessage: "No automations match these filters.",
    id: "yfNXwfVcU8",
    description: "Shown when the automations list filters or search hide every row",
  },
  clearFilters: {
    defaultMessage: "Clear filters",
    id: "SKbYojGGbi",
    description: "Button that resets the search and filters on the automations list",
  },
  lastRunNever: {
    defaultMessage: "Never",
    id: "Uo4rwaI5U9",
    description: "Last run cell when an automation has not run yet",
  },
  lastRunRunning: {
    defaultMessage: "Running",
    id: "DtYQFpxh2B",
    description: "Last run cell when an automation is running or queued right now",
  },
  lastRunFailed: {
    defaultMessage: "Failed · {time}",
    id: "BjQAa4J39T",
    description: "Last run cell when the latest run failed; time is how long ago, for example 2h",
  },
  lastRunUnavailable: {
    defaultMessage: "Open to see runs",
    id: "3IL4ds7P3n",
    description:
      "Accessible text for the empty last run cell of a workflow, whose runs are listed on its canvas",
  },
  loadError: {
    defaultMessage: "Couldn't load automations.",
    id: "Ad4lOJLzxj",
    description: "Error title when the automations list request fails",
  },
  loadErrorFallback: {
    defaultMessage: "Refresh the page to try again.",
    id: "XMW6IBe3PH",
    description: "Fallback error description when no API message is available",
  },
});
