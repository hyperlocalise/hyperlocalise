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
import { useIntl } from "react-intl";

import { apiClient } from "@/lib/api-client-instance";
import { readApiResponseError } from "@/lib/api-error";
import { normalizeMessageFormat } from "@/lib/i18n/message-format";
import { normalizePlaceholderPatterns } from "@/lib/i18n/placeholder-patterns";
import {
  PlaceholderFormatDialog,
  type PlaceholderSettings,
  type PlaceholderSettingsUpdate,
} from "@/packages/files/changing-files/placeholder-format-dialog";
import { placeholderFormatDialogMessages as messages } from "@/packages/files/changing-files/placeholder-format-dialog.messages";

import {
  useFileSettingsDialog,
  type ProjectFileSettingsDialogProps,
} from "./use-file-settings-dialog";

function messageFormatApi() {
  return apiClient.api.orgs[":organizationSlug"].projects[":projectId"].files["message-format"];
}

export function ProjectFileMessageFormatDialog({
  organizationSlug,
  projectId,
  sourcePath,
  branch,
  ...dialog
}: ProjectFileSettingsDialogProps) {
  const intl = useIntl();
  const loadFailed = intl.formatMessage(messages.loadFailed);
  const saveFailed = intl.formatMessage(messages.saveFailed);
  const param = { organizationSlug, projectId };
  const ofBranch = branch?.trim() ? { branch: branch.trim() } : {};

  const props = useFileSettingsDialog({
    ...dialog,
    loadFailed,
    saveFailed,
    queryKey: ["project-file-message-format", organizationSlug, projectId, sourcePath, branch],
    refreshes: [["project-file-detail", organizationSlug, projectId, sourcePath]],
    load: async (): Promise<PlaceholderSettings> => {
      const response = await messageFormatApi().$get({ param, query: { sourcePath, ...ofBranch } });
      if (response.status !== 200) {
        throw await readApiResponseError(response, loadFailed);
      }
      const body = await response.json();
      return {
        messageFormat: normalizeMessageFormat(body.messageFormat),
        placeholderPatterns: normalizePlaceholderPatterns(body.placeholderPatterns),
        usesProjectPlaceholderPatterns: body.usesProjectPlaceholderPatterns === true,
        projectPlaceholderPatterns: normalizePlaceholderPatterns(body.projectPlaceholderPatterns),
      };
    },
    save: async ({ messageFormat, placeholderPatterns }: PlaceholderSettingsUpdate) => {
      const response = await messageFormatApi().$patch({
        param,
        json: { sourcePath, messageFormat, placeholderPatterns, ...ofBranch },
      });
      if (response.status !== 200) {
        throw await readApiResponseError(response, saveFailed);
      }
    },
  });

  return <PlaceholderFormatDialog {...props} />;
}
