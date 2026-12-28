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
    defaultMessage: "Job for the selected strings",
    id: "iXiI2mIPS9",
    description: "Title of the dialog that puts ticked strings into a job for people",
  },
  description: {
    defaultMessage:
      "{count, plural, one {The ticked string goes} other {The # ticked strings go}} into a job for people to translate and review. Hidden strings are left out.",
    id: "UrxpVLXmiX",
    description:
      "Explains what the job dialog does with the ticked strings, and how many there are",
  },
  newTask: {
    defaultMessage: "New job",
    id: "jYo8fGbHEe",
    description: "Choice: a new job in which people translate and review the ticked strings",
  },
  existingTask: {
    defaultMessage: "Open job",
    id: "TWJiwCp6D0",
    description: "Choice: add the ticked strings to a job that is still open",
  },
  taskTitle: {
    defaultMessage: "Title",
    id: "qOElqizFa0",
    description: "Label of the new job's title field",
  },
  languages: {
    defaultMessage: "Target languages",
    id: "/IkhWyIlpJ",
    description: "Label of the new job's target languages",
  },
  dueDate: {
    defaultMessage: "Due date",
    id: "HrrBmclpyI",
    description: "Label of the new job's due date",
  },
  taskDescription: {
    defaultMessage: "Description",
    id: "z1iNvY5PPJ",
    description: "Label of the new job's description",
  },
  chooseTask: {
    defaultMessage: "Choose a job",
    id: "8LgHNsUwmi",
    description: "Placeholder of the list of open jobs",
  },
  loadTasksFailed: {
    defaultMessage: "Couldn't load open jobs. Close the list and open it again.",
    id: "izb6QY15H3",
    description: "Error when the project's open jobs fail to load",
  },
  noOpenTasks: {
    defaultMessage: "This project has no open jobs made of strings.",
    id: "SXxN+R+gP3",
    description: "Empty state when the project has no open key job",
  },
  create: {
    defaultMessage: "Create job",
    id: "6xU8kp5Hiz",
    description: "Creates a job from the ticked strings",
  },
  add: {
    defaultMessage: "Add to job",
    id: "/u62K460n7",
    description: "Adds the ticked strings to the chosen open job",
  },
  created: {
    defaultMessage: "Job created with {count, plural, one {# string} other {# strings}}",
    id: "eA7kZ9n1H/",
    description: "Toast after a job is created from ticked strings",
  },
  added: {
    defaultMessage:
      "{count, plural, =0 {The strings were already in the job} one {# string added to the job} other {# strings added to the job}}",
    id: "NmgVW0x4VA",
    description: "Toast after ticked strings are added to an open job",
  },
  openTask: {
    defaultMessage: "Open job",
    id: "BEd4bCmTzZ",
    description: "Toast action that opens the job's page",
  },
  failed: {
    defaultMessage: "Couldn't save the job",
    id: "x0+sx7zw3y",
    description: "Fallback error when creating or adding to a job fails",
  },
  taskType: {
    defaultMessage: "What to do with the strings",
    id: "gesHJFsuMF",
    description:
      "Names the choice between a new job, AI translation and an open job, for screen readers",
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
    id: "V7ycFPst4J",
    description: "Shown while no language is chosen for the job",
  },
  dueDateValue: {
    defaultMessage: "Due {date}",
    id: "bz04rWHWJ0",
    description: "When the new job is due, such as Due Dec 24",
  },
  noDueDate: {
    defaultMessage: "No due date",
    id: "UBpR1EMtUn",
    description: "Shown while the new job has no due date",
  },
  titlePlaceholder: {
    defaultMessage: "Job title",
    id: "CZ0dZWb1cA",
    description: "Placeholder of the new job's title",
  },
  descriptionPlaceholder: {
    defaultMessage: "Add a description…",
    id: "lincX8J//p",
    description: "Placeholder of the new job's description",
  },
  titleRequired: {
    defaultMessage: "Enter a title.",
    id: "+QvtjPxmNi",
    description: "Error when a job is created in the editor without a title",
  },
  languageRequired: {
    defaultMessage: "Choose at least one target language.",
    id: "2O5UXWm6At",
    description: "Error when a job is created in the editor without a language",
  },
  stringCount: {
    defaultMessage: "{count, plural, one {# string} other {# strings}}",
    id: "cp0LNA1P02",
    description: "Beside the buttons: how many strings go into the job",
  },
  stringCountHidden: {
    defaultMessage:
      "{count, plural, one {# string. A hidden one is left out.} other {# strings. Hidden ones are left out.}}",
    id: "YbiwPd9PZk",
    description:
      "Beside the buttons: how many strings go into the job, and that hidden strings don't",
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
    defaultMessage: "Job",
    id: "oorI/OKP6W",
    description: "Label for the open job that the strings go into",
  },
  searchTasks: {
    defaultMessage: "Search jobs…",
    id: "C9cUx1w0aH",
    description: "Placeholder of the search in the list of open jobs",
  },
  taskRequired: {
    defaultMessage: "Choose a job.",
    id: "IDwTKStr0b",
    description: "Error when strings are added to an open job and none is chosen",
  },
});
