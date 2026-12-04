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

export const vendorTeamPageContentMessages = defineMessages({
  pageLabel: {
    defaultMessage: "My team",
    id: "qhg28Cet9W",
    description: "Label above a vendor team's name on the My team page",
  },
  description: {
    defaultMessage:
      "Invite the translators and reviewers who work for you. Each person you invite uses one of the workspace's seats, and sees only the tasks given to them.",
    id: "LN9vr2T97n",
    description: "Description on the My team page",
  },
  invite: {
    defaultMessage: "Invite person",
    id: "Z3yaJRIn/0",
    description: "Button to invite someone into the vendor team",
  },
  loadFailed: {
    defaultMessage: "Could not load your team.",
    id: "ksMDdmtgxe",
    description: "Error loading the vendor team",
  },
  empty: {
    defaultMessage: "No one else is in your team yet.",
    id: "5naI4AJI46",
    description: "Empty state on the My team page",
  },
  you: {
    defaultMessage: "You",
    id: "sKx/RVKpJK",
    description: "Badge for the current user",
  },
  manager: {
    defaultMessage: "Manager",
    id: "SsDDBXx9e6",
    description: "Badge for a vendor team manager",
  },
  invited: {
    defaultMessage: "Invited",
    id: "+YRUiqWboq",
    description: "Badge for a pending invitation",
  },
  roleTranslator: {
    defaultMessage: "Translator",
    id: "k7izkgssTZ",
    description: "Vendor team role translator",
  },
  roleReviewer: {
    defaultMessage: "Reviewer",
    id: "WNvARs52pt",
    description: "Vendor team role reviewer",
  },
  roleOther: {
    defaultMessage: "Other role",
    id: "wd1iJ3jhmL",
    description: "Shown for a workspace role a vendor manager cannot give",
  },
  remove: {
    defaultMessage: "Remove",
    id: "nAzDJsPk7/",
    description: "Button to remove someone from the vendor team",
  },
  removeTitle: {
    defaultMessage: "Remove {name}?",
    id: "UFttJ9xX0p",
    description: "Confirm removing someone from the vendor team",
  },
  removeDescription: {
    defaultMessage:
      "They leave the workspace and lose their tasks. Their finished work stays. An invitation that was not accepted yet is cancelled.",
    id: "3PDmS01pmn",
    description: "What removing someone from the vendor team does",
  },
  removed: {
    defaultMessage: "Removed from your team",
    id: "VDU+viYDd5",
    description: "Toast after removing someone from the vendor team",
  },
  removeFailed: {
    defaultMessage: "Could not remove them.",
    id: "4V/IM4mrlw",
    description: "Error removing someone from the vendor team",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "qz9XeGmw0N",
    description: "Cancel button",
  },
  inviteTitle: {
    defaultMessage: "Invite to your team",
    id: "puWwiiaT3Y",
    description: "Vendor team invite dialog title",
  },
  inviteDescription: {
    defaultMessage: "They get an email to join the workspace and see only the tasks you give them.",
    id: "EiFSUiTyuY",
    description: "Vendor team invite dialog description",
  },
  emailLabel: {
    defaultMessage: "Email",
    id: "9kRiV5fbSt",
    description: "Email field label",
  },
  roleLabel: {
    defaultMessage: "Role",
    id: "uHS73niAWo",
    description: "Role field label",
  },
  roleHint: {
    defaultMessage: "Reviewers can also approve translations in their tasks.",
    id: "MStlOjj0Kq",
    description: "Hint under the vendor team role field",
  },
  send: {
    defaultMessage: "Send invitation",
    id: "olFxvdB6Fv",
    description: "Send invitation button",
  },
  invitedToast: {
    defaultMessage: "Invitation sent",
    id: "U75FV1Jrsm",
    description: "Toast after inviting someone to the vendor team",
  },
  inviteFailed: {
    defaultMessage: "Could not send the invitation.",
    id: "IQixzKZ9+D",
    description: "Error inviting someone to the vendor team",
  },
});
