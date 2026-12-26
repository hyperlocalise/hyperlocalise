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
"use client";

import { defineMessages } from "react-intl";

export const integrationsPageContentMessages = defineMessages({
  tmsRequestHint: {
    defaultMessage: "Use the Request TMS support button below to email us.",
    id: "fyOVtj8daW",
    description: "Tooltip on locked external TMS connections",
  },
  tmsRequestDescription: {
    defaultMessage: "External TMS connections are available on request. Tell us which TMS you use.",
    id: "uiPBo90loD",
    description: "Explanation below the external TMS integrations",
  },
  tmsRequestButton: {
    defaultMessage: "Request TMS support",
    id: "IPL1OivDUe",
    description: "Opens an email requesting an external TMS connection",
  },
  tmsRequestSubject: {
    defaultMessage: "External TMS support for {workspace}",
    id: "4ZMiSH7V/V",
    description: "Subject of the external TMS support request email",
  },
  tmsRequestBody: {
    defaultMessage:
      "Hi Hyperlocalise, please enable an external TMS connection for our workspace. We use [TMS name].",
    id: "4lcez2Swjw",
    description: "Draft email for the user to complete with their TMS name",
  },
  tmsCategory: {
    defaultMessage: "Translation Management System",
    id: "AvXpNmaez+",
    description: "Integrations page section heading for TMS providers",
  },
  mcpServersCategory: {
    defaultMessage: "MCP servers",
    id: "D2ZrcxejKr",
    description: "Category label for MCP server connections on the Integrations page",
  },
  seoToolsCategory: {
    defaultMessage: "SEO tools",
    id: "basdUhXB4X",
    description: "Category label for SEO tool connections on the Integrations page",
  },
  experimentationCategory: {
    defaultMessage: "Experimentation",
    id: "SC/0sLWYV4",
    description: "Integrations page section heading for experimentation tools",
  },
  hyperlabName: {
    defaultMessage: "Hyperlab",
    id: "dj/oJykkFj",
    description: "Built-in market experiments product name on the integrations page",
  },
  hyperlabDetail: {
    defaultMessage: "Test a change with some users before you show it to everyone.",
    id: "Rk8U85urY5",
    description: "Built-in experiments product description on the integrations page",
  },
  cmsCategory: {
    defaultMessage: "Content & publishing",
    id: "snHz5G+RBI",
    description: "Integrations page section heading for content and publishing connectors",
  },
  contentPublishingFilesName: {
    defaultMessage: "Pages",
    id: "WYPwI9kUrL",
    description: "Built-in pages integration name on the integrations page",
  },
  contentPublishingFilesDetail: {
    defaultMessage: "Create, edit, and publish localized pages from Hyperlocalise.",
    id: "ZQP7LGFxPh",
    description: "Built-in content integration description on the integrations page",
  },
  hyperSeoName: {
    defaultMessage: "HyperSEO",
    id: "l2rdlltKQu",
    description: "Built-in SEO product name on the integrations page",
  },
  hyperSeoDetail: {
    defaultMessage:
      "Keyword research, rankings, technical SEO, content optimization, and locale-aware audits built into Hyperlocalise.",
    id: "1VHN7KiWQG",
    description: "Built-in SEO product description on the integrations page",
  },
  tmsNativeName: {
    defaultMessage: "Projects & files",
    id: "sPnHTuWYkS",
    description: "Built-in translation workspace name on the integrations page",
  },
  tmsNativeDetail: {
    defaultMessage:
      "Manage translations, jobs, and memories in Hyperlocalise without an external TMS.",
    id: "M+1IVHnYL6",
    description: "Built-in translation workspace description on the integrations page",
  },
  tmsCrowdinName: {
    defaultMessage: "Crowdin",
    id: "b1aqjjuIqX",
    description: "Crowdin TMS integration name on the integrations page",
  },
  tmsCrowdinDetail: {
    defaultMessage:
      "Connect to browse Crowdin projects alongside native Hyperlocalise projects. Project and job data is read live from Crowdin when you open it.",
    id: "F63lYTb8dq",
    description: "Crowdin TMS integration description on the integrations page",
  },
  tmsLokaliseName: {
    defaultMessage: "Lokalise",
    id: "7bhDbepHzq",
    description: "Lokalise TMS integration name on the integrations page",
  },
  tmsLokaliseDetail: {
    defaultMessage:
      "Connect to browse Lokalise projects, tasks, glossaries, and translation memories with user OAuth.",
    id: "KsWSfbuaLd",
    description: "Lokalise TMS integration description on the integrations page",
  },
  tmsPhraseName: {
    defaultMessage: "Phrase",
    id: "PNU13RfDla",
    description: "Phrase TMS integration name on the integrations page",
  },
  tmsSmartlingName: {
    defaultMessage: "Smartling",
    id: "7nMUUnudcv",
    description: "Smartling TMS integration name on the integrations page",
  },
  tmsSmartlingDetail: {
    defaultMessage: "Connect enterprise localization programs.",
    id: "4HsCO20k/1",
    description: "Smartling TMS integration description on the integrations page",
  },
  contentfulName: {
    defaultMessage: "Contentful",
    id: "msm7HmNNfJ",
    description: "Contentful CMS integration name on the integrations page",
  },
  contentfulDetail: {
    defaultMessage: "CMS connector for agentic article translation and draft writeback.",
    id: "YrDOYyksrv",
    description: "Contentful CMS integration description on the integrations page",
  },
  disconnect: {
    defaultMessage: "Disconnect",
    id: "PJoDNnwjRj",
    description: "Button label to disconnect a provider",
  },
  contentfulHelpCenterDefaultName: {
    defaultMessage: "Contentful Help Center",
    id: "w9jgu/gyZT",
    description: "Default display name for a new Contentful CMS connection",
  },
});
