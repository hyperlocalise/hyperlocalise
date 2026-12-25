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

export const issueRelationshipRowsMessages = defineMessages({
  remove: {
    defaultMessage: "Remove relationship",
    id: "c0wyG2sMeU",
    description: "Accessible label for the remove-relationship button",
  },
  addError: {
    defaultMessage: "Couldn't add the relationship",
    id: "wXSXIGlN5e",
    description: "Fallback toast when creating a relationship fails",
  },
  removeError: {
    defaultMessage: "Couldn't remove the relationship",
    id: "zXwfng7DaZ",
    description: "Fallback toast when removing a relationship fails",
  },
  loadError: {
    defaultMessage: "Couldn't load relationships",
    id: "wKx9yd5JVu",
    description: "Shown when the relationships list fails to load",
  },
});
