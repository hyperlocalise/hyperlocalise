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

export const workspaceJobSelectionBarMessages = defineMessages({
  membersLoadFailed: {
    defaultMessage: "Couldn't load members",
    id: "+oksY2C8qt",
    description: "Error when the bulk assign menu cannot load workspace members",
  },
  updated: {
    defaultMessage: "{count, plural, one {# job updated} other {# jobs updated}}",
    id: "RY6gqSs7mh",
    description: "In the bar for selected jobs, after a bulk assign or due date change",
  },
  cancelled: {
    defaultMessage: "{count, plural, one {# job cancelled} other {# jobs cancelled}}",
    id: "bRTZ37f7FD",
    description: "In the bar for selected jobs, after cancelling selected jobs",
  },
  deleted: {
    defaultMessage: "{count, plural, one {# job deleted} other {# jobs deleted}}",
    id: "j5Ie1SdLpL",
    description: "In the bar for selected jobs, after deleting selected jobs",
  },
  dismissed: {
    defaultMessage: "{count, plural, one {# failure dismissed} other {# failures dismissed}}",
    id: "WWrO/j8Cu7",
    description:
      "In the bar for selected jobs, after dismissing the failures of selected jobs for everyone",
  },
  dismissSkipped: {
    defaultMessage:
      "{count, plural, one {# job isn't failed any more and is still selected} other {# jobs aren't failed any more and are still selected}}",
    id: "mx9IWs9t82",
    description: "Warning after dismissing failures when some jobs were retried in the meantime",
  },
  cancelledWithLater: {
    defaultMessage:
      "{count, plural, one {# job cancelled, counting the later jobs} other {# jobs cancelled, counting the later jobs}}",
    id: "nC1YJQXDcT",
    description:
      "In the bar for selected jobs, after cancelling selected jobs together with the later jobs the cancel also cancelled; the count includes those jobs",
  },
  notFoundSkipped: {
    defaultMessage:
      "{count, plural, one {# job wasn't found. It may have been deleted} other {# jobs weren't found. They may have been deleted}}",
    id: "xI+7C5yyyt",
    description:
      "Warning after a bulk action when some selected jobs no longer exist or are out of reach",
  },
  ownerSkipped: {
    defaultMessage:
      "{count, plural, one {# job can't be given to this person and is still selected} other {# jobs can't be given to this person and are still selected}}",
    id: "fK9ghpgd1x",
    description:
      "Warning after a bulk assign when the chosen member cannot hold some of the selected jobs",
  },
  tmsSkipped: {
    defaultMessage:
      "{count, plural, one {# job is from a connected TMS and is still selected} other {# jobs are from a connected TMS and are still selected}}",
    id: "umkzRN5g9C",
    description: "Warning after a bulk change when some selected jobs come from a connected TMS",
  },
  updateSkipped: {
    defaultMessage:
      "{count, plural, one {# job couldn't take this change and is still selected} other {# jobs couldn't take this change and are still selected}}",
    id: "VCQH9APoU5",
    description:
      "Warning after a bulk assign or due date change when some jobs could not be changed",
  },
  cancelSkipped: {
    defaultMessage:
      "{count, plural, one {# job was already finished and is still selected} other {# jobs were already finished and are still selected}}",
    id: "izLEWYdYz4",
    description: "Warning after a bulk cancel when some selected jobs were not open",
  },
  deleteSkipped: {
    defaultMessage:
      "{count, plural, one {# job is running or from a connected TMS and is still selected} other {# jobs are running or from a connected TMS and are still selected}}",
    id: "4UcveL+/Ux",
    description: "Warning after a bulk delete when some selected jobs could not be deleted",
  },
  stopped: {
    defaultMessage:
      "{count, plural, one {Stopped. # job was changed. The rest are still selected.} other {Stopped. # jobs were changed. The rest are still selected.}}",
    id: "Qi5ych4Pn9",
    description:
      "In the bar for selected jobs, after the person stops a bulk change to jobs part way",
  },
  actionFailed: {
    defaultMessage: "Couldn't update the selected jobs",
    id: "SC87TwYlVI",
    description: "Error when a bulk action on jobs fails",
  },
});
