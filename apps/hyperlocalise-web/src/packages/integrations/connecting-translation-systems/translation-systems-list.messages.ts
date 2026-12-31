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
"use client";

import { defineMessages } from "react-intl";

export const translationSystemsListMessages = defineMessages({
  askUs: {
    defaultMessage: "Ask us",
    id: "Vk42cNf4SU",
    description:
      "Button on a translation management system that we connect on request. It opens an email to us.",
  },
  askUsAbout: {
    defaultMessage: "Ask us to connect {providerName}",
    id: "DNVHqVJOb/",
    description: "Name of the Ask us button for screen readers",
  },
  adminsCanAsk: {
    defaultMessage: "Admins can ask us",
    id: "IvdEErSX7V",
    description:
      "Instead of the Ask us button, for people who may not connect services to the workspace",
  },
  viewProjects: {
    defaultMessage: "View projects",
    id: "umhjXIiCiC",
    description: "Button label linking to native TMS projects",
  },
  disconnectTmsTooltip: {
    defaultMessage: "Disconnect the current TMS to switch providers.",
    id: "tSnciLV1cq",
    description: "Tooltip when another TMS provider blocks connecting this one",
  },
  disconnectTmsDialogTitle: {
    defaultMessage: "Disconnect {providerName}?",
    id: "BX0DlJwbY+",
    description: "Title for the external TMS disconnect confirmation dialog",
  },
  disconnectTmsDialogTitleFallback: {
    defaultMessage: "TMS provider",
    id: "dY8L59VF27",
    description: "Fallback provider name in the TMS disconnect dialog title",
  },
  disconnectTmsDialogDescription: {
    defaultMessage:
      "Its projects and jobs are no longer shown here, and translations can't be saved to it. Nothing is deleted in {providerName}.",
    id: "nGvsw1BQXg",
    description: "Description for the external TMS disconnect confirmation dialog",
  },
  disconnectTmsDialogWarning: {
    defaultMessage: "To connect again, you need to sign in or enter the key again.",
    id: "8vAXyLemcJ",
    description: "Warning in the external TMS disconnect confirmation dialog",
  },
  disconnect: {
    defaultMessage: "Disconnect",
    id: "N7/t3ClUb/",
    description: "Button that disconnects a TMS which is turned off for the workspace",
  },
  disconnectTmsConfirm: {
    defaultMessage: "Disconnect {providerName}",
    id: "EAFThIrzMi",
    description: "Button that disconnects the external TMS, in the confirmation dialog",
  },
  disconnectTmsFailed: {
    defaultMessage: "Couldn't disconnect {providerName}",
    id: "zitc8jM4LK",
    description:
      "Message in the confirm dialog when disconnecting a translation management system failed",
  },
  saveTmsFailed: {
    defaultMessage: "Couldn't save the {providerName} connection",
    id: "dmUksUu2cn",
    description:
      "Title of the message shown when saving a connection to a translation management system failed",
  },
});
