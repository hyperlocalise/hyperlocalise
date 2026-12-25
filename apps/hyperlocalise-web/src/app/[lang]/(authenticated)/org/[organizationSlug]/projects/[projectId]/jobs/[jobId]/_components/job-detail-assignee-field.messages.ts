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

export const jobDetailAssigneeFieldMessages = defineMessages({
  loadMembersFailed: {
    defaultMessage: "Couldn't load assignable members",
    id: "5PG+VBWgIw",
    description: "Error when job assignee member list fails to load",
  },
  loadFailed: {
    defaultMessage: "Couldn't load who this job can be given to.",
    id: "sw4R7jFBTq",
    description: "Error when the list of people a job can be given to fails to load",
  },
  unassigned: {
    defaultMessage: "Unassigned",
    id: "FlKUTB/6A0",
    description: "Label when a native job has no owner",
  },
  notHandedOut: {
    defaultMessage: "Not handed out",
    id: "f24Kokxqli",
    description:
      "A vendor team manager's option that gives a team task back to the team, with no person",
  },
  outsideTeam: {
    defaultMessage: "Someone not in the team's list",
    id: "/t9gruUZ70",
    description:
      "Owner shown to a vendor team manager when the task's owner has left the team or can no longer be handed tasks",
  },
});
