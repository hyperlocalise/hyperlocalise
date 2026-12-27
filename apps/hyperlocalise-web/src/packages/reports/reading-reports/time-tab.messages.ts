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
"use client";

import { defineMessages } from "react-intl";

export const timeTabMessages = defineMessages({
  timeLogged: {
    id: "TPSJDoFsCd",
    defaultMessage: "Time logged",
    description: "Time card: time people logged in the dates",
  },
  peopleWhoLogged: {
    id: "ZyLqw2lEMQ",
    defaultMessage: "People who logged time",
    description: "Time card: how many people logged time",
  },
  acrossTasks: {
    id: "3+dB7t9KWG",
    defaultMessage: "{count, plural, one {Across # job} other {Across # jobs}}",
    description: "Detail under the people card: how many jobs the time was logged on",
  },
  automatedTime: {
    id: "0qOhoeNpmX",
    defaultMessage: "Automated step run time",
    description: "Time card: how long automated steps ran",
  },
  runs: {
    id: "p5EM7xOnW0",
    defaultMessage: "{count, plural, one {# run} other {# runs}}",
    description: "Detail under the automated time card",
  },
  automatedFiltersNote: {
    id: "0iQ8fkWkML",
    defaultMessage:
      "Automated run time follows the dates and project only, not the job or language chosen.",
    description: "Note on the automated time card while a job or language filter is set",
  },
  logTime: {
    id: "H3ZP4+H6tz",
    defaultMessage: "Log time",
    description: "Button that opens the dialog for logging time",
  },
  taskStepColumn: {
    id: "XgdPz28kUf",
    defaultMessage: "Job step",
    description: "Column heading: what the job is for (translate, post-edit or proofread)",
  },
  costedAsColumn: {
    id: "Ha6BP/uMb2",
    defaultMessage: "Costed as",
    description:
      "Column heading: the step the logged time is priced as, translation or review, beside the job's own step",
  },
  timeColumn: {
    id: "AJN5fd5AW+",
    defaultMessage: "Time logged",
    description: "Column heading: time logged",
  },
  peopleColumn: {
    id: "xbjKfHbYFk",
    defaultMessage: "People",
    description: "Column heading: how many people logged time",
  },
  deletedTask: {
    id: "HmDmqdaU3G",
    defaultMessage: "Deleted job",
    description: "A job that no longer exists",
  },
  tableLabel: {
    id: "waQdVj1N2F",
    defaultMessage: "Time logged by job",
    description: "Accessible name of the logged time table",
  },
  noTime: {
    id: "e9TWkneAZC",
    defaultMessage: "No time was logged in these dates.",
    description: "Shown when nobody logged time",
  },
});
