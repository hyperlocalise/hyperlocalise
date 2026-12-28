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
import type { IntlShape } from "react-intl";

import { issueLabelMessages as messages } from "./issue-labels.messages";

export const issueStatusValues = ["open", "in_progress", "resolved", "wont_fix"] as const;
export type IssueStatusValue = (typeof issueStatusValues)[number];

export const issuePriorityValues = ["P0", "P1", "P2"] as const;
export type IssuePriorityValue = (typeof issuePriorityValues)[number];

export const issueTypeValues = [
  "general_question",
  "translation_mistake",
  "context_request",
  "source_mistake",
  "glossary_violation",
  "qa_failure",
] as const;
export type IssueTypeValue = (typeof issueTypeValues)[number];

export const issueLinkKindValues = [
  "content_editor_segment",
  "native_issue",
  "provider_issue",
  "agent_run",
  "url",
  "manual",
] as const;
export type IssueLinkKindValue = (typeof issueLinkKindValues)[number];

function formatUnknownLabel(value: string) {
  return value.replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

/** A query about a string that names no language is about the string in every language. */
export function isForAllLanguages(issue: {
  targetLocale: string | null;
  key?: string | null;
  translationKeyId?: string | null;
}) {
  return !issue.targetLocale && Boolean(issue.key || issue.translationKeyId);
}

export function issueStatusLabel(intl: IntlShape, status: string) {
  switch (status as IssueStatusValue) {
    case "open":
      return intl.formatMessage(messages.statusOpen);
    case "in_progress":
      return intl.formatMessage(messages.statusInProgress);
    case "resolved":
      return intl.formatMessage(messages.statusResolved);
    case "wont_fix":
      return intl.formatMessage(messages.statusWontFix);
    default:
      return formatUnknownLabel(status);
  }
}

export function issueTypeLabel(intl: IntlShape, value: string) {
  switch (value as IssueTypeValue) {
    case "general_question":
      return intl.formatMessage(messages.issueTypeGeneralQuestion);
    case "translation_mistake":
      return intl.formatMessage(messages.issueTypeTranslationMistake);
    case "context_request":
      return intl.formatMessage(messages.issueTypeContextRequest);
    case "source_mistake":
      return intl.formatMessage(messages.issueTypeSourceMistake);
    case "glossary_violation":
      return intl.formatMessage(messages.issueTypeGlossaryViolation);
    case "qa_failure":
      return intl.formatMessage(messages.issueTypeQaFailure);
    default:
      return formatUnknownLabel(value);
  }
}

export function issuePriorityLabel(_intl: IntlShape, priority: string) {
  return priority;
}

export function issuePriorityVariant(priority: string) {
  switch (priority as IssuePriorityValue) {
    case "P0":
      return "destructive" as const;
    case "P1":
      return "warning" as const;
    case "P2":
      return "secondary" as const;
    default:
      return "outline" as const;
  }
}

export function linkKindLabel(intl: IntlShape, value: string) {
  switch (value as IssueLinkKindValue) {
    case "content_editor_segment":
      return intl.formatMessage(messages.linkKindCatSegment);
    case "native_issue":
      return intl.formatMessage(messages.linkKindNativeIssue);
    case "provider_issue":
      return intl.formatMessage(messages.linkKindProviderIssue);
    case "agent_run":
      return intl.formatMessage(messages.linkKindAgentRun);
    case "url":
      return intl.formatMessage(messages.linkKindUrl);
    case "manual":
      return intl.formatMessage(messages.linkKindManual);
    default:
      return formatUnknownLabel(value);
  }
}

export function isClosedIssueStatus(status: string) {
  return status === "resolved" || status === "wont_fix";
}
