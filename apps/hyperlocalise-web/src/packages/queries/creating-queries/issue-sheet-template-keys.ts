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
/**
 * Template keys, deliberately distinct from the issue types so that a mix-up is a type error.
 * Provenance only: `template_key` on an issue records which template created it, independent of the
 * issue's own (mutable) type.
 */
export const issueSheetTemplateKeys = [
  "tpl_translation_mistake",
  "tpl_source_mistake",
  "tpl_context_request",
  "tpl_glossary_violation",
  "tpl_qa_failure",
] as const;

export type IssueSheetTemplateKey = (typeof issueSheetTemplateKeys)[number];
