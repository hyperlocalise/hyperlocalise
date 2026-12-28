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

export const inviteMemberDialogMessages = defineMessages({
  emails: {
    defaultMessage: "Email addresses",
    id: "3xWfKktJAg",
    description: "Names the field of the Invite member dialog for one or more email addresses",
  },
  emailsPlaceholder: {
    defaultMessage: "name@company.com, or paste several",
    id: "NJCTZfjEI+",
    description: "Placeholder of the email field of the Invite member dialog",
  },
  emailRequired: {
    defaultMessage: "Enter an email address.",
    id: "WaInStePlT",
    description: "Error of the Invite member dialog when no email address is entered",
  },
  emailInvalid: {
    defaultMessage: "{emails} can't be an email address.",
    id: "ZB/2iaN7KY",
    description:
      "Error of the Invite member dialog. {emails} lists what was typed that isn't an address",
  },
  send: {
    defaultMessage:
      "{count, plural, =0 {Send invitation} one {Send invitation} other {Send # invitations}}",
    id: "xVoj5zgGU8",
    description: "Button of the Invite member dialog",
  },
  people: {
    defaultMessage: "{count, plural, one {# person} other {# people}}",
    id: "rHfaews8rn",
    description: "Beside the buttons of the Invite member dialog: how many people are invited",
  },
  failed: {
    defaultMessage: "Couldn't invite {count, plural, one {# person} other {# people}}",
    id: "miYVEvLtxb",
    description: "Shown in the Invite member dialog when some or all invitations failed",
  },
  chooseTeam: {
    defaultMessage: "Choose a team",
    id: "GR/588jRnz",
    description: "Placeholder of the team field of the Invite member dialog",
  },
  tooMany: {
    defaultMessage:
      "{seats, plural, one {Only # of these {people, number} people fits in the plan.} other {Only # of these {people, number} people fit in the plan.}} The others stay in this box.",
    id: "9dMlh+HFxf",
    description:
      "Warning in the dialog that invites people, when more email addresses are entered than there are seats left. 'This box' is the field with their addresses",
  },
});
