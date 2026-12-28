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

export const experimentStatusMessages = defineMessages({
  statusDraft: {
    defaultMessage: "Draft",
    id: "he5Mu8XAgG",
    description: "Experiment status draft",
  },
  statusArchived: {
    defaultMessage: "Archived",
    id: "m9qaahMbE0",
    description: "Experiment status archived",
  },
  stateScheduled: {
    defaultMessage: "Scheduled",
    id: "5erX15kuU3",
    description: "Experiment state: turned on, waiting for its start time",
  },
  stateRunning: {
    defaultMessage: "Running",
    id: "FLqbh9ChEv",
    description: "Experiment state: visitors are getting it now",
  },
  stateEnded: {
    defaultMessage: "Ended",
    id: "KzBo2fGeFh",
    description: "Experiment state: past its end time",
  },
});
