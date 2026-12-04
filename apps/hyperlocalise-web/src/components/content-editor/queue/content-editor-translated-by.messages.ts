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

export const contentEditorTranslatedByMessages = defineMessages({
  agent: {
    defaultMessage: "Agent",
    id: "8C+frVtyEL",
    description:
      "CAT queue 'Translated by' filter option: strings whose current translation the AI agent or an AI translation job wrote",
  },
  members: {
    defaultMessage: "Members",
    id: "mSCDiOkykV",
    description: "CAT queue 'Translated by' filter: heading above the workspace members to pick",
  },
  jobs: {
    defaultMessage: "Jobs",
    id: "x+yn2i5fPu",
    description:
      "CAT queue 'Translated by' filter: heading above the project's recent jobs to pick",
  },
  untitledJob: {
    defaultMessage: "Job {id}",
    id: "+l+0DkqAPT",
    description:
      "CAT queue 'Translated by' filter: label for a job with no title; {id} is the end of its id",
  },
  loading: {
    defaultMessage: "Loading…",
    id: "ofpnIFeNnM",
    description: "CAT queue 'Translated by' filter: shown while members and jobs load",
  },
});
