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

export const domainOverviewMessages = defineMessages({
  keywordsTab: {
    defaultMessage: "Keywords",
    id: "b04WpJPIZh",
    description: "Domain overview tab for ranking keywords",
  },
  pagesTab: {
    defaultMessage: "Pages",
    id: "48liY3M4is",
    description: "Domain overview tab for ranking pages",
  },
  columnKeyword: {
    defaultMessage: "Keyword",
    id: "zDKQV1vdb3",
    description: "Overview keyword column",
  },
  columnPosition: {
    defaultMessage: "Pos",
    id: "bOWosORc57",
    description: "Overview position column",
  },
  columnVolume: {
    defaultMessage: "Volume",
    id: "giuftZHtFk",
    description: "Overview volume column",
  },
  columnTraffic: {
    defaultMessage: "Traffic",
    id: "bH4OJBTlRQ",
    description: "Overview traffic column",
  },
  capturedAt: {
    defaultMessage: "Captured {date}",
    id: "NyfIu9clsR",
    description: "Overview snapshot timestamp",
  },
  refresh: {
    defaultMessage: "Refresh data",
    id: "UxD7Hy8Ypk",
    description: "Refresh provider-backed Overview",
  },
  refreshing: {
    defaultMessage: "Refreshing…",
    id: "JV74CwQ5fc",
    description: "Provider-backed Overview refresh in progress",
  },
  noSnapshot: {
    defaultMessage: "No Overview snapshot yet. Refresh to capture this market.",
    id: "+BP6ejutVt",
    description: "Overview has no cached provider snapshot",
  },
  loadError: {
    defaultMessage: "Couldn't load the Overview snapshot.",
    id: "pZxnm3kzHw",
    description: "Overview load error",
  },
  trafficSource: {
    defaultMessage: "Estimated by DataForSEO",
    id: "XKeYF9lkSF",
    description:
      "Where the estimated search visits of a domain come from, under the figure. DataForSEO is a company",
  },
  tableSource: {
    defaultMessage:
      "Volume and traffic estimated by DataForSEO. Traffic comes from the volume and the position.",
    id: "kjb+MzHPDY",
    description:
      "Under the table of ranking keywords: where its Volume and Traffic columns come from",
  },
  pagesSource: {
    defaultMessage: "Traffic estimated by DataForSEO",
    id: "Edus0L3Sfl",
    description: "Under the table of ranking pages: where its Traffic column comes from",
  },
  top10: {
    defaultMessage: "Top-10 rankings",
    id: "BGn+NvicLw",
    description: "Overview metric for top ten rankings",
  },
  columnPage: {
    defaultMessage: "Page",
    id: "GzdUfM35EF",
    description: "Overview page path column",
  },
  columnKeywords: {
    defaultMessage: "Keywords",
    id: "JNN3VfD4RF",
    description: "Overview page keyword count column",
  },
  emptyKeywords: {
    defaultMessage: "No ranking keywords in this market yet.",
    id: "f8Qa8QmhOi",
    description: "Empty overview keywords",
  },
  emptyPages: {
    defaultMessage: "No ranking pages in this market yet.",
    id: "lL3u/hCPNt",
    description: "Empty overview pages",
  },
});
