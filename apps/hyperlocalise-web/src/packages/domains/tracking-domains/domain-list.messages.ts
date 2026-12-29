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

export const domainListMessages = defineMessages({
  viewAll: {
    defaultMessage: "All",
    id: "Lh8FslCVCi",
    description: "View above the list of domains that shows all of them",
  },
  viewCount: {
    defaultMessage: "{label} {count}",
    id: "98AdqYR7ZB",
    description:
      "View above the list of domains, a status with how many have it, such as Verified 4",
  },
  searchPlaceholder: {
    defaultMessage: "Search domains…",
    id: "3QMQaLgyyb",
    description: "Placeholder of the search above the list of domains",
  },
  actionsForDomain: {
    defaultMessage: "Actions for {domain}",
    id: "DDUSir1dQO",
    description: "Name of the button that opens the menu of one domain in the list",
  },
  pageTitle: {
    defaultMessage: "Domains",
    id: "HGWh4sPGlW",
    description: "Domains list page heading",
  },
  editLocales: {
    defaultMessage: "Edit languages",
    id: "OMh9vrODRv",
    description: "Edit locales for a domain in the list",
  },
  loadError: {
    defaultMessage: "Couldn't load linked domains.",
    id: "q9d2cxIVou",
    description: "Error when the domains list fails to load",
  },
  emptyTitle: {
    defaultMessage: "No linked domains yet",
    id: "/ga0PCFNu5",
    description: "Empty state title when the workspace has no claimed domains",
  },
  emptyDescription: {
    defaultMessage: "Claim a domain from a localisation audit to start keyword research.",
    id: "8wa1gB5MCA",
    description: "Empty state description when the workspace has no claimed domains",
  },
  addDomain: {
    defaultMessage: "Add a domain",
    id: "sxd8EorFWf",
    description: "Open the add-domain dialog",
  },
  columnDomain: {
    defaultMessage: "Domain",
    id: "//lV7u3bI3",
    description: "Domains list column for hostname",
  },
  columnLocales: {
    defaultMessage: "Languages",
    id: "YsbQ/kDrpS",
    description: "Domains list column for market",
  },
  columnKeywords: {
    defaultMessage: "Keywords",
    id: "y0Em+Wp3gc",
    description: "Domains list column for keyword count",
  },
  columnTraffic: {
    defaultMessage: "Traffic",
    id: "uH1X4fN7MB",
    description: "Domains list column for traffic",
  },
  columnScore: {
    defaultMessage: "Score",
    id: "hBm/PWp/+S",
    description: "Domains list column for audit score",
  },
  columnStatus: {
    defaultMessage: "Status",
    id: "MYPE2fyjbm",
    description: "Domains list column for whether the domain is verified",
  },
  columnActions: {
    defaultMessage: "Actions",
    id: "oiAmeHPTS8",
    description: "Domains list column of buttons, read out by screen readers only",
  },
  scoreUnavailable: {
    defaultMessage: "No score",
    id: "yCeCH5eGHO",
    description:
      "Read by screen readers for the dash that stands where a linked domain has no audit score",
  },
});
