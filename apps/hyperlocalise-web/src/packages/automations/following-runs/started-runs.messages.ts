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

export const automationStartedRunsMessages = defineMessages({
  queued: {
    defaultMessage: "Run queued",
    id: "5a6sNhFyzC",
    description: "Under the Run now button, while the run it started waits to begin",
  },
  running: {
    defaultMessage: "Running now",
    id: "OrLOCm9T1c",
    description: "Under the Run now button, while the run it started is working",
  },
  finishedSoFar: {
    defaultMessage: "{done} of {count} runs finished",
    id: "KQZFtjq9T0",
    description:
      "Under the Run now button, while the runs it started for several source files are working. There are always two or more runs.",
  },
  finished: {
    defaultMessage: "{count, plural, one {Run finished} other {# runs finished}}",
    id: "OnDhtX7LXa",
    description: "Under the Run now button, once the runs it started have finished well",
  },
  failed: {
    defaultMessage: "{count, plural, one {The run failed} other {{failed} of # runs failed}}",
    id: "zMDpLP8NLM",
    description: "Under the Run now button, once the runs it started are over and some failed",
  },
  stopped: {
    defaultMessage: "{count, plural, one {The run was stopped} other {# runs were stopped}}",
    id: "S9M7e9tp9r",
    description:
      "Under the Run now button, once the runs it started are over without doing the work, because they were cancelled or skipped",
  },
  none: {
    defaultMessage: "No runs started for the selected files",
    id: "LCFI8H6jvO",
    description: "Under the Run now button, when none of the chosen source files needed a run",
  },
  showRuns: {
    defaultMessage: "{count, plural, one {See run} other {See runs}}",
    id: "fdZNNJdVD9",
    description: "Button that opens the run history of the automation at the runs just started",
  },
});
