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

/** One check that failed or warned on a translation revision's text. */
export type TranslationRevisionQaFailure = {
  /** Check id as go-svc's segment validator reports it, for example `format-parity`. */
  id: string;
  status: "fail" | "warn";
  category?: string;
};

/** What wrote the revision and so triggered the check. */
export type TranslationRevisionQaTrigger =
  | "editor_save"
  | "editor_approve"
  | "editor_status"
  | "editor_replace"
  | "translation_job";

/**
 * QA checks run on a translation revision's text when it was written. Matches
 * `revisionQaCheck` in apps/go-svc/editor-cat-qa-check.go. Null on revisions written without a
 * check (imports, restores, older writes).
 */
export type TranslationRevisionQaCheck = {
  version: number;
  /** `server` checks ran in go-svc; `job` checks ran in the translation job before writing. */
  checkedBy: "server" | "job";
  trigger: TranslationRevisionQaTrigger;
  /** Optional segment QA modes that ran; format and length checks always run. */
  modes: string[];
  failed: TranslationRevisionQaFailure[];
  /** The person chose to save past the issues. */
  overridden: boolean;
  /** Checks only the editor runs (spelling, glossary, guideline) that it reported failing. */
  editorReported?: TranslationRevisionQaFailure[];
};

/**
 * What the editor sends with a save: whether the person chose to save anyway, and the failing
 * checks only the editor runs. go-svc re-runs the rest itself. Matches `editorCatQaReport` in
 * apps/go-svc/editor-cat-qa-check.go.
 */
export type TranslationSaveQaReport = {
  overridden: boolean;
  failed: TranslationRevisionQaFailure[];
};
