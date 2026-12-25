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
    id: "b8a5Sr5a3d",
    defaultMessage: "Choose a task",
    description: "Placeholder of the task field in the log time dialog",
  },
  dialogDescription: {
    id: "hniRYSMwhV",
    defaultMessage:
      "Record time spent on a task. You can change or remove your entries from the task's report.",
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
    id: "FdGIEFoVOm",
    defaultMessage: "Time can only be logged on tasks created in Hyperlocalise.",
    description: "Error when time is logged on a task from a connected TMS",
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
    id: "lr+kB76/+I",
    defaultMessage: "Task",
    description: "Column heading: the task",
  },
  taskRequired: {
    id: "b3IZauSeGB",
    defaultMessage: "Choose a task.",
    description: "Error when no task is chosen",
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
