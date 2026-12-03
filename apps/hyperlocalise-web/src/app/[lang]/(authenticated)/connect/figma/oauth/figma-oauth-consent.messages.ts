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

export const figmaOauthConsentMessages = defineMessages({
  title: {
    defaultMessage: "Connect Figma to Hyperlocalise",
    id: "wvz6JBopgC",
    description: "Title for the Figma OAuth consent page",
  },
  description: {
    defaultMessage:
      "The Hyperlocalise plugin in Figma is asking to work with your workspace. Choose where its uploads go.",
    id: "sdEEfjp8g3",
    description: "Description for the Figma OAuth consent page",
  },
  missingRequest: {
    defaultMessage:
      "This Figma sign-in request is missing or has expired. Open the Hyperlocalise plugin in Figma and choose Connect again.",
    id: "EWMALnWgZD",
    description: "Error when the Figma OAuth request cookie is missing",
  },
  figmaLogoAlt: {
    defaultMessage: "Figma",
    id: "TJ/qBjm18F",
    description: "Alt text for the Figma mark on the OAuth consent page",
  },
  noConnections: {
    defaultMessage:
      "No workspace has a Figma connection yet. Add one in Integrations, then choose Connect in the Figma plugin again.",
    id: "BnvdfMajWx",
    description: "Empty state when the user has no Figma connections to authorize",
  },
  allConnectionsOff: {
    defaultMessage:
      "Your Figma connections are turned off. Turn one on in Integrations, then choose Connect in the Figma plugin again.",
    id: "GqfELcBm9a",
    description: "Empty state when every Figma connection the user can see is disabled",
  },
  openIntegrations: {
    defaultMessage: "Open Integrations",
    id: "zL1SPi+Eok",
    description: "Link to create a Figma connection before OAuth consent",
  },
  connectionLabel: {
    defaultMessage: "Connect through",
    id: "rtnWVtRFRR",
    description: "Label for the Figma connection picker on the OAuth consent page",
  },
  connectionOption: {
    defaultMessage: "{workspace} · {connection}",
    id: "iYrJ9kmjG2",
    description:
      "Option in the Figma connection picker: workspace name, then the connection's display name",
  },
  singleConnectionLabel: {
    defaultMessage: "Connecting through",
    id: "zVt/d7DlCW",
    description: "Label above the only Figma connection available on the OAuth consent page",
  },
  permissionsTitle: {
    defaultMessage: "The plugin will be able to",
    id: "A89vwj2tSo",
    description: "Heading for the list of what the Figma plugin can do after approval",
  },
  permissionProjects: {
    defaultMessage: "See the projects you can open in this workspace",
    id: "qb1Hzn4qSY",
    description: "Figma consent permission: list projects",
  },
  permissionUpload: {
    defaultMessage: "Upload design text and frame screenshots",
    id: "BXQ1Wq4f2m",
    description: "Figma consent permission: upload source text and screenshots",
  },
  permissionTranslations: {
    defaultMessage: "Bring translations back into your Figma files",
    id: "Wf8gnyq42y",
    description: "Figma consent permission: read translations",
  },
  roleNote: {
    defaultMessage:
      "It works with your role in the workspace. You can turn the connection off in Integrations at any time.",
    id: "72G8ilJ+Qg",
    description: "Note under the Figma consent permission list",
  },
  disabledConnections: {
    defaultMessage:
      "{count, plural, one {# connection is} other {# connections are}} turned off and not listed.",
    id: "BBqZcjVr7t",
    description: "Note that some Figma connections are disabled and hidden from the picker",
  },
  manageConnections: {
    defaultMessage: "Manage connections",
    id: "RyxFrW+kY8",
    description: "Link to Integrations from the Figma consent page",
  },
  allow: {
    defaultMessage: "Allow access",
    id: "/8khRIMh0p",
    description: "Approve Figma OAuth access",
  },
  deny: {
    defaultMessage: "Deny",
    id: "lB0h34jODa",
    description: "Deny Figma OAuth access",
  },
});
