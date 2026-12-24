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

export const aiSwitchMessages = defineMessages({
  label: {
    defaultMessage: "Use AI",
    id: "BUfS8z2E0C",
    description:
      "Label of the switch that lets AI work on a workspace's, team's or project's content",
  },
  workspaceDescription: {
    defaultMessage:
      "When this is off, nothing in this workspace is sent to AI models, or to DeepL, Google Translate or Lara. AI translation, suggestions, agents and automations stop. Translation memory, glossaries, checks and people's work go on as before.",
    id: "Ji+RLIscqm",
    description: "What switching AI off does for a whole workspace, under the switch",
  },
  teamDescription: {
    defaultMessage:
      "When this is off, nothing in the projects this team owns is sent to AI models, or to DeepL, Google Translate or Lara. Translation memory, glossaries, checks and people's work go on as before.",
    id: "HjvncxHOMx",
    description: "What switching AI off does for the projects of a team, under the switch",
  },
  projectDescription: {
    defaultMessage:
      "When this is off, nothing in this project is sent to AI models, or to DeepL, Google Translate or Lara. Translation memory, glossaries, checks and people's work go on as before.",
    id: "lF9rn4Jtwy",
    description: "What switching AI off does for one project, under the switch",
  },
  offForWorkspace: {
    defaultMessage:
      "AI is off for the whole workspace, so it stays off here whatever this switch says.",
    id: "OiRSdxHffw",
    description:
      "Note under a team's or project's AI switch when the workspace has switched AI off, which wins",
  },
  offForTeam: {
    defaultMessage:
      "AI is off for the team that owns this project, so it stays off here whatever this switch says.",
    id: "omYrSiCmWB",
    description: "Note under a project's AI switch when its team has switched AI off, which wins",
  },
  confirmTitle: {
    defaultMessage: "Switch AI on?",
    id: "doqHH/vS7I",
    description: "Title of the dialog that asks before AI is switched back on",
  },
  confirmWorkspace: {
    defaultMessage:
      "AI can then read and translate this workspace's content again, except in teams and projects that keep it off. Automations that use AI start running again.",
    id: "QVh1OJ4wlX",
    description: "What switching AI back on does for a whole workspace, in the confirmation dialog",
  },
  confirmTeam: {
    defaultMessage:
      "AI can then read and translate the content of this team's projects again, except in projects that keep it off. Automations that use AI start running again.",
    id: "KwB/quR01t",
    description: "What switching AI back on does for a team's projects, in the confirmation dialog",
  },
  confirmProject: {
    defaultMessage:
      "AI can then read and translate this project's content again. Automations that use AI start running again.",
    id: "tZzeZIaZHr",
    description: "What switching AI back on does for one project, in the confirmation dialog",
  },
  confirm: {
    defaultMessage: "Switch AI on",
    id: "qE3mWnzVmN",
    description: "Button that confirms switching AI back on",
  },
  cancel: {
    defaultMessage: "Keep AI off",
    id: "R7f5mhZ4Zk",
    description: "Button that closes the dialog and leaves AI switched off",
  },
  switchedOn: {
    defaultMessage: "AI is switched on",
    id: "kqxd0/RoJ2",
    description: "Toast after AI was switched on",
  },
  switchedOff: {
    defaultMessage: "AI is switched off",
    id: "ekwIqPSUIH",
    description: "Toast after AI was switched off",
  },
  saveFailed: {
    defaultMessage: "Could not change the AI setting. Try again.",
    id: "39uwq96O+9",
    description: "Toast when switching AI on or off failed",
  },
  loadFailed: {
    defaultMessage: "Could not load the AI setting. Refresh the page to try again.",
    id: "DjVS9y6II9",
    description: "Shown in place of the AI switch when its value could not be loaded",
  },
  sectionTitle: {
    defaultMessage: "AI",
    id: "8mPj+j4w/L",
    description: "Title of the settings section that holds the switch for AI",
  },
  noticeWorkspace: {
    defaultMessage: "AI is switched off for this workspace.",
    id: "2dwl2Hj/EQ",
    description: "Shown in place of a chat or AI box when the workspace has switched AI off",
  },
  noticeTeam: {
    defaultMessage: "AI is switched off for the team that owns this project.",
    id: "WJx3OQqBVK",
    description: "Shown in place of an AI box when the project's team has switched AI off",
  },
  noticeProject: {
    defaultMessage: "AI is switched off for this project.",
    id: "8cJbJ1H0lc",
    description: "Shown in place of an AI box when the project has switched AI off",
  },
});
