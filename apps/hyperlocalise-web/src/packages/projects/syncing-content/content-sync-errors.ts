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

import { SYNC_MESSAGE_VALUES } from "./content-sync";
import { projectContentSyncPanelMessages as messages } from "./content-sync-panel.messages";

type PanelMessage = typeof messages.saveError;

/** Messages for the error codes a save or Sync now can answer with. */
const requestErrorMessages: Record<string, PanelMessage> = {
  invalid_content_sync_payload: messages.errorFolderUnsafe,
  content_sync_config_required: messages.errorFieldsRequired,
  content_sync_provider_folder_required: messages.errorFieldsRequired,
  content_sync_folder_invalid: messages.errorFolderUnsafe,
  content_sync_connection_required: messages.errorRepositoryNotEnabled,
  content_sync_github_automation_overlap: messages.errorGitHubAutomationOverlap,
  content_sync_folder_taken: messages.errorFolderTaken,
  content_sync_repository_taken: messages.errorRepositoryTaken,
  content_sync_content_types_taken: messages.errorContentTypesTaken,
  content_sync_content_types_required: messages.contentTypesRequired,
  content_sync_content_type_missing: messages.errorContentTypeMissing,
  content_sync_items_required: messages.errorItemsRequired,
  content_sync_items_missing: messages.errorItemsMissing,
  content_sync_items_taken: messages.errorItemsTaken,
  content_sync_zendesk_connection_removed: messages.errorZendeskConnectionRemoved,
  content_sync_service_not_connected: messages.errorServiceNotConnected,
  content_sync_service_needs_reconnect: messages.errorServiceNeedsReconnect,
  content_sync_service_unavailable: messages.errorServiceUnavailable,
  content_sync_contentful_connection_removed: messages.errorContentfulConnectionRemoved,
  content_sync_contentful_unavailable: messages.contentfulUnavailable,
  content_sync_contentful_webhook_failed: messages.errorContentfulWebhookFailed,
  content_sync_automation_overlap: messages.errorAutomationOverlap,
  content_sync_in_progress: messages.syncInProgress,
  content_sync_not_found: messages.errorSyncRemoved,
  content_sync_path_template_required: messages.errorPathTemplateRequired,
  content_sync_path_template_invalid: messages.errorPathTemplateInvalid,
  content_sync_gitlab_not_connected: messages.errorGitLabNotConnected,
  content_sync_gitlab_token_unreadable: messages.errorGitLabTokenUnreadable,
  content_sync_gitlab_project_not_found: messages.errorGitLabProjectNotFound,
  content_sync_gitlab_unavailable: messages.errorGitLabUnavailable,
  content_sync_gitlab_connection_removed: messages.errorGitLabConnectionRemoved,
  content_sync_gitlab_access_too_low: messages.errorGitLabAccessTooLow,
  content_sync_gitlab_webhook_refused: messages.errorGitLabWebhookRefused,
  content_sync_gitlab_webhook_failed: messages.errorGitLabWebhookFailed,
  content_sync_bitbucket_not_connected: messages.errorBitbucketNotConnected,
  content_sync_bitbucket_needs_reconnect: messages.bitbucketNeedsReconnect,
  content_sync_bitbucket_repository_not_found: messages.errorBitbucketRepositoryNotFound,
  content_sync_bitbucket_unavailable: messages.errorBitbucketUnavailable,
  content_sync_bitbucket_webhook_failed: messages.errorBitbucketWebhookFailed,
};

/** What to tell people about an error code a save or Sync now answered with, if it has a message. */
export function contentSyncRequestError(code: string, intl: IntlShape): string | null {
  const known = requestErrorMessages[code];
  return known ? intl.formatMessage(known, SYNC_MESSAGE_VALUES) : null;
}
