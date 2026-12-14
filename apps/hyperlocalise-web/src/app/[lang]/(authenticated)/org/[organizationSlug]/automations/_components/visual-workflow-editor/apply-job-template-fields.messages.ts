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

export const applyJobTemplateFieldsMessages = defineMessages({
  templateLabel: {
    defaultMessage: "Job template",
    id: "o+k3qLxFPH",
    description: "Label for the job template picker on the Apply job template workflow step",
  },
  templatePlaceholder: {
    defaultMessage: "Choose a job template",
    id: "Rkw/M1SpC7",
    description: "Placeholder of the job template picker",
  },
  templateNone: {
    defaultMessage:
      "This workspace has no job templates yet. Make one in Settings, or save a chain of Assign task steps as one.",
    id: "UVQxUt2FmD",
    description: "Shown on the Apply job template step when the workspace has no job templates",
  },
  templateArchived: {
    defaultMessage:
      "This template is archived and cannot be applied. Restore it in Settings or choose another.",
    id: "gmVOmH4nYL",
    description: "Warning on the Apply job template step when its template is archived",
  },
  templateChanged: {
    defaultMessage:
      "The template changed since this step was set up (revision {pinned}, now {current}). Runs fail until you review it and use the new revision.",
    id: "9bI+TFYiUE",
    description:
      "Warning on the Apply job template step when the pinned template revision is older than the template's current revision",
  },
  useRevision: {
    defaultMessage: "Use revision {revision}",
    id: "BarOq7MBcM",
    description: "Button that pins the Apply job template step to the template's current revision",
  },
  stepsLabel: {
    defaultMessage: "Steps",
    id: "VnzoPDxzac",
    description:
      "Heading of the read-only list of a job template's steps on the Apply job template workflow step",
  },
  stepTranslate: {
    defaultMessage: "Translate",
    id: "HXC9pTMZL6",
    description: "A job template step that is a translate task for a person",
  },
  stepPostEdit: {
    defaultMessage: "Post-edit",
    id: "FUBLzHzLJA",
    description: "A job template step that is a post-edit task",
  },
  stepProofread: {
    defaultMessage: "Proofread",
    id: "5lushNJDhQ",
    description: "A job template step that is a proofread task",
  },
  stepWhoDirect: {
    defaultMessage: "One person",
    id: "IEjNo6Us8X",
    description: "How a job template step is assigned: to one named person",
  },
  stepWhoClaim: {
    defaultMessage: "First to claim",
    id: "JluVWFUJGG",
    description:
      "How a job template step is assigned: the first of some people or teams to claim it",
  },
  stepWhoAuto: {
    defaultMessage: "Picked when it opens",
    id: "/+23lcHBst",
    description:
      "How a job template step is assigned: one person picked automatically when the task opens",
  },
  stepWhoUnassigned: {
    defaultMessage: "Given out later",
    id: "WKVDS254rF",
    description: "How a job template step is assigned: nobody yet, a manager gives it out later",
  },
  stepWhoAtApply: {
    defaultMessage: "Chosen in this workflow",
    id: "7ecR2LdcCL",
    description: "How a job template step is assigned: whoever applies the template says who",
  },
  stepDueIn: {
    defaultMessage: "due {hours, plural, one {# hour} other {# hours}} after it opens",
    id: "dcTytFKy8G",
    description: "Part of a job template step summary: hours until the task is due",
  },
  stepDifferentReviewer: {
    defaultMessage: "not an earlier step's owner",
    id: "qNzr5c0Pcb",
    description:
      "Part of a job template step summary: the step may not go to whoever did an earlier step",
  },
  assignStepLabel: {
    defaultMessage: "Who does {step}",
    id: "OrI7bjxo/A",
    description:
      "Label above the assignment settings for one template step whose people are chosen in the workflow; step is the step's name such as 'Proofread'",
  },
  stepAssignmentsLabel: {
    defaultMessage: "Who does the template's steps",
    id: "1WfF+7+0Ot",
    description:
      "Name of the Apply job template step's assignment settings, as the workflow's issue list names them",
  },
  afterJobHint: {
    defaultMessage:
      "A job id, or a step's job id such as AI translate's. Every chain waits until that job is done. Ignored by a template that starts with AI translation.",
    id: "xdVcglAaUk",
    description: "Hint under Comes after on the Apply job template step",
  },
  dueAtHint: {
    defaultMessage:
      "A date, a period such as +3d, or a step's value: when each chain's last step is due. Earlier steps keep the template's due times.",
    id: "i1CA7Zh2jl",
    description: "Hint under Due date on the Apply job template step",
  },
  expandButton: {
    defaultMessage: "Expand into steps",
    id: "IrNHAGvf3B",
    description:
      "Button that replaces the Apply job template step with one Assign task step per template step",
  },
  expandHint: {
    defaultMessage:
      "Replaces this step with an Assign task step for each template step, so you can add a step the template does not have.",
    id: "FJs95T8jHV",
    description: "Hint under the Expand into steps button",
  },
  saveAsTemplateButton: {
    defaultMessage: "Save as job template",
    id: "FawfoTz5Nx",
    description:
      "Button on an Assign task step that saves it and the tasks chained with it as a job template",
  },
  saveAsTemplateHint: {
    defaultMessage:
      "Saves this task and the post-edit and proofread tasks chained with it ({count, plural, one {# step} other {# steps}}) as a reusable job template.",
    id: "tX96RL3Bkt",
    description: "Hint under the Save as job template button",
  },
  templateNameLabel: {
    defaultMessage: "Template name",
    id: "S6eCnpYKoK",
    description: "Label of the name field when saving tasks as a job template",
  },
  saveTemplate: {
    defaultMessage: "Save template",
    id: "eK03lQVapV",
    description: "Button that saves the new job template",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "x+GKDZZqpC",
    description: "Button that closes the save as job template form",
  },
  savedTemplate: {
    defaultMessage: "Saved “{name}”.",
    id: "TVFQF2Ij3h",
    description: "Shown after the tasks were saved as a job template",
  },
  replaceWithTemplate: {
    defaultMessage: "Replace these steps with Apply job template",
    id: "NI5ybceBRJ",
    description:
      "Button that replaces the saved chain of Assign task steps with one Apply job template step",
  },
  saveFailed: {
    defaultMessage: "The template could not be saved: {reason}",
    id: "IiW6uH+IxF",
    description:
      "Error when saving tasks as a job template fails; reason is the server's message or code",
  },
  chainBlocked: {
    defaultMessage: "These tasks cannot be saved as a job template: {reason}",
    id: "U6PgvjkrKa",
    description: "Shown when the chain of tasks holds something a job template cannot",
  },
  reasonNotATask: {
    defaultMessage: "a step in the chain is not an Assign task step.",
    id: "J1tFWVhQHG",
    description: "Reason a chain cannot be a job template",
  },
  reasonTranslate: {
    defaultMessage: "a Translate task cannot be a template step.",
    id: "AV0Q3fVUY+",
    description: "Reason a chain cannot be a job template",
  },
  reasonRules: {
    defaultMessage: "a task that picks people by rules cannot be a template step.",
    id: "vysqWaXnpz",
    description: "Reason a chain cannot be a job template",
  },
  reasonExcluded: {
    defaultMessage: "a task that leaves out some people cannot be a template step.",
    id: "eLIOdAfBvs",
    description: "Reason a chain cannot be a job template",
  },
  reasonDueDate: {
    defaultMessage: "only the last task may have a due date.",
    id: "MAaC6mjSwg",
    description: "Reason a chain cannot be a job template",
  },
  reasonDifferentWork: {
    defaultMessage: "the tasks work on different files or languages.",
    id: "kvoT7JETUr",
    description: "Reason a chain cannot be a job template",
  },
  reasonNotStraight: {
    defaultMessage: "the tasks branch or have another step between them.",
    id: "0I4S82f3C3",
    description: "Reason a chain cannot be a job template",
  },
  reasonNotAfter: {
    defaultMessage: "a task does not come after the one before it.",
    id: "pXEMEMAIRE",
    description: "Reason a chain cannot be a job template",
  },
  reasonTooMany: {
    defaultMessage: "a template holds at most {limit} steps.",
    id: "CXf+IQObbz",
    description: "Reason a chain cannot be a job template",
  },
});
