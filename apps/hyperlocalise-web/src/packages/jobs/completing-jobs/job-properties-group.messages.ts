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

export const jobPropertiesGroupMessages = defineMessages({
  propertiesHeading: {
    defaultMessage: "Properties",
    id: "YzeA1Ot+Qo",
    description: "Heading for the job detail properties sidebar card",
  },
  needsYou: {
    defaultMessage: "Needs you",
    id: "9Y6myNJbxJ",
    description: "Label beside a job's status when the person who reads it has to do something",
  },
  readyToFinish: {
    defaultMessage: "Ready to finish",
    id: "qI6LKLMIfe",
    description: "Label beside a job's status when nothing stops its owner from marking it done",
  },
  startedIt: {
    defaultMessage: "Started it",
    id: "tGld6/UKbi",
    description: "After the name of the person who gave the agent a job, in the job's side panel",
  },
});
