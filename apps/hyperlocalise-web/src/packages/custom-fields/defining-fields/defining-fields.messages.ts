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

export const definingFieldsMessages = defineMessages({
  pageTitle: {
    defaultMessage: "Custom fields",
    id: "gZD6ECIPBp",
    description: "Title of the settings page for the workspace's own fields",
  },
  pageDescription: {
    defaultMessage: "What your team fills in on jobs and projects, such as a PO number.",
    id: "sbPu1ybcV1",
    description: "Description of the custom fields settings page",
  },
  sectionTitle: {
    defaultMessage: "Fields",
    id: "iQDo8/fdKF",
    description: "Heading above the list of custom fields",
  },
  sectionDescription: {
    defaultMessage: "People see them in this order.",
    id: "WaWEIS5oBW",
    description: "Line under the heading of the list of custom fields",
  },
  addField: {
    defaultMessage: "Add field",
    id: "9XHKU1Q4bo",
    description: "Button that opens the dialog to make a custom field, and saves it there",
  },
  emptyTitle: {
    defaultMessage: "No fields yet",
    id: "E7pY/5Syrw",
    description: "Title of the custom fields settings page while there are none",
  },
  emptyManager: {
    defaultMessage:
      "Add what you need to know about your work, such as a client, a PO number or a go-live date.",
    id: "iPuJma1YkT",
    description: "Empty state of the custom fields settings page for people who can add fields",
  },
  emptyMember: {
    defaultMessage: "Ask an admin or localization manager to add one.",
    id: "bWvMQYtb+L",
    description: "Empty state of the custom fields settings page for people who can't add fields",
  },
  newTitle: {
    defaultMessage: "New field",
    id: "jXTOuBG9+B",
    description: "Title of the dialog that makes a custom field",
  },
  editTitle: {
    defaultMessage: "Edit field",
    id: "o+LDzaRwv/",
    description: "Title of the dialog that changes a custom field",
  },
  dialogDescription: {
    defaultMessage: "A field of your own on jobs and projects.",
    id: "QLEMKw3/NG",
    description: "Description of the custom field dialog for screen readers",
  },
  saveField: {
    defaultMessage: "Save field",
    id: "XDUy/0y1di",
    description: "Button that saves changes to a custom field",
  },
  name: {
    defaultMessage: "Name",
    id: "/FT21AC3Zd",
    description: "Label of a custom field's name",
  },
  namePlaceholder: {
    defaultMessage: "Field name",
    id: "GiOQTKuO7T",
    description: "Placeholder of a custom field's name",
  },
  nameMissing: {
    defaultMessage: "Give the field a name.",
    id: "XoWeXSVuzZ",
    description: "Error when a custom field has no name",
  },
  nameTaken: {
    defaultMessage: "Another field has this name.",
    id: "SIXp1ei7Xg",
    description: "Error when a custom field's name is in use",
  },
  type: {
    defaultMessage: "Type",
    id: "xjrSM2JnS0",
    description: "Label of a custom field's type",
  },
  typeFixed: {
    defaultMessage: "The type can't change once a field exists.",
    id: "yf4GVGysOg",
    description: "Help text under the type of a custom field that exists",
  },
  typeText: {
    defaultMessage: "Text",
    id: "K5qAJOl0NQ",
    description: "Name of the custom field type for text",
  },
  typeTextHint: {
    defaultMessage: "A reference or a short note",
    id: "ayziM76xyM",
    description: "Explains the custom field type Text",
  },
  typeOneChoice: {
    defaultMessage: "One choice",
    id: "63vpCIjm3k",
    description: "Name of the custom field type for one value from a list",
  },
  typeOneChoiceHint: {
    defaultMessage: "One value from a list",
    id: "6KK4VFYEV6",
    description: "Explains the custom field type One choice",
  },
  typeSeveralChoices: {
    defaultMessage: "Several choices",
    id: "ZEAIlQ5aha",
    description: "Name of the custom field type for several values from a list",
  },
  typeSeveralChoicesHint: {
    defaultMessage: "Any values from a list",
    id: "GXRWuFLFHU",
    description: "Explains the custom field type Several choices",
  },
  typeNumber: {
    defaultMessage: "Number",
    id: "RHSKG5z69p",
    description: "Name of the custom field type for a number",
  },
  typeNumberHint: {
    defaultMessage: "An amount or a count",
    id: "nCqlC6YSG/",
    description: "Explains the custom field type Number",
  },
  typeDate: {
    defaultMessage: "Date",
    id: "Rhj7xlWCx+",
    description: "Name of the custom field type for a date",
  },
  typeDateHint: {
    defaultMessage: "A day in the calendar",
    id: "LzClkrd/KQ",
    description: "Explains the custom field type Date",
  },
  typeLink: {
    defaultMessage: "Link",
    id: "4AIaEtgTbx",
    description: "Name of the custom field type for a web address",
  },
  typeLinkHint: {
    defaultMessage: "A page to open",
    id: "qiNz96emDo",
    description: "Explains the custom field type Link",
  },
  typeYesNo: {
    defaultMessage: "Yes or no",
    id: "XqL5bz248Z",
    description: "Name of the custom field type for a tick box",
  },
  typeYesNoHint: {
    defaultMessage: "Ticked or not",
    id: "75maUH2yA/",
    description: "Explains the custom field type Yes or no",
  },
  choices: {
    defaultMessage: "Choices",
    id: "ZEwFBlQph5",
    description: "Label of the list of choices of a custom field",
  },
  choicesHelp: {
    defaultMessage: "You can paste a list, with one choice in each line.",
    id: "3jWh/jNjfm",
    description: "Help text under the choices of a custom field",
  },
  choicesMissing: {
    defaultMessage: "Add at least one choice.",
    id: "teJzdB5Za7",
    description: "Error when a custom field has no choices",
  },
  choicesRepeated: {
    defaultMessage: "Two choices are the same.",
    id: "wtYGDhZvit",
    description: "Error when two choices of a custom field have the same text",
  },
  choicesRemoved: {
    defaultMessage:
      "{count, plural, one {The choice {names} goes from every job and project that has it.} other {# choices, such as {names}, go from every job and project that has them.}}",
    id: "LoW3+yuU9L",
    description: "Warning in the custom field dialog before choices are removed",
  },
  choiceNumber: {
    defaultMessage: "Choice {position, number}",
    id: "oW5S8WRUxH",
    description: "Name of the text field for one choice of a custom field, for screen readers",
  },
  choicePlaceholder: {
    defaultMessage: "EU",
    id: "lYMzL0ZNat",
    description: "Example of a choice, in the first empty choice of a custom field",
  },
  addChoice: {
    defaultMessage: "Add choice",
    id: "25IDbHohiW",
    description: "Button that adds a line for another choice of a custom field",
  },
  removeChoice: {
    defaultMessage: "Remove {choice}",
    id: "4SduEgyCLh",
    description: "Button that removes a choice of a custom field",
  },
  usedOn: {
    defaultMessage: "Used on",
    id: "+b5zIh39Em",
    description: "Label of the setting for whether a custom field is on jobs, projects or both",
  },
  usedOnNothing: {
    defaultMessage: "Nothing",
    id: "14BMHzMj6a",
    description: "Shown while a custom field is used on neither jobs nor projects",
  },
  usedOnMissing: {
    defaultMessage: "Choose jobs, projects or both.",
    id: "8xkONkwYnB",
    description: "Error when a custom field is used on neither jobs nor projects",
  },
  leavesJobs: {
    defaultMessage: "Jobs no longer show this field. Their values come back if you add jobs again.",
    id: "VLshZNRvn/",
    description: "Warning before a custom field is no longer used on jobs",
  },
  leavesProjects: {
    defaultMessage:
      "Projects no longer show this field. Their values come back if you add projects again.",
    id: "ur3ZiC8IgR",
    description: "Warning before a custom field is no longer used on projects",
  },
  jobs: {
    defaultMessage: "Jobs",
    id: "vY62v7aSNI",
    description: "A custom field is used on jobs",
  },
  projects: {
    defaultMessage: "Projects",
    id: "xQMZdlQaHU",
    description: "A custom field is used on projects",
  },
  jobsAndProjects: {
    defaultMessage: "Jobs and projects",
    id: "SrCFcMF964",
    description: "A custom field is used on jobs and on projects",
  },
  required: {
    defaultMessage: "Required",
    id: "GaS2ivjYvt",
    description:
      "Label of the setting that makes a custom field required, and the badge of a required field",
  },
  requiredHelp: {
    defaultMessage: "Ask for it before a job or project is created",
    id: "FZJVb72Uqu",
    description: "Explains the setting that makes a custom field required",
  },
  help: {
    defaultMessage: "Help text",
    id: "zpiiJR5o9q",
    description: "Label of the text that helps people fill in a custom field",
  },
  helpPlaceholder: {
    defaultMessage: "Where to find it, or what it is for",
    id: "MMufNbPZXu",
    description: "Placeholder of the help text of a custom field",
  },
  moreChoices: {
    defaultMessage: "{count, plural, one {# more} other {# more}}",
    id: "Or/weEzFiE",
    description: "How many choices of a custom field are left out of the line under its name",
  },
  moveUp: {
    defaultMessage: "Move {name} up",
    id: "QOP33+a21S",
    description: "Button that moves a custom field one place up",
  },
  moveDown: {
    defaultMessage: "Move {name} down",
    id: "DV2WlE+MgU",
    description: "Button that moves a custom field one place down",
  },
  editNamed: {
    defaultMessage: "Edit {name}",
    id: "Hq2s2kbWVi",
    description: "Button that opens the dialog to change a custom field",
  },
  deleteNamed: {
    defaultMessage: "Delete {name}",
    id: "Tx5RjNBoUA",
    description: "Button that asks to delete a custom field",
  },
  deleteField: {
    defaultMessage: "Delete field",
    id: "u4gzPvC52b",
    description: "Button that deletes a custom field",
  },
  deleteTitle: {
    defaultMessage: "Delete {name}?",
    id: "NNZhL9tPHL",
    description: "Title of the question before a custom field is deleted",
  },
  deleteUnknown: {
    defaultMessage: "The field goes from every job and project, with its values.",
    id: "25FHF6vlyc",
    description:
      "Question before a custom field is deleted, while it isn't known how many have a value",
  },
  deleteUnused: {
    defaultMessage: "The field goes from every job and project. None of them has a value yet.",
    id: "vO1txGjnzc",
    description: "Question before a custom field without values is deleted",
  },
  deleteFromJobs: {
    defaultMessage: "The field goes, with its value on {jobs, plural, one {# job} other {# jobs}}.",
    id: "vOZKhLx285",
    description: "Question before a custom field is deleted that only jobs have a value for",
  },
  deleteFromProjects: {
    defaultMessage:
      "The field goes, with its value on {projects, plural, one {# project} other {# projects}}.",
    id: "xTqFfLIkiI",
    description: "Question before a custom field is deleted that only projects have a value for",
  },
  deleteFromBoth: {
    defaultMessage:
      "The field goes, with its values on jobs ({jobs, number}) and projects ({projects, number}).",
    id: "54ytPb4hmu",
    description: "Question before a custom field is deleted that jobs and projects have values for",
  },
  saveFailed: {
    defaultMessage: "Couldn't save the field",
    id: "UZZIeBTljD",
    description: "Title when saving a custom field fails",
  },
  deleteFailed: {
    defaultMessage: "Couldn't delete the field",
    id: "CpdEPVVzoY",
    description: "Title when deleting a custom field fails",
  },
  orderFailed: {
    defaultMessage: "Couldn't change the order",
    id: "PZSYaiOa6K",
    description: "Title when moving a custom field fails",
  },
});
