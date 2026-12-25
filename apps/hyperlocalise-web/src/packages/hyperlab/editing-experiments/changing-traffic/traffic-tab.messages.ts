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

export const trafficTabMessages = defineMessages({
  save: {
    defaultMessage: "Save",
    id: "cAVXvKrNnE",
    description: "Generic save button",
  },
  saving: {
    defaultMessage: "Saving…",
    id: "twYkbdGYuC",
    description: "Pending label while a Hyperlab save is in progress",
  },
  detailsCardTitle: {
    defaultMessage: "Name and schedule",
    id: "mnbqOj7NGl",
    description: "Heading for experiment details card",
  },
  rolloutCardTitle: {
    defaultMessage: "Who sees it, and how many",
    id: "Ja/m0N2Vv1",
    description: "Heading for experiment rollout card",
  },
  rolloutHint: {
    defaultMessage: "100% means everyone in the audience can enter the test.",
    id: "g/VG7uvDiS",
    description: "Hint for experiment rollout percentage",
  },
  saveRollout: {
    defaultMessage: "Save who sees it",
    id: "D18krkXJyI",
    description: "Button to save experiment rollout settings",
  },
  saveVariantSplits: {
    defaultMessage: "Save version split",
    id: "iEVziBnq7E",
    description: "Button to save all variant rollout percentages",
  },
  changeFailed: {
    defaultMessage: "Couldn't save the change",
    id: "KaDNOHQg1Z",
    description:
      "Title of the notice when a change to an experiment, one of its versions or a flag was not saved",
  },
});
