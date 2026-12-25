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

export const contentEditorGlossaryChecksMessages = defineMessages({
  complianceLabel: {
    defaultMessage: "Glossary compliance",
    id: "8BeERYABTz",
    description: "CAT format check label for glossary compliance summary",
  },
  compliancePassMessage: {
    defaultMessage: "Approved glossary terms are used correctly and forbidden terms are absent.",
    id: "irDjU9PSS4",
    description: "CAT format check message when glossary terms pass validation",
  },
  forbiddenTermLabel: {
    defaultMessage: "Forbidden glossary term",
    id: "8OHSn5eQCa",
    description: "CAT format check label when a forbidden glossary term appears in the target",
  },
  forbiddenTermMessage: {
    defaultMessage: 'Forbidden term "{term}" appears in the target translation.',
    id: "ivdHFzfBNo",
    description: "CAT format check message when a forbidden glossary term appears in the target",
  },
  missingTermLabel: {
    defaultMessage: "Glossary term mismatch",
    id: "lN7mrKGBHB",
    description: "CAT format check label when a required glossary rendering is missing",
  },
  missingTermMessage: {
    defaultMessage:
      'Source term "{sourceTerm}" should be translated as "{targetTerm}" per the glossary.',
    id: "nG1gispZFL",
    description: "CAT format check message when a required glossary rendering is missing",
  },
});
