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
  changeFailed: {
    defaultMessage: "Couldn't save the change",
    id: "KaDNOHQg1Z",
    description:
      "Title of the notice when a change to an experiment, one of its versions or a flag was not saved",
  },
  nameMissing: {
    defaultMessage: "Enter a name.",
    id: "BzKuDFOJ2I",
    description: "Under the empty name of an experiment, after a press on Save changes",
  },
  splitWrong: {
    defaultMessage: "Change the shares so that they add up to 100%.",
    id: "cvD4bRmLEZ",
    description: "Under the traffic shares of the versions, after a press on Save changes",
  },
});
