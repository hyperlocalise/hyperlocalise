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

export const jobTemplateDialogMessages = defineMessages({
  createTitle: {
    defaultMessage: "New job template",
    id: "bdTBodHhQp",
    description: "Title of the dialog that makes a job template",
  },
  editTitle: {
    defaultMessage: "Edit job template",
    id: "cJ3mYQ71Th",
    description: "Title of the dialog that edits a job template",
  },
  viewTitle: {
    defaultMessage: "Job template",
    id: "rvkMSkhhL7",
    description: "Title of the read-only job template dialog for members who can't edit it",
  },
  description: {
    defaultMessage: "Each step opens when the one before it is done.",
    id: "iGPLCbo+C7",
    description: "Line under the title of the job template dialog",
  },
  editNote: {
    defaultMessage: "Jobs already made from it stay as they are.",
    id: "rp8/y0JthZ",
    description:
      "In the footer of the dialog that edits a job template: what saving does not change",
  },
  presetLabel: {
    defaultMessage: "Start from",
    id: "jBEsFPKN3p",
    description: "Label of the starting-point choice when making a job template",
  },
  presetMtpe: {
    defaultMessage: "MTPE",
    id: "zWIp27Oktm",
    description: "Job template starting point: AI translation, then post-edit, then proofread",
  },
  presetMtpeHint: {
    defaultMessage: "AI translation, post-edit, proofread",
    id: "EuWDiacn0I",
    description: "Hint under the MTPE job template starting point",
  },
  presetMtpeName: {
    defaultMessage: "MTPE (post-edit, proofread)",
    id: "etDPkDQoyp",
    description: "Default name of a job template made from the MTPE starting point",
  },
  presetTep: {
    defaultMessage: "TEP",
    id: "2MWQ3ujmOv",
    description: "Job template starting point: edit, then proofread, with no AI translation",
  },
  presetTepHint: {
    defaultMessage: "Edit, proofread",
    id: "MuNdAZlTeE",
    description: "Hint under the TEP job template starting point",
  },
  presetTepName: {
    defaultMessage: "TEP (edit, proofread)",
    id: "KKu94J7JCu",
    description: "Default name of a job template made from the TEP starting point",
  },
  presetTwoStepReview: {
    defaultMessage: "Two-step review",
    id: "akuMeGzkS9",
    description:
      "Job template starting point: AI translation, then two reviews by different people",
  },
  presetTwoStepReviewHint: {
    defaultMessage: "AI translation, first review, second review",
    id: "Qu4VmCeySL",
    description: "Hint under the two-step review job template starting point",
  },
  presetTwoStepReviewName: {
    defaultMessage: "Two-step review",
    id: "UsHM+JpGMf",
    description: "Default name of a job template made from the two-step review starting point",
  },
  presetFirstReviewTitle: {
    defaultMessage: "First review",
    id: "IQfxvrcyq8",
    description: "Default task title of the first review in a two-step review job template",
  },
  presetSecondReviewTitle: {
    defaultMessage: "Second review",
    id: "j23mMPE2eR",
    description: "Default task title of the second review in a two-step review job template",
  },
  presetBlank: {
    defaultMessage: "Blank",
    id: "daY5o3Xi+w",
    description: "Job template starting point with a single post-edit step",
  },
  presetBlankHint: {
    defaultMessage: "One post-edit step",
    id: "4PvQyyQ6HB",
    description: "Hint under the blank job template starting point",
  },
  nameLabel: {
    defaultMessage: "Name",
    id: "d2tGxj4rki",
    description: "Label of the job template name field",
  },
  namePlaceholder: {
    defaultMessage: "Template name",
    id: "jkxczfppK9",
    description: "Placeholder of the job template name field",
  },
  nameTaken: {
    defaultMessage: "Another job template already has this name.",
    id: "GwlSUk7HQi",
    description: "Error under the name of a job template when another template uses it",
  },
  nameRequired: {
    defaultMessage: "Enter a name.",
    id: "my8Mrq3y5R",
    description: "Error shown when a job template has no name",
  },
  nameTooLong: {
    defaultMessage: "Use 120 characters or fewer.",
    id: "q5hRzvyMyo",
    description: "Error shown when a job template name or step title is too long",
  },
  descriptionLabel: {
    defaultMessage: "Description",
    id: "swRR2rLEpI",
    description: "Label of the job template description field",
  },
  descriptionPlaceholder: {
    defaultMessage: "Say when to use it…",
    id: "/bbBnYdlbm",
    description: "Placeholder of the job template description field",
  },
  startWithAiRow: {
    defaultMessage: "Before step 1",
    id: "dF/RUv3KO/",
    description:
      "Label of the option that has an AI translation job run before the steps of a job template",
  },
  startWithAiLabel: {
    defaultMessage: "Start with AI translation",
    id: "nvgH2wPIe0",
    description: "Checkbox that makes a job template start with an AI translation job",
  },
  startWithAiHint: {
    defaultMessage: "Each file gets an AI translation job, and step 1 waits for it.",
    id: "laUf/H7pFI",
    description: "Hint under the Start with AI translation checkbox",
  },
  stepsRequired: {
    defaultMessage: "Add at least one step.",
    id: "RWq9LNpVUq",
    description: "Error shown when a job template has no steps",
  },
  stepsTooMany: {
    defaultMessage: "A template has at most 10 steps.",
    id: "b+knw3K+wW",
    description: "Error shown when a job template has more than 10 steps",
  },
  stepsTranslateOrder: {
    defaultMessage: "A translate step can only be the first step, and not after AI translation.",
    id: "ewQP1YjNW1",
    description:
      "Error shown when a job template has a translate step that is not first, or starts with AI translation",
  },
  stepHeading: {
    defaultMessage: "Step {index}",
    id: "H42S/NWZpB",
    description: "Heading of one step in the job template editor",
  },
  stepKindLabel: {
    defaultMessage: "Task",
    id: "4lvdTb5Yg6",
    description: "Label of the select for a job template step's task type",
  },
  stepKindTranslate: {
    defaultMessage: "Translate",
    id: "kQGuFEwRRr",
    description: "Job template step type: a person translates from scratch",
  },
  stepKindPostEdit: {
    defaultMessage: "Post-edit",
    id: "DPl5TdvFKf",
    description: "Job template step type: post-edit",
  },
  stepKindProofread: {
    defaultMessage: "Proofread",
    id: "+o6UXHvy+N",
    description: "Job template step type: proofread",
  },
  stepTitleLabel: {
    defaultMessage: "Title",
    id: "HBz9wZo4b2",
    description: "Label of a job template step's optional task title prefix",
  },
  dueInHoursLabel: {
    defaultMessage: "Due in hours",
    id: "e8FDGgnS15",
    description: "Label of the field for how many hours after it opens a step's task is due",
  },
  dueNever: {
    defaultMessage: "No due date",
    id: "mDvWN7gHQp",
    description: "In the empty field for the hours until a job template step's task is due",
  },
  hoursInvalid: {
    defaultMessage: "Enter a whole number from 1 to {max}, or leave it empty.",
    id: "F3PGtJovae",
    description: "Error shown when an hours field in a job template step is not valid",
  },
  stepsToFix: {
    defaultMessage:
      "{count, plural, one {Step {steps} needs a change.} other {Steps {steps} need changes.}}",
    id: "61ImoSbd3d",
    description:
      "Above the buttons of the job template dialog, when some steps can't be saved. steps is a list of numbers, such as 1 and 3",
  },
  differentReviewerLabel: {
    defaultMessage: "Different reviewer",
    id: "TMPKn8iqRM",
    description: "Label of the select for who may not own a job template step's task",
  },
  differentReviewerNone: {
    defaultMessage: "Off",
    id: "kds/IQamP4",
    description: "Different reviewer option: nobody is excluded",
  },
  differentReviewerPrevious: {
    defaultMessage: "Not whoever has the task before",
    id: "aZI3VKpKL0",
    description: "Different reviewer option: the owner of the step right before is excluded",
  },
  differentReviewerAllEarlier: {
    defaultMessage: "Nobody who worked on an earlier step",
    id: "7uwfhU25t9",
    description: "Different reviewer option: the owner of every earlier step is excluded",
  },
  moveUp: {
    defaultMessage: "Move step {index} up",
    id: "z36Ay2D88p",
    description: "Accessible label of the button that moves a job template step up",
  },
  moveDown: {
    defaultMessage: "Move step {index} down",
    id: "Lq7EF0JijI",
    description: "Accessible label of the button that moves a job template step down",
  },
  removeStep: {
    defaultMessage: "Remove step {index}",
    id: "CDJyn6ZIpR",
    description: "Accessible label of the button that removes a job template step",
  },
  addPostEdit: {
    defaultMessage: "Add post-edit",
    id: "ERL0DobsXd",
    description: "Button that adds a post-edit step to a job template",
  },
  addProofread: {
    defaultMessage: "Add proofread",
    id: "/e/zktjYsE",
    description: "Button that adds a proofread step to a job template",
  },
  conflict: {
    defaultMessage:
      "Someone else saved this template while you were editing. The latest version is loaded; make your changes again.",
    id: "kTIhU/6QGT",
    description: "Notice shown when saving a job template hit a newer saved version",
  },
  close: {
    defaultMessage: "Close",
    id: "vMpeET/uty",
    description: "Button that closes the read-only job template dialog",
  },
  save: {
    defaultMessage: "Save template",
    id: "bhVRLakxne",
    description: "Button that saves a job template",
  },
});
