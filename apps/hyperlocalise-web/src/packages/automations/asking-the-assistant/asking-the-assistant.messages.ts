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

export const askingTheAssistantMessages = defineMessages({
  title: {
    defaultMessage: "Automation assistant",
    id: "2nHgxPOvkU",
    description: "Title of the assistant panel inside the automation editor",
  },
  openButton: {
    defaultMessage: "Configure with assistant",
    id: "H/GgYvxgmB",
    description:
      "Button in the instructions section header that opens and closes the assistant panel",
  },
  startOver: {
    defaultMessage: "Start over",
    id: "1xb/VsB9VL",
    description: "Button in the assistant panel that ends the session and starts a new one",
  },
  close: {
    defaultMessage: "Close the assistant",
    id: "oGqbKb18Lb",
    description: "Label of the button that closes the assistant panel",
  },
  empty: {
    defaultMessage: "Describe what this automation should do, or ask for a change.",
    id: "vqH0waecvA",
    description: "Empty state of the assistant panel before any message",
  },
  composerPlaceholder: {
    defaultMessage: "Ask for a change, or say what this automation should do.",
    id: "fnD091ugod",
    description: "Placeholder of the box in the assistant panel where a follow-up request is typed",
  },
  emptyWorkflow: {
    defaultMessage: "Describe what this workflow should do, or ask for a change.",
    id: "jSZ5KDgjs6",
    description: "Empty state of the assistant panel beside a visual workflow, before any message",
  },
  composerPlaceholderWorkflow: {
    defaultMessage: "Ask for a change, or say what this workflow should do.",
    id: "JEi80S8Q14",
    description:
      "Placeholder of the box in the assistant panel beside a visual workflow, where a request is typed",
  },
  composerLabel: {
    defaultMessage: "Message the automation assistant",
    id: "K4EZaisMM5",
    description: "Accessible name of the box in the assistant panel where a request is typed",
  },
  composerSend: {
    defaultMessage: "Send",
    id: "dE9jOO9W+A",
    description: "Button that sends the request typed in the assistant panel",
  },
  working: {
    defaultMessage: "Working\u2026",
    id: "fU1mV7SlJj",
    description: "Shown under the assistant's reply while it is still being written",
  },
  toolUpdatingWorkflow: {
    defaultMessage: "Updating the workflow\u2026",
    id: "dcomOTuPbB",
    description: "Line in the assistant's reply while its tool is changing the visual workflow",
  },
  toolUpdating: {
    defaultMessage: "Updating the setup\u2026",
    id: "iES04md+8d",
    description: "Line in the assistant's reply while its tool is changing the page",
  },
  toolUpdated: {
    defaultMessage: "Updated the setup",
    id: "vW7W3YnMj8",
    description: "Line in the assistant's reply where its tool changed the page",
  },
  toolFailedWorkflow: {
    defaultMessage: "Couldn't update the workflow",
    id: "CP09EU7iBg",
    description: "Line in the assistant's reply for a change to the visual workflow that failed",
  },
  toolFailed: {
    defaultMessage: "Couldn't update the setup",
    id: "XQXgGzVhQt",
    description: "Line in the assistant's reply for a change to the setup that failed",
  },
  toolNoChanges: {
    defaultMessage: "No changes made to the setup",
    id: "tbEhbMfWzX",
    description: "Line in the assistant's reply for a step that left the setup as it was",
  },
  toolUpdatedCount: {
    defaultMessage: "Updated the setup · {count, plural, one {# change} other {# changes}}",
    id: "FnmoCyuAVI",
    description:
      "Line in the assistant's reply that opens to list what a step changed in the setup",
  },
  changesOnPageSave: {
    defaultMessage:
      "The assistant’s changes are on the page. Undo takes them back. Nothing is saved until you click Save.",
    id: "H7rlNVsswT",
    description:
      "Line at the end of the assistant panel while a saved automation holds changes of the assistant that are not saved",
  },
  changesOnPageCreate: {
    defaultMessage:
      "The assistant’s changes are on the page. Undo takes them back. Nothing is saved until you click Create automation.",
    id: "5tjJj0rNcN",
    description:
      "Line at the end of the assistant panel while a new automation holds changes of the assistant that are not saved",
  },
  pageEditsCount: {
    defaultMessage: "You edited the setup · {count, plural, one {# change} other {# changes}}",
    id: "ybeD8Dwr0/",
    description:
      "Line above a message of the person's in the assistant panel, which opens to list what they changed on the page themselves before sending it",
  },
  headerCreated: {
    defaultMessage: "The assistant set up this automation",
    id: "4XHdLftqfc",
    description:
      "Summary line above the form after the assistant's first change on a new automation",
  },
  headerUpdatedSetup: {
    defaultMessage: "The assistant updated this setup",
    id: "Pdmj0KqU72",
    description: "Summary line above the form after later changes on a new automation",
  },
  headerUpdatedAutomation: {
    defaultMessage: "The assistant updated this automation",
    id: "b/pQ8GedZy",
    description: "Summary line above the form after changes on a saved automation",
  },
  notSavedYet: {
    defaultMessage: "Not saved yet",
    id: "HlQ5X0kamV",
    description: "Badge in the summary line reminding that the assistant's changes are not saved",
  },
  changeCount: {
    defaultMessage: "{count, plural, one {# change} other {# changes}}",
    id: "zmXk1ZRKQV",
    description: "How many changes the assistant made, in the summary line",
  },
  workingSetup: {
    defaultMessage: "The assistant is working on this setup",
    id: "2zAJlPlwdV",
    description: "Summary line while a turn runs on a new automation",
  },
  workingSettings: {
    defaultMessage: "The assistant is changing these settings",
    id: "3uclNe0U4K",
    description: "Summary line while a turn runs on a saved automation",
  },
  stillNeeded: {
    defaultMessage: "Still needed from you",
    id: "Qx9M9Lf9nk",
    description: "Heading of the list of settings the person still has to choose",
  },
  nothingNeededCreate: {
    defaultMessage: "Nothing else is needed. Click Create automation to save it.",
    id: "+cernCtrbo",
    description: "Summary line when the setup is complete on a new automation",
  },
  nothingNeededSave: {
    defaultMessage: "Nothing else is needed. Click Save to keep the changes.",
    id: "8ynQk3TRUP",
    description: "Summary line when the setup is complete on a saved automation",
  },
  connectIntegration: {
    defaultMessage: "Connect {integration} in <link>Integrations</link>",
    id: "hcruMp/+is",
    description: "A still-needed step: an integration a skill needs is not connected",
  },
  repositoryForGithubTrigger: {
    defaultMessage: "Choose the repository the GitHub trigger watches.",
    id: "sAqhqYjNht",
    description: "A still-needed step: the GitHub trigger has no repository",
  },
  contentfulToolForContentfulTrigger: {
    defaultMessage: "Add a skill that translates Contentful entries.",
    id: "zvSexbzyTe",
    description: "A still-needed step: the Contentful trigger has no Contentful tool",
  },
  nothingToDeliver: {
    defaultMessage:
      "Nothing produces a result yet. Add a skill that checks, summarises or researches something, or write instructions.",
    id: "sgGvzPrbqO",
    description: "A still-needed step: only delivery skills are attached",
  },
  toolUpdatedWorkflow: {
    defaultMessage: "Updated the workflow",
    id: "bXMU39hmQJ",
    description:
      "Line in the assistant panel for a finished tool call on a visual workflow that did not list its changes",
  },
  toolUpdatedWorkflowCount: {
    defaultMessage: "Updated the workflow · {count, plural, one {# change} other {# changes}}",
    id: "UIxKl4gSfi",
    description:
      "Line in the assistant panel for a finished tool call on a visual workflow, which opens to list the changes",
  },
  toolNoChangesWorkflow: {
    defaultMessage: "No changes made to the workflow",
    id: "5NY8ijgpii",
    description:
      "Line in the assistant panel under a reply, or a tool call, that left the visual workflow as it was",
  },
  pageEditsCountWorkflow: {
    defaultMessage: "You edited the workflow · {count, plural, one {# change} other {# changes}}",
    id: "qwKm4yzub8",
    description:
      "Line above a message of the person's in the assistant panel, which opens to list what they changed on the visual workflow themselves before sending it",
  },
  changesOnCanvas: {
    defaultMessage:
      "The assistant’s changes are on the canvas. Undo takes them back. Nothing is saved until you click Save.",
    id: "bZKwFr1ByM",
    description:
      "Line at the end of the assistant panel while a visual workflow holds changes of the assistant that are not saved",
  },
  promptLabel: {
    defaultMessage: "Describe the automation",
    id: "wU/mAJtu+z",
    description: "Accessible label of the box where the user describes the automation they want",
  },
  promptPlaceholder: {
    defaultMessage:
      "Describe what you want to automate. For example: every Monday, summarise what changed in our translations and post it to Slack.",
    id: "94qaE7Dohi",
    description: "Placeholder of the box where the user describes the automation they want",
  },
  submitPrompt: {
    defaultMessage: "Set it up",
    id: "61DJfcncyr",
    description:
      "Button that sends the user's description to the assistant to build the automation",
  },
  aiFeaturesRequired: {
    defaultMessage: "The assistant needs a plan with AI features.",
    id: "BcMa5KTy8c",
    description:
      "Shown in place of the assistant prompt box when the workspace plan does not include AI features",
  },
});
