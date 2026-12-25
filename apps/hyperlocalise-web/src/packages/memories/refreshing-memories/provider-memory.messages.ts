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

export const refreshingMemoriesMessages = defineMessages({
  synced: {
    defaultMessage: "Synced",
    id: "F8DGXfsKRY",
    description: "State of a translation memory whose last read from an external TMS worked",
  },
  notSyncedYet: {
    defaultMessage: "Not synced yet",
    id: "1dE+kJR0hL",
    description: "State of a translation memory that was never read from its TMS",
  },
  lastSynced: {
    defaultMessage: "Last synced {time}",
    id: "VTZB+B0cR3",
    description:
      "When a translation memory was last read from its TMS without an error, such as Last synced 3 days ago",
  },
  signInExpired: {
    defaultMessage: "Sign-in expired",
    id: "zMccqdCcig",
    description:
      "State of a translation memory whose TMS no longer accepts the workspace's sign-in",
  },
  notConnected: {
    defaultMessage: "Not connected",
    id: "Xc71GlRfRS",
    description: "State of a translation memory whose TMS is not connected to the workspace",
  },
  couldNotSync: {
    defaultMessage: "Couldn't sync",
    id: "Jsg3zYwtCL",
    description: "State of a translation memory that could not be read from its TMS",
  },
  refresh: {
    defaultMessage: "Refresh",
    id: "V2XX4iScvK",
    description: "Button that reads a translation memory from its TMS again",
  },
  refreshed: {
    defaultMessage: "Refreshed",
    id: "8K9++S2RE9",
    description: "Shown for two seconds after a translation memory was read from its TMS again",
  },
  tryAgain: {
    defaultMessage: "Try again",
    id: "Ux64zNZkHR",
    description: "Button that reads a translation memory from its TMS again after that failed",
  },
  reconnect: {
    defaultMessage: "Reconnect",
    id: "KP966Tj3tJ",
    description: "Link to the integrations page, to connect the TMS of a translation memory again",
  },
  open: {
    defaultMessage: "Open in {provider}",
    id: "ybU+dkFiXn",
    description: "Link that opens a translation memory in its TMS, such as Crowdin",
  },
  editLive: {
    defaultMessage: "Change it in {provider}, then refresh to see the changes here.",
    id: "2UIvhKlB5M",
    description:
      "After View only. Explains where a translation memory that is read live from a TMS can be changed",
  },
  editStored: {
    defaultMessage: "It can only be changed in {provider}.",
    id: "Zv0GyGI9uj",
    description:
      "After View only. Explains where a translation memory copied from a TMS can be changed",
  },
  failedTitle: {
    defaultMessage: "Couldn't read this memory from {provider}",
    id: "lzhs70TjrH",
    description: "Title of the notice when a translation memory could not be read from its TMS",
  },
  reasonSignIn: {
    defaultMessage: "{provider} no longer accepts the workspace's sign-in.",
    id: "tLQlWNyPpn",
    description: "Why a translation memory could not be read from its TMS",
  },
  reasonNotConnected: {
    defaultMessage: "{provider} isn't connected to this workspace.",
    id: "hfH54yMy7x",
    description: "Why a translation memory could not be read from its TMS",
  },
  reasonTimeout: {
    defaultMessage: "{provider} took too long to answer.",
    id: "Iw5+ScOYVN",
    description: "Why a translation memory could not be read from its TMS",
  },
  reasonUnreachable: {
    defaultMessage: "{provider} didn't answer or reported a problem.",
    id: "m6fL7/pCgz",
    description: "Why a translation memory could not be read from its TMS",
  },
  reasonUnsupported: {
    defaultMessage: "This connection to {provider} can't read translation memories.",
    id: "wMZPcvNwKq",
    description: "Why a translation memory could not be read from its TMS",
  },
  reasonOther: {
    defaultMessage: "Something went wrong on the way.",
    id: "LU8SL0eIPg",
    description:
      "Why a translation memory could not be read from its TMS, when the cause is not known",
  },
  outOfDate: {
    defaultMessage: "What you see may be out of date.",
    id: "5d4lNTnuB/",
    description:
      "Warning after a translation memory could not be read from its TMS, while an earlier copy still shows",
  },
  askAdmin: {
    defaultMessage: "Ask a workspace admin to reconnect {provider}.",
    id: "pROmYvlDJ9",
    description: "Shown instead of the Reconnect link to people who may not change integrations",
  },
  entriesTitle: {
    defaultMessage: "The entries stay in {provider}",
    id: "EswiUotcsI",
    description:
      "Title in place of the entries of a translation memory that is read live from a TMS",
  },
  entriesDescription: {
    defaultMessage: "Open this memory in {provider} to browse or change its entries.",
    id: "Kr7rV90Yg2",
    description: "Explains why a translation memory that is read live from a TMS lists no entries",
  },
});
