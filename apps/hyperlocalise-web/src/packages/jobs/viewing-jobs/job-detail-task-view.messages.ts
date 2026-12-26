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

export const jobDetailTaskViewMessages = defineMessages({
  descriptionHeading: {
    defaultMessage: "Description",
    id: "2XHcKlFYBF",
    description: "Heading for the job description section on the task overview tab",
  },
  descriptionReaders: {
    defaultMessage: "Everyone on this job sees this",
    id: "pduWiyg/Vn",
    description:
      "Beside the heading of a job's description, for managers only: the people doing the job read it too",
  },
  overviewTab: {
    defaultMessage: "Overview",
    id: "OhpM+OYfcF",
    description: "Tab label for the job overview panel",
  },
  filesTab: {
    defaultMessage: "Files",
    id: "TQ/NrGLhGw",
    description: "Tab label for the job source files panel",
  },
  commentsTab: {
    defaultMessage: "Comments",
    id: "iPC/1o5vbg",
    description: "Tab label for the job comments panel",
  },
  reportTab: {
    defaultMessage: "Report",
    id: "lJypQuzM0X",
    description: "Tab label for the task's own report: its words, cost, time and pricing",
  },
  addDescription: {
    defaultMessage: "Add description",
    id: "Ym36ljVso8",
    description: "Job detail action to add a description when the job has none",
  },
});
