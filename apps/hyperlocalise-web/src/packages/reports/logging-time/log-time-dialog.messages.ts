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

export const logTimeDialogMessages = defineMessages({
  chooseLanguage: {
    id: "TMFHZf5Az+",
    defaultMessage: "Choose a language",
    description: "Placeholder of the language field in the log time dialog",
  },
  chooseTask: {
    id: "5muQgIw5tE",
    defaultMessage: "Choose a job",
    description: "Placeholder of the job field in the log time dialog",
  },
  dialogDescription: {
    id: "R5HEod3mv0",
    defaultMessage:
      "Record time spent on a job. You can change or remove your entries from the job's report.",
    description: "Description in the log time dialog",
  },
  dialogTitle: {
    id: "QPwbASMJqd",
    defaultMessage: "Log time",
    description: "Title of the dialog for logging time",
  },
  languageColumn: {
    id: "wNTnMH8vtk",
    defaultMessage: "Language",
    description: "Column heading: the target language",
  },
  languageRequired: {
    id: "5L/KNEfl5D",
    defaultMessage: "Choose a language.",
    description: "Error when no language is chosen",
  },
  nativeTaskRequired: {
    id: "yMLmRPyV8w",
    defaultMessage: "Time can only be logged on jobs created in Hyperlocalise.",
    description: "Error when time is logged on a job from a connected TMS",
  },
  save: {
    id: "XgEDOt4cQC",
    defaultMessage: "Log time",
    description: "Button that saves the logged time",
  },
  saveFailed: {
    defaultMessage: "Couldn't log the time",
    id: "SbCz6zez3T",
    description: "Title of the notice when time could not be logged",
  },
  stepColumn: {
    id: "G483RkGMWe",
    defaultMessage: "Step",
    description: "Column heading: the step",
  },
  taskColumn: {
    id: "Bpj2PrY4mV",
    defaultMessage: "Job",
    description: "Column heading: the job",
  },
  taskRequired: {
    id: "ptgIgnGdn9",
    defaultMessage: "Choose a job.",
    description: "Error when no job is chosen",
  },
  timeInvalid: {
    defaultMessage: "Enter a time up to 24 hours, such as 1h 30m or 45m.",
    id: "B0inPkWHrv",
    description: "Error when the time in the Log time dialog can't be read. Keep 1h 30m and 45m",
  },
  date: {
    id: "7hvZqJJjAI",
    defaultMessage: "Date",
    description: "Label of the date the work was done",
  },
  note: {
    id: "WeOIzTovo9",
    defaultMessage: "Note",
    description: "Label of the optional note",
  },
  notePlaceholder: {
    defaultMessage: "Add a note…",
    id: "yjUDTFf6tY",
    description: "Placeholder of the note in the Log time dialog",
  },
  time: {
    defaultMessage: "Time",
    id: "mVal7joDa0",
    description: "Label of the time spent in the Log time dialog, typed such as 1h 30m",
  },
  today: {
    defaultMessage: "Today",
    id: "Nea29p/RwK",
    description: "Value of the date in the Log time dialog when it is today",
  },
});
