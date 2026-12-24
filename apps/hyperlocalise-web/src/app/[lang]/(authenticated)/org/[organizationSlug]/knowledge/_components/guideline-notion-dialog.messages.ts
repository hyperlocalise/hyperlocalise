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

export const guidelineNotionDialogMessages = defineMessages({
  title: {
    defaultMessage: "Add Notion pages",
    id: "TuhwjDg9JG",
    description: "Title of the dialog that makes guidelines from Notion pages",
  },
  description: {
    defaultMessage:
      "Choose the pages to use as guidelines. Each page becomes a guideline that follows the page.",
    id: "0o1/AZc9GH",
    description: "Description of the dialog that makes guidelines from Notion pages",
  },
  search: {
    defaultMessage: "Search by title, or paste a link to a page",
    id: "TonqqNRpxm",
    description: "Search field for Notion pages in the dialog that makes guidelines from them",
  },
  pages: {
    defaultMessage: "Notion pages",
    id: "Bvre9rST5S",
    description: "Accessible name of the list of Notion pages to choose from",
  },
  untitled: {
    defaultMessage: "Untitled",
    id: "n2ruO1jmY0",
    description: "Stands in for the title of a Notion page that has none",
  },
  edited: {
    defaultMessage: "Edited {time}",
    id: "747pc1vdpv",
    description:
      "Under a Notion page to choose: when it was last edited. {time} is relative, such as 5 minutes ago",
  },
  showMore: {
    defaultMessage: "Show more",
    id: "jvCPF9KxRV",
    description: "Button under the list of Notion pages that loads more of them",
  },
  loadFailed: {
    defaultMessage: "Couldn't load your Notion pages",
    id: "F4ePIw0BmS",
    description: "Shown in place of the list of Notion pages",
  },
  noPages: {
    defaultMessage: "No pages found",
    id: "/M/3meDDLe",
    description: "Title when no Notion page fits the search, or none is shared",
  },
  noPagesHint: {
    defaultMessage:
      "Only pages shared with Hyperlocalise show here. In Notion, open the page, then add Hyperlocalise under Connections.",
    id: "09cJeygaTh",
    description: "Tells people how to make a Notion page appear in the list",
  },
  connectTitle: {
    defaultMessage: "Connect Notion first",
    id: "BU/PmySgeE",
    description: "Title when the person has no Notion connection",
  },
  reconnectTitle: {
    defaultMessage: "Connect Notion again",
    id: "38VBC39PJh",
    description: "Title when the person's Notion connection has stopped working",
  },
  connectHint: {
    defaultMessage: "Hyperlocalise reads the pages through your own Notion account.",
    id: "xBN3dpv+f3",
    description: "Why a Notion connection is needed to choose pages",
  },
  openIntegrations: {
    defaultMessage: "Open Integrations",
    id: "vFo76U7svs",
    description: "Button to the page where people connect Notion",
  },
  note: {
    defaultMessage: "Everyone who can see the guideline can read the text of the page.",
    id: "bbxXylcfin",
    description: "Note beside the buttons of the dialog that makes guidelines from Notion pages",
  },
  submit: {
    defaultMessage: "{count, plural, =0 {Add pages} one {Add # page} other {Add # pages}}",
    id: "p4xn4xebBS",
    description: "Button that makes guidelines from the chosen Notion pages",
  },
  subpagesTitle: {
    defaultMessage: "Add subpages too?",
    id: "+DShhXcjts",
    description: "Title of the second step, after pages were added that have pages inside them",
  },
  subpagesHint: {
    defaultMessage:
      "The text of these pages is not part of the pages you added. Choose the ones to use as guidelines too.",
    id: "khSiTAuqd6",
    description: "Explains the list of subpages in the second step",
  },
  subpages: {
    defaultMessage: "Subpages",
    id: "i6m6z1VtXl",
    description: "Accessible name of the list of subpages to choose from",
  },
  skipSubpages: {
    defaultMessage: "Continue without subpages",
    id: "rr2KnX+FJt",
    description: "Button that ends the second step when no subpage is chosen",
  },
  failed: {
    defaultMessage: "{count, plural, one {Couldn't add # page} other {Couldn't add # pages}}",
    id: "Rsh6DA8r1y",
    description: "Title above the Notion pages that could not become guidelines, with the reasons",
  },
  alreadyLinked: {
    defaultMessage: "This page is already the guideline <link>{title}</link>.",
    id: "WFaduMLkyW",
    description: "Why a Notion page can't be added. The link opens the guideline that uses it",
  },
  linkFailed: {
    defaultMessage: "Notion can't be reached. Try again in a minute.",
    id: "0JWxKBLHsz",
    description: "Why a Notion page could not be added",
  },
});
