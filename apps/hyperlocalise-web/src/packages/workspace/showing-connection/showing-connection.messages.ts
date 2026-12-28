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

/** The sign in the header: what is wrong, then what happens to the person's edits. */
export const connectionSignMessages = defineMessages({
  offline: {
    defaultMessage: "You're offline",
    id: "lj7oGFrxby",
    description: "Sign in the app header while the person has no internet",
  },
  outage: {
    defaultMessage: "Hyperlocalise isn't answering",
    id: "RC5gbwcZkm",
    description:
      "Sign in the app header, and title of a page, while the person's internet works but our servers don't",
  },
  slow: {
    defaultMessage: "Slow connection",
    id: "RWvsGUOpwb",
    description: "Sign in the app header while edits take long to reach the server",
  },
  paused: {
    defaultMessage: "Live updates paused",
    id: "zcLycW3aYQ",
    description:
      "Sign in the app header while only teammates' changes don't arrive live, and saving works",
  },
  back: {
    defaultMessage: "Back online",
    id: "1YhhSR406M",
    description: "Sign in the app header, shown for a few seconds after the connection is back",
  },
  kept: {
    defaultMessage: "{count, plural, one {# edit kept here} other {# edits kept here}}",
    id: "zxjqd3/EVS",
    description:
      "Follows the connection sign in the app header: edits stored in this browser until they can be sent",
  },
  inTab: {
    defaultMessage:
      "{count, plural, one {# edit only in this tab} other {# edits only in this tab}}",
    id: "Z7aSRnE7ok",
    description:
      "Follows the connection sign in the app header: edits that are lost when the person closes the tab",
  },
  sending: {
    defaultMessage: "{count, plural, one {Sending # edit} other {Sending # edits}}",
    id: "9hIeGm68mW",
    description: "Follows the connection sign in the app header while edits are on their way",
  },
  sent: {
    defaultMessage: "{count, plural, one {# edit sent} other {# edits sent}}",
    id: "5Si5VqWJGc",
    description: "Follows 'Back online' in the app header once waiting edits have arrived",
  },
  refused: {
    defaultMessage: "{count, plural, one {# edit needs you} other {# edits need you}}",
    id: "abNOO0BKq/",
    description:
      "Follows 'Back online' in the app header when the server didn't take some edits made offline",
  },
  sentRefused: {
    defaultMessage: "{sent}, {refused}",
    id: "BI/BUxpaa6",
    description: "Joins two parts in the app header, such as '2 edits sent' and '1 edit needs you'",
  },
});

/** The card that opens from the sign. */
export const connectionCardMessages = defineMessages({
  offlineTitle: {
    defaultMessage: "You're offline",
    id: "wgo1RtXJAV",
    description: "Title of the connection card while the person has no internet",
  },
  offlineKeepTranslating: {
    defaultMessage: "You're offline. Keep translating",
    id: "TZtCaOa7uy",
    description:
      "Title of the connection card in the translation editor, where work goes on without internet",
  },
  offlineKeepTab: {
    defaultMessage: "You're offline. Keep this tab open",
    id: "kKbfEfpBBU",
    description:
      "Title of the connection card while there are edits that are lost when the tab closes",
  },
  outageTitle: {
    defaultMessage: "It's us, not your internet",
    id: "gNcTBBFajt",
    description: "Title of the connection card while our servers don't answer",
  },
  outageKeepTab: {
    defaultMessage: "It's us, not your internet. Keep this tab open",
    id: "fRbw28qC13",
    description:
      "Title of the connection card while our servers don't answer and edits are lost when the tab closes",
  },
  keptOffline: {
    defaultMessage:
      "{count, plural, one {Your # saved edit is safe in this browser. We send it when you're back.} other {Your # saved edits are safe in this browser. We send them when you're back.}}",
    id: "ws52VRNSy+",
    description: "Connection card without internet, about edits stored in this browser",
  },
  keptOutage: {
    defaultMessage:
      "{count, plural, one {Your # saved edit is safe in this browser. We send it as soon as we're back.} other {Your # saved edits are safe in this browser. We send them as soon as we're back.}}",
    id: "gO/3crReAd",
    description:
      "Connection card while our servers don't answer, about edits stored in this browser",
  },
  inTab: {
    defaultMessage:
      "{count, plural, one {# edit isn't saved yet. It exists only in this tab and is sent when the connection is back.} other {# edits aren't saved yet. They exist only in this tab and are sent when the connection is back.}}",
    id: "wHMPEIjkT9",
    description: "Connection card, about edits that are lost when the person closes the tab",
  },
  willKeep: {
    defaultMessage:
      "Everything you saved before is safe with us. New edits are kept in this browser and sent when the connection is back.",
    id: "V2U3qlJyp4",
    description:
      "Connection card in the translation editor when no edit waits and new ones will be stored in this browser",
  },
  wontKeep: {
    defaultMessage:
      "Everything you saved before is safe with us. New changes can't be saved until the connection is back.",
    id: "EX6bAdqJvv",
    description: "Connection card when no edit waits and new ones can't be stored in this browser",
  },
  worksTitle: {
    defaultMessage: "Works now",
    id: "Lpb41GLxM5",
    description: "Heading in the connection card over what the person can still do",
  },
  waitsTitle: {
    defaultMessage: "Waits for the connection",
    id: "qwD1E1MhB8",
    description: "Heading in the connection card over what the person can't do yet",
  },
  worksTranslate: {
    defaultMessage: "Translate, approve and comment in this file",
    id: "9wecA39bdf",
    description: "In the connection card, under 'Works now'",
  },
  worksQueries: {
    defaultMessage: "Answer queries and change their status",
    id: "T5viB+0VZZ",
    description:
      "In the connection card, under 'Works now'. A query is a translator's question about a string",
  },
  worksRead: {
    defaultMessage: "Read what this page already shows",
    id: "9yNqQA7RsU",
    description: "In the connection card, under 'Works now'",
  },
  waitsHelp: {
    defaultMessage: "Translation memory, AI and search",
    id: "U5i8xezc1P",
    description: "In the connection card, under 'Waits for the connection'",
  },
  waitsFiles: {
    defaultMessage: "Files you haven't opened yet",
    id: "Tltebuy67T",
    description: "In the connection card, under 'Waits for the connection'",
  },
  waitsPages: {
    defaultMessage: "Opening other pages",
    id: "/D1IzF2MiQ",
    description: "In the connection card, under 'Waits for the connection'",
  },
  waitsSaving: {
    defaultMessage: "Saving changes",
    id: "PBgoiTO5bP",
    description: "In the connection card, under 'Waits for the connection'",
  },
  since: {
    defaultMessage: "Offline since {time}. Keep this tab open.",
    id: "BoRlFWUsHi",
    description:
      "Foot of the connection card. {time} is a time of day. Without internet the page can't be opened again",
  },
  nextTry: {
    defaultMessage: "{seconds, plural, one {Next try in # second} other {Next try in # seconds}}",
    id: "yQW7ZNullr",
    description: "Foot of the connection card: when we try to connect again by ourselves",
  },
  trying: {
    defaultMessage: "Trying now",
    id: "ngyh/yze51",
    description: "Foot of the connection card while we try to connect",
  },
  tryAgain: {
    defaultMessage: "Try again",
    id: "kL6jq++2uf",
    description: "Button that tries to connect at once, without internet or with our servers down",
  },
  statusPage: {
    defaultMessage: "Status page",
    id: "5/CiZxs1Wq",
    description: "Link to the page that says which of our services have a problem",
  },
  slowTitle: {
    defaultMessage: "The connection is slow",
    id: "UtaKrTOvbM",
    description: "Title of the connection card while edits take long to arrive",
  },
  slowBody: {
    defaultMessage:
      "{count, plural, one {# edit is on its way and safe in this browser until it arrives. You can keep translating.} other {# edits are on their way and safe in this browser until they arrive. You can keep translating.}}",
    id: "nQOdgAYn+0",
    description: "Connection card while edits take long to arrive",
  },
  pausedTitle: {
    defaultMessage: "Live updates are paused",
    id: "i09OtT5c/q",
    description:
      "Title of the connection card while only teammates' changes don't arrive live, and saving works",
  },
  pausedBody: {
    defaultMessage:
      "Your edits still save. Changes from other members can show up a little later than usual.",
    id: "9tMromoNK6",
    description: "Connection card while teammates' changes don't arrive live",
  },
  pausedKept: {
    defaultMessage:
      "{count, plural, one {# edit is safe in this browser and is sent when live updates are back. New edits still save.} other {# edits are safe in this browser and are sent when live updates are back. New edits still save.}} Changes from other members can show up a little later than usual.",
    id: "z2zqMgO2fo",
    description:
      "Connection card while teammates' changes don't arrive live and some edits made just before wait",
  },
  pausedMeta: {
    defaultMessage: "We keep trying by ourselves.",
    id: "WkRr11BT43",
    description: "Foot of the connection card while teammates' changes don't arrive live",
  },
  backTitle: {
    defaultMessage: "You're back online",
    id: "yNi+e7pnR2",
    description: "Title of the connection card once the connection is back and no edit waited",
  },
  backBody: {
    defaultMessage: "Everything works again.",
    id: "PBfXqGiKh5",
    description: "Connection card once the connection is back and no edit waited",
  },
  backSentTitle: {
    defaultMessage: "You're back, and so are your edits",
    id: "Rc5RSf4HEU",
    description: "Title of the connection card once every edit made offline is saved",
  },
  backSentBody: {
    defaultMessage:
      "{count, plural, one {The edit you made offline is saved.} other {All # edits you made offline are saved.}}",
    id: "JNNOS2JfYV",
    description: "Connection card once every edit made offline is saved",
  },
  backSendingBody: {
    defaultMessage:
      "{count, plural, one {We are sending the edit you made offline.} other {We are sending the # edits you made offline.}}",
    id: "C8wRrGpADV",
    description: "Connection card while edits made offline are being sent",
  },
  backRefusedBody: {
    defaultMessage:
      "{count, plural, one {# edit wasn't saved, because the string changed or can't be edited any more. Your text is kept. Open its file to choose what to do.} other {# edits weren't saved, because the strings changed or can't be edited any more. Your texts are kept. Open their files to choose what to do.}}",
    id: "RHBgJtmqLY",
    description:
      "Connection card when the server didn't take some edits made offline. The file's header lists them",
  },
});

/** The page shown when another page can't open. */
export const connectionPageMessages = defineMessages({
  offlineTitle: {
    defaultMessage: "{page} needs the internet",
    id: "nUGC4UVMSH",
    description:
      "Title of a page that can't open without internet. {page} is its name, such as Jobs",
  },
  offlineTitleUnnamed: {
    defaultMessage: "This page needs the internet",
    id: "/fMWph5I1J",
    description: "Title of a page that can't open without internet",
  },
  offlineBody: {
    defaultMessage: "It opens by itself when you're back.",
    id: "YmyKAYyTGx",
    description: "Under the title of a page that can't open without internet",
  },
  outageBody: {
    defaultMessage: "Your internet works, the problem is on our side.",
    id: "lx11dYFeHB",
    description: "Under the title of a page that can't open because our servers don't answer",
  },
  kept: {
    defaultMessage:
      "{count, plural, one {Your # edit is safe in this browser.} other {Your # edits are safe in this browser.}}",
    id: "o1Od5AL3bX",
    description:
      "On a page that can't open, about edits stored in this browser until they can be sent",
  },
  inTab: {
    defaultMessage:
      "{count, plural, one {# edit exists only in this tab, so keep it open.} other {# edits exist only in this tab, so keep it open.}}",
    id: "dTdjUAl8u3",
    description: "On a page that can't open, about edits that are lost when the tab closes",
  },
  goBack: {
    defaultMessage: "Back to where I was",
    id: "nWPS3D0ukG",
    description: "Button on a page that can't open, back to the page that was open before",
  },
});
