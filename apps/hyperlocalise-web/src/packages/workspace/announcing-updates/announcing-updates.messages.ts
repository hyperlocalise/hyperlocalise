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

export const announcingUpdatesMessages = defineMessages({
  title: {
    defaultMessage: "What's new",
    id: "X/qKA8S/Ja",
    description: "Button and title of the list with recent changes in the product",
  },
  unread: {
    defaultMessage: "You have not seen this yet",
    id: "MXaP2JKIOK",
    description: "Screen reader text for the dot beside a product update someone has not seen",
  },
  hasUnread: {
    defaultMessage: "There are updates you have not seen",
    id: "dK2BYWl2Sq",
    description: "Screen reader text for the dot on the button that opens the What's new list",
  },
  forManagers: {
    defaultMessage: "For localization managers",
    id: "Losf1hB9wz",
    description: "Says whose updates the What's new list shows",
  },
  forDevelopers: {
    defaultMessage: "For developers",
    id: "i3RuX2OHAX",
    description: "Says whose updates the What's new list shows",
  },
  forTranslators: {
    defaultMessage: "For translators and reviewers",
    id: "2ysA2LDezK",
    description: "Says whose updates the What's new list shows",
  },
  allReleaseNotes: {
    defaultMessage: "All release notes",
    id: "VIRyEnIGLe",
    description: "Link from the What's new list to every release note in the documentation",
  },
  newFeature: {
    defaultMessage: "New",
    id: "cXVufFzmKW",
    description: "Mark beside a feature in the menu that was added a few days ago",
  },
});

export const audienceMessages = {
  manager: announcingUpdatesMessages.forManagers,
  developer: announcingUpdatesMessages.forDevelopers,
  translator: announcingUpdatesMessages.forTranslators,
  vendor: announcingUpdatesMessages.forTranslators,
} as const;
