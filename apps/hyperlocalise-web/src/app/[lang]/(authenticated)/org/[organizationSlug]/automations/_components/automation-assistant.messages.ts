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

export const automationAssistantMessages = defineMessages({
  turnInProgress: {
    defaultMessage: "The assistant is still working on an earlier request. Wait for it to finish.",
    id: "7zAhPmoyO3",
    description:
      "Error under a message in the assistant panel when a turn is already running for this session",
  },
  sessionOutOfDate: {
    defaultMessage:
      "Not sent. This conversation has carried on in another tab or window. Reload the page to continue here.",
    id: "iIr+QqXvyb",
    description:
      "Error under a message in the assistant panel when the conversation has had a turn this page has not seen",
  },
  errorGeneric: {
    defaultMessage: "The assistant couldn't reply. Try again.",
    id: "FrajRFoHf6",
    description: "Error under a message in the assistant panel when its turn fails",
  },
  toolLineName: {
    defaultMessage: "Name set to “{name}”",
    id: "9/fFWZ/N5x",
    description: "Listed change of the assistant: the automation was named",
  },
  toolLineInstructionsRewritten: {
    defaultMessage: "Instructions rewritten",
    id: "W2x+fZoaB/",
    description: "Listed change of the assistant: the instructions were written or rewritten",
  },
  toolLineInstructionsCleared: {
    defaultMessage: "Instructions cleared",
    id: "rrcSt6OXke",
    description: "Listed change of the assistant: the instructions were emptied",
  },
  toolLineTrigger: {
    defaultMessage: "Trigger: {trigger}",
    id: "B89dpJolat",
    description:
      "Listed change of the assistant: when the automation runs, such as 'On a schedule'",
  },
  toolLineTriggerBranches: {
    defaultMessage: "{trigger} · {branches}",
    id: "LactCqGkxG",
    description:
      "A GitHub trigger followed by the branches it watches, inside a listed change of the assistant",
  },
  toolLineSkillAdded: {
    defaultMessage: "Added skill: {skill}",
    id: "t1ZP8XrgYe",
    description: "Listed change of the assistant: a skill was attached",
  },
  toolLineSkillRemoved: {
    defaultMessage: "Removed skill: {skill}",
    id: "RSk6GpbkWr",
    description: "Listed change of the assistant: a skill was taken off",
  },
  toolLineSkillNeedsConnection: {
    defaultMessage: "Not added: {skill}. Connect {integrations} first.",
    id: "ZGAmtoXmfT",
    description: "Listed step the assistant left out: a skill whose integration is not connected",
  },
  toolLineSkillWrongTrigger: {
    defaultMessage: "Not added: {skill}. It cannot run on this trigger.",
    id: "wRjR3Q5lZO",
    description: "Listed step the assistant left out: a skill that does not work with the trigger",
  },
  pageEditNameCleared: {
    defaultMessage: "Name cleared",
    id: "0H5pl9VPXc",
    description: "Listed change the person made on the page: the automation's name was emptied",
  },
  pageEditSwitchedOn: {
    defaultMessage: "Switched on",
    id: "XRVoKH5pyY",
    description: "Listed change the person made on the page: the automation was switched on",
  },
  pageEditSwitchedOff: {
    defaultMessage: "Switched off",
    id: "jodRzGHD9D",
    description: "Listed change the person made on the page: the automation was switched off",
  },
  pageEditOther: {
    defaultMessage: "Other settings changed",
    id: "DsTO8y8qOe",
    description:
      "Listed change the person made on the page: a setting the assistant does not set, such as the repository or the project",
  },
  toolLineNodeAdded: {
    defaultMessage: "Added the {node} step",
    id: "F7MPcZxBJI",
    description:
      "Line in the assistant's change list: a node was added to the workflow; {node} is the node type's title",
  },
  toolLineNodeRemoved: {
    defaultMessage: "Removed the {node} step",
    id: "JisM1jWILg",
    description:
      "Line in the assistant's change list: a node was removed from the workflow; {node} is the node type's title",
  },
  toolLineNodeConfigured: {
    defaultMessage: "Changed {fields} on the {node} step",
    id: "7tK9YSDkvx",
    description:
      "Line in the assistant's change list: a node's settings were changed; {fields} lists the settings, {node} is the node type's title",
  },
  toolLineEdgeAdded: {
    defaultMessage: "Connected {source} to {target}",
    id: "lEXKxwEywz",
    description:
      "Line in the assistant's change list: two workflow nodes were connected, named by their ids",
  },
  toolLineEdgeRemoved: {
    defaultMessage: "Disconnected {source} from {target}",
    id: "KXlC8hrmGf",
    description:
      "Line in the assistant's change list: a connection between two workflow nodes was removed, named by their ids",
  },
  toolLineWorkflowRenamed: {
    defaultMessage: 'Renamed the workflow to "{name}"',
    id: "NOPoUyz/8O",
    description: "Line in the assistant's change list: the workflow was given a new name",
  },
  toolLineRejectedAdd: {
    defaultMessage: "Couldn't add a step",
    id: "xoFCWizyax",
    description: "Line in the assistant's change list: adding a step to the workflow was refused",
  },
  toolLineRejectedRemove: {
    defaultMessage: "Couldn't remove a step",
    id: "9YaWofz8Aw",
    description:
      "Line in the assistant's change list: removing a step from the workflow was refused",
  },
  toolLineRejectedConnect: {
    defaultMessage: "Couldn't connect two steps",
    id: "1OSRKDZXTE",
    description: "Line in the assistant's change list: connecting two workflow steps was refused",
  },
  toolLineRejectedDisconnect: {
    defaultMessage: "Couldn't disconnect two steps",
    id: "03ohfd1ln8",
    description:
      "Line in the assistant's change list: disconnecting two workflow steps was refused",
  },
  toolLineRejectedConfigure: {
    defaultMessage: "Couldn't change a step's settings",
    id: "V0LXdiiyib",
    description:
      "Line in the assistant's change list: changing a workflow step's settings was refused",
  },
  toolLineRejectedRename: {
    defaultMessage: "Couldn't rename the workflow",
    id: "fW7i48v7af",
    description: "Line in the assistant's change list: renaming the workflow was refused",
  },
  toolLineNodeConfiguredSettings: {
    defaultMessage: "Changed the settings of the {node} step",
    id: "JC/7r38rMk",
    description:
      "Line in the assistant's change list: a node's settings were changed, none of which has a name to show; {node} is the node type's title",
  },
  toolLineOtherSettings: {
    defaultMessage: "{count, plural, one {one other setting} other {# other settings}}",
    id: "091kJoAeYj",
    description:
      "The last item in the list of changed settings of a node, for settings with no name to show, as in 'Changed Message and one other setting'",
  },
  pageEditWorkflowNameCleared: {
    defaultMessage: "Cleared the workflow's name",
    id: "VluH2EAHsX",
    description: "Line in the list of what the person changed on the workflow themselves",
  },
});
