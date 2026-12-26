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

export const jobsSectionMessages = defineMessages({
  loadErrorTitle: {
    defaultMessage: "Couldn't load jobs.",
    id: "LoIaW0/Kgp",
    description: "Error title when the jobs list request fails",
  },
  loadErrorFallback: {
    defaultMessage: "Couldn't load jobs.",
    id: "1nb7Krs8h9",
    description: "Fallback error description when no API message is available",
  },
  emptyTitle: {
    defaultMessage: "No jobs yet",
    id: "4WItMAgow3",
    description: "Title of an empty jobs list",
  },
  emptyDescription: {
    defaultMessage:
      "Jobs are pieces of translation work for people and agents. They show up here once they are created.",
    id: "xQ2CQ5bUpf",
    description: "Description of an empty jobs list",
  },
  emptyTmsTitle: {
    defaultMessage: "No TMS jobs yet",
    id: "ND6iHFulSn",
    description: "Title of an empty list of jobs from the connected TMS",
  },
  emptyTmsDescription: {
    defaultMessage: "Jobs from your connected TMS show up here.",
    id: "lIiqPuUhzd",
    description: "Description of an empty list of jobs from the connected TMS",
  },
  lastUpdated: {
    defaultMessage: "Last updated",
    id: "ecdsgUhYoz",
    description: "Jobs list label for Last updated",
  },
  allJobs: {
    defaultMessage: "All jobs",
    id: "ieSONIOcEN",
    description: "Jobs list label for All jobs",
  },
  noMatches: {
    defaultMessage: "No jobs match your search or filters.",
    id: "35PqJF9Yr8",
    description: "Shown when a search or filter hides every job",
  },
});
