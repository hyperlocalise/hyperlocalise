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

export const contentEditorKeyTaskDialogMessages = defineMessages({
  title: {
    defaultMessage: "Task for the selected strings",
    id: "GnbWa28rGR",
    description: "Title of the dialog that puts ticked strings into a task for people",
  },
  description: {
    defaultMessage:
      "{count, plural, one {The ticked string goes} other {The # ticked strings go}} into a task for people to translate and review. Hidden strings are left out.",
    id: "RqHJJ3SEei",
    description:
      "Explains what the task dialog does with the ticked strings, and how many there are",
  },
  newTask: {
    defaultMessage: "New task",
    id: "BrzIAsM6fW",
    description: "Choice: a new task in which people translate and review the ticked strings",
  },
  existingTask: {
    defaultMessage: "Open task",
    id: "gg3UVal3sn",
    description: "Choice: add the ticked strings to a task that is still open",
  },
  taskTitle: {
    defaultMessage: "Title",
    id: "VDC9TQ4+kP",
    description: "Label of the new task's title field",
  },
  languages: {
    defaultMessage: "Target languages",
    id: "CKY92Ki3HE",
    description: "Label of the new task's target languages",
  },
  dueDate: {
    defaultMessage: "Due date",
    id: "XNwWJaXXHK",
    description: "Label of the new task's due date",
  },
  taskDescription: {
    defaultMessage: "Description",
    id: "XnphOMQToc",
    description: "Label of the new task's description",
  },
  chooseTask: {
    defaultMessage: "Choose a task",
    id: "xt4UbsNMQA",
    description: "Placeholder of the list of open tasks",
  },
  loadTasksFailed: {
    defaultMessage: "Couldn't load open tasks. Close the list and open it again.",
    id: "FOeUBnewNo",
    description: "Error when the project's open tasks fail to load",
  },
  noOpenTasks: {
    defaultMessage: "This project has no open tasks made of strings.",
    id: "yUsnrwWvgz",
    description: "Empty state when the project has no open key job",
  },
  create: {
    defaultMessage: "Create task",
    id: "9yzQz73cvz",
    description: "Creates a task from the ticked strings",
  },
  add: {
    defaultMessage: "Add to task",
    id: "Yd6zPnwbRD",
    description: "Adds the ticked strings to the chosen open task",
  },
  created: {
    defaultMessage: "Task created with {count, plural, one {# string} other {# strings}}",
    id: "hHB/Gn4ywj",
    description: "Toast after a task is created from ticked strings",
  },
  added: {
    defaultMessage:
      "{count, plural, =0 {The strings were already in the task} one {# string added to the task} other {# strings added to the task}}",
    id: "slTvKimPeM",
    description: "Toast after ticked strings are added to an open task",
  },
  openTask: {
    defaultMessage: "Open task",
    id: "Xw3tIk50oO",
    description: "Toast action that opens the task's page",
  },
  failed: {
    defaultMessage: "Couldn't save the task",
    id: "FFl9X51NX0",
    description: "Fallback error when creating or adding to a task fails",
  },
  taskType: {
    defaultMessage: "What to do with the strings",
    id: "JnJcR1ZMz3",
    description:
      "Names the choice between a new task, AI translation and an open task, for screen readers",
  },
  taskTypeAi: {
    defaultMessage: "AI translation",
    id: "yqiCl8c0OT",
    description: "Choice: AI translates the ticked strings in the background",
  },
  aiDescription: {
    defaultMessage:
      "{count, plural, one {The ticked string is} other {The # ticked strings are}} translated with AI in the background. Results need review. Approved translations, locked strings and hidden strings are left as they are.",
    id: "ogYglCWKZA",
    description: "Explains what AI translation does with the ticked strings",
  },
  overwriteUnapproved: {
    defaultMessage: "Missing and not approved yet",
    id: "oVg4GOg7n7",
    description: "Option of what AI translates: also replaces translations that are not approved",
  },
  translate: {
    defaultMessage: "Translate",
    id: "oa50ttNK+t",
    description: "Starts AI translation of the ticked strings",
  },
  aiTaskTitle: {
    defaultMessage: "AI translation of {count, plural, one {# string} other {# strings}}",
    id: "VYNLQ4kVv7",
    description: "Title given to the job that translates the ticked strings with AI",
  },
  aiStarted: {
    defaultMessage:
      "Translating {count, plural, one {# string} other {# strings}}. They update as each one finishes.",
    id: "eeNMn0N1Hc",
    description: "Toast after AI translation of the ticked strings starts",
  },
  openJob: {
    defaultMessage: "Open job",
    id: "XPVACICrP4",
    description: "Toast action that opens the AI translation job's page",
  },
  aiFailed: {
    defaultMessage: "Couldn't start AI translation",
    id: "hquhViC5M3",
    description: "Fallback error when starting AI translation of the ticked strings fails",
  },
  addLanguages: {
    defaultMessage: "Add target languages",
    id: "eG0csUIzrk",
    description: "Shown while no language is chosen for the task",
  },
  dueDateValue: {
    defaultMessage: "Due {date}",
    id: "JULu0cQmPY",
    description: "When the new task is due, such as Due Dec 24",
  },
  noDueDate: {
    defaultMessage: "No due date",
    id: "x5sBqJBzVn",
    description: "Shown while the new task has no due date",
  },
  titlePlaceholder: {
    defaultMessage: "Task title",
    id: "eDzsr60t/Z",
    description: "Placeholder of the new task's title",
  },
  descriptionPlaceholder: {
    defaultMessage: "Add a description…",
    id: "YO+LCwVJy6",
    description: "Placeholder of the new task's description",
  },
  needTitle: {
    defaultMessage: "Add a title to create the task.",
    id: "VuUnr65h7E",
    description: "Beside the buttons while the new task has no title",
  },
  needLanguage: {
    defaultMessage: "Choose at least one target language.",
    id: "ECx4hsCluf",
    description: "Beside the buttons while no language is chosen",
  },
  stringCount: {
    defaultMessage: "{count, plural, one {# string} other {# strings}}",
    id: "pXBVXN/RBp",
    description: "Beside the buttons: how many strings go into the task",
  },
  stringCountHidden: {
    defaultMessage:
      "{count, plural, one {# string. A hidden one is left out.} other {# strings. Hidden ones are left out.}}",
    id: "ETopU7zJJ5",
    description:
      "Beside the buttons: how many strings go into the task, and that hidden strings don't",
  },
  translateWhich: {
    defaultMessage: "Translations",
    id: "ZsolY/jiYs",
    description: "Label for which translations AI fills in",
  },
  onlyMissing: {
    defaultMessage: "Only missing ones",
    id: "+A79CLADfW",
    description: "Option of what AI translates: only strings without a translation",
  },
  keptNote: {
    defaultMessage:
      "Results need review. Approved translations, locked strings and hidden strings stay as they are.",
    id: "lFi1nu21jg",
    description: "Explains what AI translation leaves alone",
  },
  model: {
    defaultMessage: "Model",
    id: "UPFuVVWF2s",
    description: "Label for the model that translates the strings",
  },
  task: {
    defaultMessage: "Task",
    id: "j5x4W52g5N",
    description: "Label for the open task that the strings go into",
  },
  searchTasks: {
    defaultMessage: "Search tasks…",
    id: "DSL57M7VZx",
    description: "Placeholder of the search in the list of open tasks",
  },
});
