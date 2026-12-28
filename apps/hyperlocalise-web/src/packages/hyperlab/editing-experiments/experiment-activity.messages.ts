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

export const experimentActivityMessages = defineMessages({
  statusActive: {
    defaultMessage: "On",
    id: "pqlWRAaR3+",
    description: "Experiment status active",
  },
  activityEmpty: {
    defaultMessage: "No activity yet",
    id: "DaK8xBu59s",
    description: "Empty state of the activity tab",
  },
  activityForbidden: {
    defaultMessage: "Only workspace operators can see activity.",
    id: "mqtFXtk0/l",
    description: "Shown when the member may not read activity",
  },
  activityCreated: {
    defaultMessage: "{actor} created the experiment",
    id: "K/ojByFj1K",
    description: "Activity entry",
  },
  activityUpdated: {
    defaultMessage: "{actor} changed the experiment",
    id: "br9gV78u1Y",
    description: "Activity entry",
  },
  activityVariants: {
    defaultMessage: "{actor} changed the versions",
    id: "+L1WZWjz/S",
    description: "Activity entry",
  },
  activityFlags: {
    defaultMessage: "{actor} changed the flags",
    id: "rBwwRQ257s",
    description: "Activity entry",
  },
  activityContent: {
    defaultMessage: "{actor} changed the linked content",
    id: "mbnBMMWK/Z",
    description: "Activity entry",
  },
  activityStatus: {
    defaultMessage: "{actor} set the status to {status}",
    id: "7y4zfME2gs",
    description: "Activity entry. status is Draft, On or Archived",
  },
  someone: {
    defaultMessage: "Someone",
    id: "RIEpLWtYbX",
    description: "Used when the person who made a change is unknown",
  },
  loadMore: {
    defaultMessage: "Show more",
    id: "MtRwVasWZA",
    description: "Button that loads older activity",
  },
});
