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

export const syncPageMessages = defineMessages({
  title: {
    defaultMessage: "Sync",
    id: "DfzvKOr5wG",
    description: "Title of the project Sync page",
  },
  description: {
    defaultMessage: "Where this project's content comes from, and where translations go back.",
    id: "PKlwsbIw0G",
    description: "Description of the project Sync page",
  },
  loadFailed: {
    defaultMessage: "Couldn't load what feeds this project",
    id: "l0X4JEnWTh",
    description: "Error title on the project Sync page",
  },
  add: {
    defaultMessage: "Add content",
    id: "K05ELSELh/",
    description: "Button that opens a menu of ways to bring content into a project",
  },
  addRepository: {
    defaultMessage: "GitLab or Bitbucket repository",
    id: "jwGkx8SWX+",
    description: "Menu item that opens the repository sync settings of a project",
  },
  addRepositoryHint: {
    defaultMessage: "Pull source files, send translations back",
    id: "/87lxmhN7M",
    description: "Hint under the GitLab or Bitbucket menu item",
  },
  addGithub: {
    defaultMessage: "GitHub repository",
    id: "jNxLcjxyvG",
    description: "Menu item that opens the workspace integrations, to connect a GitHub repository",
  },
  addGithubHint: {
    defaultMessage: "Set up in Integrations",
    id: "+mudU+TKVt",
    description: "Hint under the GitHub repository menu item",
  },
  addAutomation: {
    defaultMessage: "Website, help center or marketing tool",
    id: "vJ4KxfDi2d",
    description:
      "Menu item that starts a new automation which brings content in from another service",
  },
  addAutomationHint: {
    defaultMessage: "Contentful, Zendesk, Notion, HubSpot and more",
    id: "E2Em5NYGfH",
    description: "Hint under the menu item for other services; the names are products",
  },
  upload: {
    defaultMessage: "Upload files",
    id: "LAfQCO4A/T",
    description: "Menu item and button that open the Files page of the project",
  },
  uploadHint: {
    defaultMessage: "Any supported format",
    id: "ov896RMWys",
    description: "Hint under the Upload files menu item",
  },
  emptyTitle: {
    defaultMessage: "Nothing feeds this project yet",
    id: "t/t8UBWbm4",
    description: "Title of the empty project Sync page",
  },
  emptyDescription: {
    defaultMessage:
      "Connect a repository or another service, or upload files. One project can take content from many places, and you see all of them here.",
    id: "27LjGXB6r8",
    description: "Description of the empty project Sync page",
  },
  emptyDescriptionReadOnly: {
    defaultMessage: "Repositories, other services and uploads show here once someone adds them.",
    id: "Xw2afNpSaK",
    description: "Description of the empty project Sync page for people who can't add anything",
  },
  managersOnly: {
    defaultMessage:
      "Admins and localization managers also see GitHub repositories and automations here.",
    id: "ZxPJ2yg2l5",
    description: "Note under the project Sync table for people with fewer rights",
  },
});
