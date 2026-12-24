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
    defaultMessage: "Due date (optional)",
    id: "s3MD0nKMV6",
    description: "Label of the date a whole project is due, in the project dialog",
  },
  dueDateHint: {
    defaultMessage: "New jobs start with this date. You can change it for each job.",
    id: "0vo8W7YFig",
    description: "Hint under the due date of a project",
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
    defaultMessage: "Marketing site launch",
    id: "CtXpaStJTy",
    description: "Placeholder for the project name field",
  },
  characterCount: {
    defaultMessage: "{current} / {max}",
    id: "Gb5iBYRxAb",
    description: "Character count indicator for project form fields",
  },
  settings: {
    defaultMessage: "Settings",
    id: "nK49UEgaqE",
    description: "Collapsible section trigger for optional project settings",
  },
  descriptionLabel: {
    defaultMessage: "Description",
    id: "Vd2zLJN2br",
    description: "Label for the project description field",
  },
  descriptionPlaceholder: {
    defaultMessage: "Project scope, release, or ownership notes",
    id: "6x6KaRjdJB",
    description: "Placeholder for the project description field",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "/o1j6afCQe",
    description: "Cancel button in the project dialog footer",
  },
  saving: {
    defaultMessage: "Saving...",
    id: "SrLx97k5Qr",
    description: "Submit button label while a project is being saved",
  },
  saveProject: {
    defaultMessage: "Save project",
    id: "pFpARtxHD8",
    description: "Submit button to save a project",
  },
});
