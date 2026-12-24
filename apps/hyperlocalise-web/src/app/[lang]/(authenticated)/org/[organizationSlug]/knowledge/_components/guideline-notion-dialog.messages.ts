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
  pages: {
    defaultMessage: "Notion pages",
    id: "Bvre9rST5S",
    description: "Accessible name of the list of Notion pages to choose from",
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
