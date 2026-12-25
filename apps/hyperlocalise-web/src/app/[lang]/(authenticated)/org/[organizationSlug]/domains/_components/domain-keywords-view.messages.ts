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

export const domainKeywordsViewMessages = defineMessages({
  seedCta: {
    defaultMessage: "Seed keywords",
    id: "wq110jUHyr",
    description: "Open the seed keywords dialog",
  },
  seedTitle: {
    defaultMessage: "Seed keywords",
    id: "aJQZvwdXzn",
    description: "Seed keywords dialog title",
  },
  seedDescription: {
    defaultMessage: "Expand ideas from a query in this domain’s market.",
    id: "ciwH2j2J/2",
    description: "Seed keywords dialog description",
  },
  seedKeywordLabel: {
    defaultMessage: "Seed",
    id: "ehALlAgOmB",
    description: "Seed keyword field label",
  },
  seedKeywordPlaceholder: {
    defaultMessage: "traduction automatique",
    id: "PmPfVWTjmU",
    description: "Seed keyword placeholder",
  },
  seedMarketLabel: {
    defaultMessage: "Market",
    id: "LEmGTbo93A",
    description: "Market field on the seed keywords dialog",
  },
  seedSubmit: {
    defaultMessage: "Expand ideas",
    id: "3NyprC4I6O",
    description: "Submit seed keywords",
  },
  columnKeyword: {
    defaultMessage: "Keyword",
    id: "rvznxHqIs8",
    description: "Keyword research column for the query",
  },
  columnVolume: {
    defaultMessage: "Volume",
    id: "RXclhblLSq",
    description: "Keyword research column for search volume",
  },
  columnKd: {
    defaultMessage: "KD",
    id: "0zbYiE/2Rj",
    description: "Keyword research column for keyword difficulty",
  },
  columnCpc: {
    defaultMessage: "CPC",
    id: "e8hZSFrKgI",
    description: "Keyword research column for cost per click",
  },
  columnIntent: {
    defaultMessage: "Intent",
    id: "UmJEDvN4kE",
    description: "Keyword research column for intent",
  },
  inspectSerp: {
    defaultMessage: "Inspect SERP",
    id: "lnpu+nisbE",
    description: "Open the SERP sheet for a keyword",
  },
  save: {
    defaultMessage: "Save",
    id: "RvIRC+2k01",
    description: "Save selected keyword ideas",
  },
  sendToRanks: {
    defaultMessage: "Send to rank tracking",
    id: "NlEBPcL/uy",
    description: "Send selected keywords to rank tracking",
  },
  savedCount: {
    defaultMessage: "{count, plural, one {# keyword saved} other {# keywords saved}}",
    id: "AIWfutdp0r",
    description: "Shown in the bar of selected keywords after saving them to the domain",
  },
  sentToRanksCount: {
    defaultMessage:
      "{count, plural, one {# keyword sent to rank tracking} other {# keywords sent to rank tracking}}",
    id: "4rJAao7w9H",
    description: "Shown in the bar of selected keywords after sending them to rank tracking",
  },
  emptyTitle: {
    defaultMessage: "Seed a query to expand ideas",
    id: "G052FcCXn0",
    description: "Empty keyword research title",
  },
  emptyDescription: {
    defaultMessage: "Start from a phrase this market actually searches for.",
    id: "dDYz0HQlRX",
    description: "Empty keyword research description",
  },
  loading: {
    defaultMessage: "Loading keyword research…",
    id: "/wR0WQz4Yx",
    description: "Loading state for live keyword research",
  },
  serpLoading: {
    defaultMessage: "Loading live SERP results…",
    id: "g9Z7QKCbkk",
    description: "Loading state while fetching a live SERP snapshot",
  },
  serpTitle: {
    defaultMessage: "SERP · {keyword}",
    id: "+FX267AAXq",
    description: "SERP sheet title",
  },
  serpDescription: {
    defaultMessage: "Live Google results in {market}. Your domain is highlighted when it appears.",
    id: "LSs2GWeMba",
    description: "SERP sheet description",
  },
  ownResult: {
    defaultMessage: "Your domain",
    id: "qBA6a2d2LM",
    description: "Badge on the workspace domain’s SERP row",
  },
  serpEmpty: {
    defaultMessage: "No SERP snapshot for this keyword yet.",
    id: "NMo/Dkl5Sm",
    description: "Empty SERP sheet body",
  },
  selectKeyword: {
    defaultMessage: "Select {keyword}",
    id: "WUx/Brx1Q5",
    description: "Accessible label for selecting a keyword idea",
  },
  seedError: {
    defaultMessage: "Couldn't expand ideas for this market.",
    id: "UM2FVugFqE",
    description: "Error toast when seed expansion fails",
  },
  saveError: {
    defaultMessage: "Couldn't save the selected keywords.",
    id: "C5auGwDjiu",
    description: "Error toast when saving keywords fails",
  },
  serpError: {
    defaultMessage: "Couldn't load a live SERP for this keyword.",
    id: "XN6jvJ/MFa",
    description: "Error toast when live SERP fetch fails",
  },
  ranksError: {
    defaultMessage: "Couldn't send keywords to rank tracking.",
    id: "fVWej+aWbP",
    description: "Error toast when sending keywords to ranks fails",
  },
});
