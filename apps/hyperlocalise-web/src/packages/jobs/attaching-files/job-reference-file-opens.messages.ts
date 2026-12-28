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

export const jobReferenceFileOpensMessages = defineMessages({
  nobody: {
    defaultMessage: "Nobody has opened it yet",
    id: "iMR/lRsAVi",
    description:
      "Under a reference file's name on a job's page, for managers. Opening is reading the file in the editor or downloading it",
  },
  openedBy: {
    defaultMessage: "Opened by {opened} of {total}",
    id: "34ZZlvM4Ob",
    description:
      "Button under a reference file's name on a job's page, for managers. {total} is how many people have the job, {opened} how many of them opened the file. It lists them",
  },
  everyone: {
    defaultMessage: "Opened by everyone on this job",
    id: "/blKkZHDpr",
    description:
      "Button under a reference file's name on a job's page, when all people who have the job opened it. It lists them",
  },
  openedByOthers: {
    defaultMessage: "Opened by {count, plural, one {# person} other {# people}}",
    id: "R4CfN7mkdP",
    description:
      "Button under a reference file's name on a job's page, when nobody has the job yet but people opened the file. It lists them",
  },
  title: {
    defaultMessage: "Who opened {name}",
    id: "cFtZrm5nP/",
    description:
      "Title of the list of people who opened a reference file. {name} is the file's name",
  },
  description: {
    defaultMessage: "In the editor or as a download. Only managers and the job's creator see this.",
    id: "v7jsojyL0r",
    description:
      "Under the title of the list of people who opened a reference file: what counts as opening, and who can see the list",
  },
  waiting: {
    defaultMessage: "Not opened yet",
    id: "ukD0vZPNdp",
    description: "Heading over the people on the job who have not opened the reference file",
  },
  opened: {
    defaultMessage: "Opened",
    id: "bsUH4+00fM",
    description:
      "Heading over the people on the job who opened the reference file, each with when they first did",
  },
  others: {
    defaultMessage: "Others who opened it",
    id: "qn3Whinmbt",
    description:
      "Heading over people who opened the reference file but don't have the job, such as someone who had it before",
  },
});
