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
import type { MessageDescriptor } from "react-intl";

import {
  jobFailureCodeMessages as messages,
  jobRetryCauseMessages,
} from "./job-failure-code.messages";

const MESSAGE_BY_CODE: Record<string, MessageDescriptor> = {
  sandbox_timeout: messages.timedOut,
  timeout: messages.timedOut,
  leftover_locales: messages.leftoverLocales,
  source_file_not_found: messages.sourceFileMissing,
  source_file_unavailable: messages.sourceFileUnavailable,
  source_text_unavailable: messages.sourceTextUnavailable,
  invalid_source_file: messages.sourceFileInvalid,
  parse_failed: messages.sourceFileInvalid,
  invalid_file_job_input: messages.invalidJob,
  invalid_key_translation_job_input: messages.invalidJob,
  unsupported_job_type: messages.invalidJob,
  translation_project_not_found: messages.projectMissing,
  image_translation_failed: messages.imageFailed,
  video_localization_failed: messages.videoFailed,
  video_duration_unreadable: messages.videoUnreadable,
  video_duration_unsupported: messages.videoLength,
  video_edit_region_blocked: messages.videoRegionBlocked,
  video_model_unavailable: messages.videoModelUnavailable,
  ai_credit_exhausted: messages.creditsExhausted,
  ai_credit_too_low: messages.creditTooLow,
  ai_features_required: messages.aiDisabled,
  ai_disabled: messages.aiSwitchedOff,
  ai_credit_pricing_not_configured: messages.aiCheckFailed,
  ai_features_check_failed: messages.aiCheckFailed,
  office_file_manual_cat: messages.editorOnly,
  project_write_back_failed: messages.projectWriteBackFailed,
  provider_key_rejected: messages.providerKeyRejected,
  prepare_timed_out: messages.timedOut,
  finish_timed_out: messages.timedOut,
  model_rate_limited: messages.modelRateLimited,
  model_timeout: messages.modelTimeout,
  model_unavailable: messages.modelUnavailable,
  model_auth_failed: messages.modelAuthFailed,
  model_quota_exhausted: messages.modelQuotaExhausted,
  model_not_found: messages.modelNotFound,
  model_request_rejected: messages.modelRequestRejected,
  model_input_too_long: messages.modelInputTooLong,
  model_language_unsupported: messages.modelLanguageUnsupported,
  content_filtered: messages.contentFiltered,
  output_truncated: messages.outputTruncated,
  empty_answer: messages.emptyAnswer,
  validation_failed: messages.validationFailed,
  provider_quota_exhausted: messages.providerQuotaExhausted,
  provider_model_not_found: messages.providerModelNotFound,
  answer_rejected: messages.answerRejected,
  translation_save_failed: messages.translationSaveFailed,
  no_answer: messages.noAnswer,
  locale_prepare_failed: messages.localePrepareFailed,
  output_assembly_failed: messages.outputAssemblyFailed,
  model_error: messages.translationFailed,
  file_translation_failed: messages.translationFailed,
  translation_execution_failed: messages.translationFailed,
};

/** Plain-language reason for a job failure code, or null when the code is unknown. */
export function jobFailureCodeMessage(code: string | null | undefined): MessageDescriptor | null {
  return code ? (MESSAGE_BY_CODE[code] ?? null) : null;
}

const RETRY_MESSAGE_BY_CAUSE: Record<string, MessageDescriptor> = {
  model_rate_limited: jobRetryCauseMessages.rateLimited,
  model_timeout: jobRetryCauseMessages.timeout,
  model_unavailable: jobRetryCauseMessages.unavailable,
};

/**
 * Why a language is tried again, or null when no cause was recorded. Unlike a failure's reason, it
 * asks nothing of the reader: the retry happens by itself.
 */
export function jobRetryCauseMessage(cause: string | null | undefined): MessageDescriptor | null {
  return cause ? (RETRY_MESSAGE_BY_CAUSE[cause] ?? jobRetryCauseMessages.other) : null;
}
