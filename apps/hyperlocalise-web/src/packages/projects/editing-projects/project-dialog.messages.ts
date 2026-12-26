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

export const projectDialogMessages = defineMessages({
  discardTitle: {
    defaultMessage: "Discard your changes?",
    id: "IK3eW66jvA",
    description: "Title of the dialog shown when the user closes the project form with changes",
  },
  discardDescription: {
    defaultMessage: "What you entered in this form is not saved. If you close it now, it is lost.",
    id: "vN5rwJQpCr",
    description: "Body of the dialog shown when the user closes the project form with changes",
  },
  keepEditing: {
    defaultMessage: "Keep editing",
    id: "T/2AeCi1uO",
    description: "Button that goes back to the project form and keeps the entered changes",
  },
  discard: {
    defaultMessage: "Discard changes",
    id: "C3WKzvIY+j",
    description: "Button that closes the project form and throws away the entered changes",
  },
  templateLabel: {
    defaultMessage: "Start from",
    id: "nlzYqh4Y3f",
    description: "Label for choosing a project template in the new project dialog",
  },
  blankProject: {
    defaultMessage: "Blank project",
    id: "6AYoUAUXxF",
    description: "Option to create a project without a template",
  },
  templateHint: {
    defaultMessage:
      "The template's translation memories, glossaries, team and editor settings are applied too.",
    id: "FSEMG7Cgay",
    description: "Hint shown after a project template is chosen in the new project dialog",
  },
  dueDateLabel: {
    defaultMessage: "Due date",
    id: "dtnpd+EWeb",
    description:
      "Names the date a whole project is due, in the project dialog. Also shown on its button while there is no date",
  },
  dueDateHint: {
    defaultMessage: "New jobs start with this due date.",
    id: "7sPPLqrKR1",
    description: "Beside the button that saves a project, once it has a due date",
  },
  copyAccessLabel: {
    defaultMessage: "Share the copy with the same teams and people",
    id: "hnvuuY4irG",
    description: "Checkbox in the dialog that copies a project",
  },
  nameLabel: {
    defaultMessage: "Name",
    id: "6Lz1ZPrrNj",
    description: "Label for the project name field",
  },
  namePlaceholder: {
    defaultMessage: "Project name",
    id: "Y/lY/xo+Nf",
    description: "Shown in the empty name field of the project dialog",
  },
  descriptionLabel: {
    defaultMessage: "Description",
    id: "Vd2zLJN2br",
    description: "Label for the project description field",
  },
  descriptionPlaceholder: {
    defaultMessage: "Add a description…",
    id: "KACw2Bfeds",
    description: "Shown in the empty description field of the project dialog",
  },
  saveProject: {
    defaultMessage: "Save project",
    id: "pFpARtxHD8",
    description: "Submit button to save a project",
  },
  sourceLocaleLabel: {
    defaultMessage: "Source language",
    id: "a2rALLW3S1",
    description: "Names the field for the source language of a project, in the project dialog",
  },
  targetLocalesLabel: {
    defaultMessage: "Target languages",
    id: "mGxc5bfn67",
    description: "Names the field for the target languages of a project, in the project dialog",
  },
  targetLocalesPlaceholder: {
    defaultMessage: "Target languages",
    id: "A38nM3Zmg6",
    description:
      "Shown on the button that opens the list of target languages while none is chosen, in the project dialog",
  },
  templates: {
    defaultMessage: "Templates",
    id: "gZgi7bEJSK",
    description: "Heading above the project templates that a new project can start from",
  },
  templateSearch: {
    defaultMessage: "Search templates",
    id: "QqYk4GBYT/",
    description:
      "Search field above the list of project templates that a new project can start from",
  },
  createProject: {
    defaultMessage: "Create project",
    id: "7VATPRMl7o",
    description: "Button that creates a project, in the project dialog",
  },
});
