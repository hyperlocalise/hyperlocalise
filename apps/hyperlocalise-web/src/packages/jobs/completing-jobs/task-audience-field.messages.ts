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

export const taskAudienceFieldMessages = defineMessages({
  taskAudienceLabel: {
    defaultMessage: "Who does it",
    id: "vNP3a2dpzR",
    description: "Label for the people and teams a task is for: who can claim it or be given it",
  },
  taskAudienceEntryWithRoles: {
    defaultMessage: "{name} ({roles})",
    id: "GTpdAocUMJ",
    description:
      "A person or team who can claim a task, narrowed to some workspace roles, for example 'French team (reviewer)'",
  },
  taskAudienceOnePerson: {
    defaultMessage: "One person",
    id: "Zp11b8dPVq",
    description: "Value of the task's Who does it property when the task goes to one person",
  },
  editTaskAudience: {
    defaultMessage: "Change",
    id: "s3r0xIdTHw",
    description: "Button on a task's page that opens the dialog to change who does the task",
  },
});
