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
    id: "PZMgbDTfVW",
    description: "Label for the people and teams a job is for: who can claim it or be given it",
  },
  taskAudienceEntryWithRoles: {
    defaultMessage: "{name} ({roles})",
    id: "letKymRV9l",
    description:
      "A person or team who can claim a job, narrowed to some workspace roles, for example 'French team (reviewer)'",
  },
  taskAudienceOnePerson: {
    defaultMessage: "One person",
    id: "fw5U8ZIOBe",
    description: "Value of the job's Who does it property when the job goes to one person",
  },
  editTaskAudience: {
    defaultMessage: "Change",
    id: "eObwd9SPXR",
    description: "Button on a job's page that opens the dialog to change who does the job",
  },
});
