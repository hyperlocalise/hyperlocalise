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

export const myTeamMessages = defineMessages({
  pageLabel: {
    defaultMessage: "My team",
    id: "qhg28Cet9W",
    description: "Label above a vendor team's name on the My team page",
  },
  description: {
    defaultMessage:
      "Invite the translators and reviewers who work for you. Each person you invite uses one of the workspace's seats, and sees only the jobs given to them.",
    id: "2DcB6mVdTE",
    description: "Description on the My team page",
  },
  invite: {
    defaultMessage: "Invite person",
    id: "Z3yaJRIn/0",
    description: "Button to invite someone into the vendor team",
  },
  loadFailed: {
    defaultMessage: "Couldn't load your team.",
    id: "2KMCXLLsm9",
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
      "They leave the workspace and can no longer work on the jobs given to them. Their finished work stays. An invitation they haven't accepted yet is cancelled.",
    id: "uTc9kyWp/L",
    description: "What removing someone from the vendor team does",
  },
  removeWarning: {
    defaultMessage: "To bring them back, you need to invite them again.",
    id: "HPg1mRvOlD",
    description: "Warning in the question before removing someone from the vendor team",
  },
  removeConfirm: {
    defaultMessage: "Remove from team",
    id: "ZDf3wsByG5",
    description: "Button that removes someone from the vendor team, in the question before it",
  },
  removeFailed: {
    defaultMessage: "Couldn't remove them from the team",
    id: "r1l8Cb03g0",
    description: "Error removing someone from the vendor team",
  },
  inviteTitle: {
    defaultMessage: "Invite to your team",
    id: "puWwiiaT3Y",
    description: "Vendor team invite dialog title",
  },
  inviteDescription: {
    defaultMessage: "They get an email to join the workspace and see only the jobs you give them.",
    id: "MfGuIFjwen",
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
  roleTranslatorHelp: {
    defaultMessage: "Translates in the jobs given to them.",
    id: "XaBimSqRvZ",
    description: "What a translator can do, under the role in the vendor team's invite dialog",
  },
  roleReviewerHelp: {
    defaultMessage: "Translates and approves translations in the jobs given to them.",
    id: "2IN8PZ0YQp",
    description: "What a reviewer can do, under the role in the vendor team's invite dialog",
  },
  emailInvalid: {
    defaultMessage: "Enter one email address, such as name@company.com.",
    id: "3nmq4XzxyX",
    description: "Error under the email in the vendor team's invite dialog",
  },
  send: {
    defaultMessage: "Send invitation",
    id: "olFxvdB6Fv",
    description: "Send invitation button",
  },
  invitationSent: {
    defaultMessage: "Invitation sent",
    id: "vlJkMtA7FV",
    description:
      "Shown for two seconds on the row of someone who was just invited to the vendor team",
  },
  inviteFailed: {
    defaultMessage: "Couldn't send the invitation.",
    id: "G4TWma+wbf",
    description: "Error inviting someone to the vendor team",
  },
});
