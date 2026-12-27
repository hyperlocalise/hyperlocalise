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

export const jobReferenceFilesMessages = defineMessages({
  title: {
    defaultMessage: "Reference files",
    id: "q6yNOB5/af",
    description:
      "Heading over the files a manager gives the people doing a job to read, such as a brief. They are not translated",
  },
  description: {
    defaultMessage: "To read, not to translate. Every step of this job has them.",
    id: "g3Ok2oEmpw",
    description:
      "Under the Reference files heading on a job's page. Steps are the jobs that follow each other, such as translate and proofread",
  },
  descriptionForReaders: {
    defaultMessage:
      "To read, not to translate. Every step of this job has them. Managers see who opened a file.",
    id: "lWsG2K+afk",
    description:
      "Under the Reference files heading on a job's page, for people who do the job. Steps are the jobs that follow each other, such as translate and proofread",
  },
  newJobsHint: {
    defaultMessage: "To read, not to translate. Every job you create here gets them.",
    id: "sURfaWEmyQ",
    description: "Under the heading of the reference files picked in the create job dialog",
  },
  add: {
    defaultMessage: "Add reference files",
    id: "hZ/OUgolgG",
    description: "Button that opens the file picker to add files for people to read with a job",
  },
  adding: {
    defaultMessage: "Adding files",
    id: "9eIM8pkDxq",
    description: "On the button while reference files upload to a job",
  },
  addedBy: {
    defaultMessage: "{size}, added by {name}",
    id: "AGXXbHojvR",
    description: "Under a reference file's name: its size and who added it",
  },
  download: {
    defaultMessage: "Download {name}",
    id: "N1zj2mLZCT",
    description: "Label for screen readers on the button that downloads a reference file",
  },
  loadFailed: {
    defaultMessage: "Couldn't load the reference files.",
    id: "qZMsPFUR9r",
    description: "Error on a job's page",
  },
  uploadFailed: {
    defaultMessage: "Couldn't upload {name}. Try again.",
    id: "D+CaMRx8rL",
    description: "Error after a reference file did not upload. {name} is the file's name",
  },
  addFailed: {
    defaultMessage: "Couldn't add {name} to the job. Try again.",
    id: "X6wb+esaBQ",
    description: "Error after a reference file uploaded but was not added to the job",
  },
  downloadFailed: {
    defaultMessage: "Couldn't download {name}. Try again.",
    id: "xAKpfDQs87",
    description: "Error after a reference file did not download",
  },
  removeFailed: {
    defaultMessage: "Couldn't remove {name}. Try again.",
    id: "QQBMXvNFOw",
    description: "Error after a reference file was not removed from a job",
  },
  removeTitle: {
    defaultMessage: "Remove {name}?",
    id: "K3ljAqYY/a",
    description: "Title of the dialog that confirms removing a reference file from a job",
  },
  removeDescription: {
    defaultMessage: "It's removed from every step of this job.",
    id: "m72hR5PU8p",
    description: "Text of the dialog that confirms removing a reference file from a job",
  },
  removeConfirm: {
    defaultMessage: "Remove file",
    id: "ULbw4vbSFq",
    description: "Button that confirms removing a reference file from a job",
  },
  notAttached: {
    defaultMessage:
      "{count, plural, one {{name} was not added to the jobs. Add it on each job's page.} other {# reference files were not added to the jobs. Add them on each job's page.}}",
    id: "8BGyKmSttR",
    description:
      "Warning after New job made the jobs but could not add some of the reference files. {name} is the name of the only one",
  },
  added: {
    defaultMessage: "{count, plural, one {Reference file added} other {# reference files added}}",
    id: "8un0BCQWDz",
    description: "Toast after New job could not add some reference files, and trying again worked",
  },
  addedSome: {
    defaultMessage: "{succeeded} of {total} reference files added.",
    id: "O8kNsE+89g",
    description: "Title when some reference files were not added. A Try again button follows",
  },
  addedNone: {
    defaultMessage:
      "Couldn't add {count, plural, one {the reference file} other {# reference files}}.",
    id: "a9EnHQWI66",
    description: "Title when no reference file was added. A Try again button follows",
  },
  uploadStopped: {
    defaultMessage: "Stopped. No jobs were created.",
    id: "F842Drpamv",
    description:
      "In the footer of New job, after the person stops while it still uploads the reference files",
  },
});
