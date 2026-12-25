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

export const notificationPreferencesFormMessages = defineMessages({
  sectionTitle: {
    defaultMessage: "Notifications",
    id: "ThGy8XF2yq",
    description: "Section heading for notification preferences on account settings",
  },

  emailEnabledLabel: {
    defaultMessage: "Email",
    id: "Mw2w8+8mJv",
    description: "Label of the switch that turns notification emails on",
  },
  emailEnabledDescription: {
    defaultMessage:
      "What you have not read in the Inbox. Grouped sends one email every 15 minutes.",
    id: "O54P0vOMb3",
    description: "Description of the switch that turns notification emails on",
  },
  emailFormatLabel: {
    defaultMessage: "When emails are sent",
    id: "9Yut/uSdvr",
    description: "Name of the choice between one email for several updates and one for each",
  },
  formatDigest: {
    defaultMessage: "Grouped",
    id: "IxpM6Lbx4p",
    description: "Notification email choice: one email for the updates of the last minutes",
  },
  formatImmediate: {
    defaultMessage: "Right away",
    id: "gWm3e8UyRC",
    description: "Notification email choice: one email for each update",
  },
  saveError: {
    defaultMessage: "Couldn't save the notification preferences.",
    id: "6ji9/KPP7j",
    description: "Toast when notification preferences fail to save",
  },
  projectSaveError: {
    defaultMessage: "Couldn't save the choice for {project}.",
    id: "wqKQ+djJW4",
    description: "Shown when the notification setting of one project could not be saved",
  },
  projectsLoadError: {
    defaultMessage: "Couldn't load your projects.",
    id: "IebnjaIANa",
    description: "Shown in the notification settings when the list of projects could not be loaded",
  },
  loading: {
    defaultMessage: "Loading your notification settings…",
    id: "80e9CNQ4zq",
    description: "Shown while the notification settings load",
  },
  loadError: {
    defaultMessage: "Couldn't load the notification preferences.",
    id: "iNOibKsuM8",
    description: "Error when notification preferences fail to load",
  },
});
