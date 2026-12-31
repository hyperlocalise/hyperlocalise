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

export const qaCheckMessages = defineMessages({
  check: { defaultMessage: "Check", description: "QA review: check", id: "B/1vDLGgys" },
  not_localized: {
    defaultMessage: "Missing translation",
    description: "QA review: not_localized",
    id: "lm8uSjSdQw",
  },
  whitespace_only: {
    defaultMessage: "Only spaces",
    description: "QA review: whitespace_only",
    id: "9yRXgOt/A2",
  },
  same_as_source: {
    defaultMessage: "Same as source",
    description: "QA review: same_as_source",
    id: "YI9x5RF2V6",
  },
  escaped_char_mismatch: {
    defaultMessage: "Unexpected escape characters",
    description: "QA review: escaped_char_mismatch",
    id: "VDEy+gyPQ0",
  },
  length: {
    defaultMessage: "Character limit exceeded",
    description: "QA review: length",
    id: "T1n1qJt8t+",
  },
  placeholder_mismatch: {
    defaultMessage: "Placeholder mismatch",
    description: "QA review: placeholder_mismatch",
    id: "Z2Ck8nRIGO",
  },
  glossary_violation: {
    defaultMessage: "Glossary terminology",
    description: "QA review: glossary_violation",
    id: "F112ZDElyz",
  },
  format: {
    defaultMessage: "Format, tags & ICU",
    description: "QA review: format",
    id: "dJR/duuZmP",
  },
  whitespace_mismatch: {
    defaultMessage: "Leading & trailing spaces",
    description: "QA review: whitespace_mismatch, leading, trailing or non-breaking spaces differ",
    id: "qKD0A/Rm9x",
  },
  tag_spaces: {
    defaultMessage: "Spaces around tags",
    description: "QA review: tag_spaces, a space beside a tag inside the text is missing or extra",
    id: "G6a+X0f7E8",
  },
  custom_check: {
    defaultMessage: "Custom checks",
    description: "QA review: custom_check, a rule the project wrote itself",
    id: "ukTsvZsZaA",
  },
  spelling: {
    defaultMessage: "Spelling",
    description: "QA review: spelling",
    id: "pdJV+o9lWH",
  },
  numbers_mismatch: {
    defaultMessage: "Numbers",
    description: "QA review: numbers mismatch",
    id: "55pv/fQdGW",
  },
  punctuation_mismatch: {
    defaultMessage: "Ending punctuation",
    description: "QA review: punctuation mismatch",
    id: "KMCkdidgwq",
  },
  character_case_mismatch: {
    defaultMessage: "Capitalization",
    description: "QA review: character case mismatch",
    id: "0RJcnzvDSO",
  },
  stray_text: {
    defaultMessage: "Stray text",
    id: "yPagVlx15p",
    description:
      "QA review: text in a translation that does not belong there, such as letters from another writing system",
  },
  unreachable_plural_case: {
    defaultMessage: "Unreachable plural case",
    description: "QA review: unreachable_plural_case",
    id: "0aZjyrf1Pz",
  },
  guideline: {
    defaultMessage: "Guidelines",
    description: "QA review: guideline check that runs in the editor and in project scans",
    id: "igEEUV9KY8",
  },
  quality_estimate: {
    defaultMessage: "Estimated quality",
    description: "QA review: per-segment AI quality estimate check",
    id: "2bbc7EgHVF",
  },
  grammar: {
    defaultMessage: "Grammar",
    description: "QA review: AI check for grammar mistakes in a translation",
    id: "YIQA/M8s0K",
  },
  unedited_match: {
    defaultMessage: "Unedited TM match",
    id: "/MKqZZbUJR",
    description:
      "QA review: check for a translation used from a similar translation memory entry without a change",
  },
  reviewer_annotation: {
    defaultMessage: "Marked by a reviewer",
    description: "QA review: an MQM error a reviewer marked by hand in a translation",
    id: "xmYAgntAkd",
  },
});
