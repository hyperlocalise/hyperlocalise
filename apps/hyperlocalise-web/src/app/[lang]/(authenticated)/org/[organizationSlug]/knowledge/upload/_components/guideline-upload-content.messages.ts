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

export const guidelineUploadContentMessages = defineMessages({
  assignPartial: {
    defaultMessage:
      "Guideline saved and added to {succeeded} of {total} projects. {reason} You can add the rest from the guideline.",
    id: "uZIjMjOjpI",
    description:
      "Toast when a new guideline is saved but some projects could not be added. {reason} is a sentence with the first failure",
  },
  assignFailed: {
    defaultMessage: "Couldn't assign this guideline to the selected projects.",
    id: "3J7XfEmQE5",
    description: "Error when attaching a new guideline to projects fails",
  },
  assignStopped: {
    defaultMessage:
      "Stopped. Guideline saved and added to {succeeded} of {total} projects. You can add the rest from the guideline.",
    id: "0lrKjE5v5c",
    description: "Toast after the person stops adding a new guideline to projects part way",
  },
});
