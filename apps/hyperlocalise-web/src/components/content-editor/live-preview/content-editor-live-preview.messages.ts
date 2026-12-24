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

export const contentEditorLivePreviewMessages = defineMessages({
  open: {
    defaultMessage: "Open live preview",
    id: "+OIR6dk5K3",
    description:
      "Button in the Content Editor that opens the customer's staging website in a new window, where the draft translation shows as it is typed",
  },
  openAgain: {
    defaultMessage: "Open again",
    id: "znSCbEwzH1",
    description:
      "Button in the Content Editor that loads the staging website in the live preview window again, while it is not connected",
  },
  showWindow: {
    defaultMessage: "Show window",
    id: "hekPHSkQZt",
    description:
      "Button in the Content Editor that brings the connected live preview window to the front",
  },
  disconnect: {
    defaultMessage: "Disconnect",
    id: "LBnInKcL9e",
    description:
      "Button in the Content Editor that ends the live website preview, so the website shows its own text again",
  },
  siteLabel: {
    defaultMessage: "Website",
    id: "/D4nlaGqZD",
    description:
      "Label of the picker in the Content Editor that chooses which staging website the live preview opens",
  },
  intro: {
    defaultMessage: "See this translation on your staging website as you type.",
    id: "kWI6NK1xt2",
    description: "Explains the Open live preview button in the Content Editor",
  },
  waiting: {
    defaultMessage: "Waiting for the website to connect…",
    id: "/AhkM1XSBY",
    description:
      "Status in the Content Editor while the live preview window loads the staging website",
  },
  slow: {
    defaultMessage:
      "The website hasn't connected yet. Sign in there if it asks, and check that this page runs the live preview SDK.",
    id: "ezPjkSVoOz",
    description:
      "Status in the Content Editor when the staging website in the live preview window has not answered for 15 seconds. SDK is a small code package that the customer adds to the website",
  },
  noStrings: {
    defaultMessage: "Connected. This page doesn't name any strings.",
    id: "eCkyh86DFu",
    description:
      "Status in the Content Editor when the staging website is connected, but its page marks no texts with their translation keys",
  },
  notOnPage: {
    defaultMessage: "Connected. This string isn't on the page that is open.",
    id: "KGFUwJdDGO",
    description:
      "Status in the Content Editor when the staging website is connected, but the page in the window does not show the string being edited",
  },
  connected: {
    defaultMessage: "Connected.",
    id: "dReLoHYuw1",
    description:
      "Status in the Content Editor when the staging website is connected. A note after it says why the draft can't show there",
  },
  showing: {
    defaultMessage:
      "{count, plural, one {Your draft shows in # place on the page.} other {Your draft shows in # places on the page.}}",
    id: "dvLPjXeevK",
    description:
      "Status in the Content Editor when the staging website shows the draft translation as it is typed. # is how many places on the page show the string",
  },
  popupBlocked: {
    defaultMessage: "Your browser blocked the window. Allow pop-ups for this site and try again.",
    id: "nuIIBt9bGf",
    description:
      "Shown in the Content Editor when the browser did not let it open the live preview window",
  },
  windowClosed: {
    defaultMessage: "The live preview window was closed.",
    id: "kgizc0CSq8",
    description: "Shown in the Content Editor after the person closed the live preview window",
  },
  windowLost: {
    defaultMessage:
      "Lost contact with the window before the website connected. If the window is still open, the website doesn't let other sites reach it.",
    id: "L7bMGH4Rh3",
    description:
      "Shown in the Content Editor when the live preview window was closed, or cut off by the website's security settings, before the website answered",
  },
  notAuthorized: {
    defaultMessage:
      "This website may not show the project's drafts. An admin can check the list in the project settings.",
    id: "7SwhOPa/r9",
    description:
      "Shown in the Content Editor when the staging website is not on the project's list of websites for live previews, or the person lost access",
  },
  unavailable: {
    defaultMessage: "The live preview couldn't be authorized. Try again in a moment.",
    id: "kHcLLUNZwv",
    description:
      "Shown in the Content Editor when the server that authorizes live previews could not be reached",
  },
  otherProject: {
    defaultMessage: "The page in the window belongs to another Hyperlocalise project.",
    id: "Ud1Bq9dj0L",
    description:
      "Shown in the Content Editor when the staging website is set up for a different project than the one being edited",
  },
  otherVersion: {
    defaultMessage: "The website uses a version of the live preview SDK that doesn't work here.",
    id: "Ay5lCsPSlK",
    description:
      "Shown in the Content Editor when the staging website runs a version of the code package that this editor can't talk to",
  },
  savedPreviews: {
    defaultMessage: "The saved previews below still show your draft.",
    id: "LDur2WJ9NH",
    description:
      "Follows a note in the Content Editor that the live website preview is not connected, when previews captured earlier are shown under it",
  },
  layoutClipped: {
    defaultMessage:
      "{count, plural, one {The translation is cut off in # place at a window width of {width} px. The page's own text fits there.} other {The translation is cut off in # places at a window width of {width} px. The page's own text fits there.}}",
    id: "JqC0nCu5fp",
    description:
      "Layout warning of the live website preview in the Content Editor. {width} is the width of the preview window in pixels, and # how many places on the page this applies to",
  },
  layoutEllipsis: {
    defaultMessage:
      "{count, plural, one {The translation is shortened with an ellipsis in # place at a window width of {width} px. The page's own text fits there.} other {The translation is shortened with an ellipsis in # places at a window width of {width} px. The page's own text fits there.}}",
    id: "hBVskJeet6",
    description:
      "Layout warning of the live website preview in the Content Editor, when the page ends the translation with an ellipsis (…). {width} is the width of the preview window in pixels, and # how many places on the page this applies to",
  },
  layoutOverflow: {
    defaultMessage:
      "{count, plural, one {The translation runs outside its box in # place at a window width of {width} px. The page's own text fits there.} other {The translation runs outside its box in # places at a window width of {width} px. The page's own text fits there.}}",
    id: "SYibAKpI9c",
    description:
      "Layout warning of the live website preview in the Content Editor, when the translation sticks out of its button, card or screen. {width} is the width of the preview window in pixels, and # how many places on the page this applies to",
  },
  layoutExisting: {
    defaultMessage:
      "{count, plural, one {The translation doesn't fit in # place at a window width of {width} px, but neither does the page's own text.} other {The translation doesn't fit in # places at a window width of {width} px, but neither does the page's own text.}}",
    id: "bHJl9h0MX+",
    description:
      "Layout note of the live website preview in the Content Editor. {width} is the width of the preview window in pixels, and # how many places on the page this applies to",
  },
  layoutUnknown: {
    defaultMessage:
      "{count, plural, one {Can't tell if the translation fits in # place, because the text there is hidden or can't be measured.} other {Can't tell if the translation fits in # places, because the text there is hidden or can't be measured.}}",
    id: "gUoBeFOh6C",
    description:
      "Layout note of the live website preview in the Content Editor. # is how many places on the page this applies to",
  },
  layoutUnsupported: {
    defaultMessage:
      "{count, plural, one {The draft can't show in # place, because the text there is split by formatting.} other {The draft can't show in # places, because the text there is split by formatting.}}",
    id: "h8xQXZdiPK",
    description:
      "Note of the live website preview in the Content Editor about places where a string holds bold text, links or other formatting. # is how many places on the page this applies to",
  },
  layoutFits: {
    defaultMessage: "The translation fits at a window width of {width} px.",
    id: "F5s9UC5d/l",
    description:
      "Layout note of the live website preview in the Content Editor, when the translation fits in every place on the page. {width} is the width of the preview window in pixels",
  },
});
