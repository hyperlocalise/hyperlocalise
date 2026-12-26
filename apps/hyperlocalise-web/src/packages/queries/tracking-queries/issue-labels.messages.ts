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

export const issueLabelMessages = defineMessages({
  issueTypeGeneralQuestion: {
    defaultMessage: "General question",
    id: "4iAGuhOoL/",
    description: "Issue Sheet issue type option for a general question",
  },
  issueTypeTranslationMistake: {
    defaultMessage: "Translation mistake",
    id: "G6UECKdIQ0",
    description: "Issue Sheet issue type option for a translation mistake",
  },
  issueTypeContextRequest: {
    defaultMessage: "Context request",
    id: "clCA8uRLFv",
    description: "Issue Sheet issue type option for a context request",
  },
  issueTypeSourceMistake: {
    defaultMessage: "Source mistake",
    id: "ez8PrKiaQJ",
    description: "Issue Sheet issue type option for a source mistake",
  },
  issueTypeGlossaryViolation: {
    defaultMessage: "Glossary violation",
    id: "hhvHbeOb/+",
    description: "Issue Sheet issue type option for a glossary violation",
  },
  issueTypeQaFailure: {
    defaultMessage: "QA failure",
    id: "IrBIXRrQQ2",
    description: "Issue Sheet issue type option for a QA failure",
  },
  statusOpen: {
    defaultMessage: "Open",
    id: "LTjIAI6GQC",
    description: "Issue Sheet status option when an issue is open",
  },
  statusInProgress: {
    defaultMessage: "In progress",
    id: "/KZjaB2GIT",
    description: "Issue Sheet status option when an issue is in progress",
  },
  statusResolved: {
    defaultMessage: "Resolved",
    id: "ad1N8PatES",
    description: "Issue Sheet status option when an issue is resolved",
  },
  statusWontFix: {
    defaultMessage: "Won’t fix",
    id: "G0DAu7HpBC",
    description: "Issue Sheet status option when an issue will not be fixed",
  },
  linkKindCatSegment: {
    defaultMessage: "Content Editor string",
    id: "f2/3gxceXV",
    description: "Issue Sheet link kind for a Content Editor segment",
  },
  linkKindNativeIssue: {
    defaultMessage: "Native query",
    id: "3bRbz/W+U/",
    description: "Issue Sheet link kind for a native issue",
  },
  linkKindProviderIssue: {
    defaultMessage: "Provider query",
    id: "Mr2aS7bd0N",
    description: "Issue Sheet link kind for a provider issue",
  },
  linkKindAgentRun: {
    defaultMessage: "Agent run",
    id: "te38CqnzSy",
    description: "Issue Sheet link kind for an agent run",
  },
  linkKindUrl: {
    defaultMessage: "URL",
    id: "q4WpE1QriH",
    description: "Issue Sheet link kind for an external URL",
  },
  linkKindManual: {
    defaultMessage: "Manual",
    id: "WUFTI428rT",
    description: "Issue Sheet link kind for a manually created issue",
  },
  allLanguages: {
    defaultMessage: "All languages",
    id: "KLcmuUqhSs",
    description: "The language of a query that is about a string in every language",
  },
});
