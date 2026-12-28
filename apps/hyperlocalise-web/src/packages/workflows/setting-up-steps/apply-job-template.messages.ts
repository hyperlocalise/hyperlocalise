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

export const applyJobTemplateMessages = defineMessages({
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
      "This workspace has no job templates yet. Make one in Settings, or save a chain of Assign job steps as one.",
    id: "v67NOxJrfd",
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
    id: "BVOKyKdFAG",
    description: "A job template step that is a translate job for a person",
  },
  stepPostEdit: {
    defaultMessage: "Post-edit",
    id: "/eJ0ZIJN40",
    description: "A job template step that is a post-edit job",
  },
  stepProofread: {
    defaultMessage: "Proofread",
    id: "7hGqFH4hk+",
    description: "A job template step that is a proofread job",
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
    defaultMessage: "Chosen when it opens",
    id: "ABmWMFVeHL",
    description:
      "How a job template step is assigned: one person picked automatically when the job opens",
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
    id: "/12pWVMgvx",
    description: "Part of a job template step summary: hours until the job is due",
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
    id: "c05//D9KL3",
    description:
      "Button that replaces the Apply job template step with one Assign job step per template step",
  },
  expandHint: {
    defaultMessage:
      "Replaces this step with an Assign job step for each template step, so you can add a step the template does not have.",
    id: "ptLJQ4sII6",
    description: "Hint under the Expand into steps button",
  },
  saveAsTemplateButton: {
    defaultMessage: "Save as job template",
    id: "OQTSd18G13",
    description:
      "Button on an Assign job step that saves it and the jobs chained with it as a job template",
  },
  saveAsTemplateHint: {
    defaultMessage:
      "Saves this job and the post-edit and proofread jobs chained with it ({count, plural, one {# step} other {# steps}}) as a reusable job template.",
    id: "phOg1fX7F0",
    description: "Hint under the Save as job template button",
  },
  templateNameLabel: {
    defaultMessage: "Template name",
    id: "k6GEXNl2ce",
    description: "Label of the name field when saving jobs as a job template",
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
    id: "Oj18G1L8Nx",
    description: "Shown after the jobs were saved as a job template",
  },
  replaceWithTemplate: {
    defaultMessage: "Replace these steps with Apply job template",
    id: "N1t1uQuMp2",
    description:
      "Button that replaces the saved chain of Assign job steps with one Apply job template step",
  },
  saveFailed: {
    defaultMessage: "Couldn't save the template: {reason}",
    id: "raxXxyoquv",
    description:
      "Error when saving jobs as a job template fails; reason is the server's message or code",
  },
  chainBlocked: {
    defaultMessage: "These jobs cannot be saved as a job template: {reason}",
    id: "B3MFCRKAPC",
    description: "Shown when the chain of jobs holds something a job template cannot",
  },
  reasonNotATask: {
    defaultMessage: "a step in the chain is not an Assign job step.",
    id: "ThWw1xVBD2",
    description: "Reason a chain cannot be a job template",
  },
  reasonTranslate: {
    defaultMessage: "a Translate job cannot be a template step.",
    id: "6ru6UtQEZo",
    description: "Reason a chain cannot be a job template",
  },
  reasonRules: {
    defaultMessage: "a job that chooses people by rules cannot be a template step.",
    id: "qMQY9L5b78",
    description: "Reason a chain cannot be a job template",
  },
  reasonExcluded: {
    defaultMessage: "a job that leaves out some people cannot be a template step.",
    id: "GUronxn5FZ",
    description: "Reason a chain cannot be a job template",
  },
  reasonDueDate: {
    defaultMessage: "only the last job may have a due date.",
    id: "qLpyYV9PSQ",
    description: "Reason a chain cannot be a job template",
  },
  reasonDifferentWork: {
    defaultMessage: "the jobs work on different files or languages.",
    id: "doBJWm9XHE",
    description: "Reason a chain cannot be a job template",
  },
  reasonNotStraight: {
    defaultMessage: "the jobs branch or have another step between them.",
    id: "mX6XMtNb0Q",
    description: "Reason a chain cannot be a job template",
  },
  reasonNotAfter: {
    defaultMessage: "a job does not come after the one before it.",
    id: "rztGXWMJ33",
    description: "Reason a chain cannot be a job template",
  },
  reasonTooMany: {
    defaultMessage: "a template holds at most {limit} steps.",
    id: "CXf+IQObbz",
    description: "Reason a chain cannot be a job template",
  },
});
