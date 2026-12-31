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

export const signInsMessages = defineMessages({
  title: {
    defaultMessage: "Where you're signed in",
    id: "uyh33Em9+G",
    description: "Heading of the list of a person's browsers and desktop apps on account settings",
  },
  description: {
    defaultMessage:
      "Browsers and desktop apps signed in to your account. Sign out any you don't recognize or no longer use.",
    id: "MLRJZfwDKd",
    description: "Text under the heading of the list of a person's browsers and desktop apps",
  },
  loading: {
    defaultMessage: "Loading where you're signed in…",
    id: "Wr+95l4Lx2",
    description: "Read by screen readers while the list of browsers and desktop apps loads",
  },
  loadFailed: {
    defaultMessage: "Couldn't load where you're signed in",
    id: "dRvDsB2/NC",
    description: "Error in place of the list of browsers and desktop apps on account settings",
  },
  browserOnSystem: {
    defaultMessage: "{browser} on {system}",
    id: "CgkYra3RIi",
    description:
      "Name of a browser a person is signed in with. {browser} is such as Chrome, and {system} is such as Windows",
  },
  unknownBrowser: {
    defaultMessage: "Unknown browser",
    id: "ToR2wrz94f",
    description: "Name of a sign-in whose browser is not known",
  },
  desktopApp: {
    defaultMessage: "Hyperlocalise desktop app",
    id: "noUSWUQNNa",
    description: "Beside the name of a computer where the person is signed in to the desktop app",
  },
  signedIn: {
    defaultMessage: "Signed in {when}",
    id: "9hckztgjbH",
    description:
      "When a person signed in on a device. {when} is a time inside a sentence, such as 5 minutes ago",
  },
  current: {
    defaultMessage: "This browser",
    id: "zyH7Tc5V3g",
    description:
      "Marks the browser the person is using now in the list of where they are signed in",
  },
  signOut: {
    defaultMessage: "Sign out",
    id: "2XlXHn/iHS",
    description: "Button beside a browser or desktop app that signs it out",
  },
  signOutNamed: {
    defaultMessage: "Sign out {name}",
    id: "/d6cNyzWRN",
    description:
      "Name for screen readers of the button beside a browser or desktop app, and the button that confirms it. {name} is the device",
  },
  signOutOthers: {
    defaultMessage: "Sign out everywhere else",
    id: "zrU/yRXFfG",
    description: "Button that signs out every browser and desktop app but this one",
  },
  confirmTitle: {
    defaultMessage: "Sign out {name}?",
    id: "SZOKpINsAv",
    description: "Title of the question before a device is signed out. {name} is the device",
  },
  confirmDescription: {
    defaultMessage:
      "It can keep working for a few minutes, until it has to renew its sign-in. If it's offline, it's signed out when it reconnects.",
    id: "5avNEZMgkR",
    description: "Text of the question before one browser or desktop app is signed out",
  },
  confirmOthersTitle: {
    defaultMessage: "Sign out everywhere else?",
    id: "iBS3VTc5Sb",
    description: "Title of the question before every other browser and desktop app is signed out",
  },
  confirmOthersDescription: {
    defaultMessage:
      "This browser stays signed in. Your MCP agents are disconnected in every workspace. Other devices can keep working for a few minutes, until they have to renew their sign-in. One that's offline is signed out when it reconnects.",
    id: "cIJ/W1djIT",
    description: "Text of the question before every other browser and desktop app is signed out",
  },
  eraseUnsent: {
    defaultMessage: "Also erase changes the desktop app hasn't sent yet",
    id: "htIrRrDpGj",
    description: "Checkbox in the question before a desktop app is signed out",
  },
  unsentKept: {
    defaultMessage:
      "Files synced to the computer are deleted. Unsent changes stay there until you sign in on it again.",
    id: "8Rog05i9V/",
    description: "Under the checkbox to erase unsent changes, while it is not ticked",
  },
  unsentErased: {
    defaultMessage:
      "Files synced to the computer are deleted, and unsent changes are lost for good. Files you saved or exported stay.",
    id: "MkiDMgDumd",
    description: "Under the checkbox to erase unsent changes, while it is ticked",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "7ux84Hh5ES",
    description: "Button that keeps a browser or desktop app signed in",
  },
  signedOut: {
    defaultMessage: "Signed out",
    id: "BTKEc7G3sv",
    description: "Beside the name of a browser or desktop app for a moment after it was signed out",
  },
  signOutFailed: {
    defaultMessage: "Couldn't sign out {name}",
    id: "bsaXpQkd/x",
    description:
      "Error when a browser or desktop app could not be signed out. {name} is the device",
  },
  signOutOthersFailed: {
    defaultMessage: "Couldn't sign out every device",
    id: "2siCfdLk2z",
    description: "Error when some or all other browsers and desktop apps could not be signed out",
  },
});
