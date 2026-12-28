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
import { useIntl } from "react-intl";

import { SettingsSection } from "@/components/settings/settings-section";
import { TextSetting } from "@/components/settings/text-setting";
import type { TextSettingState } from "@/components/settings/use-text-setting";

import { workspaceSettingsFormMessages as messages } from "./workspace-settings-form.messages";

/** The name and address of a workspace. Each is saved by itself. */
export function WorkspaceSettingsFormView({
  canUpdateWorkspace,
  name,
  slug,
}: {
  canUpdateWorkspace: boolean;
  name: TextSettingState;
  slug: TextSettingState;
}) {
  const intl = useIntl();
  const viewOnly = canUpdateWorkspace ? undefined : "plain";

  return (
    <SettingsSection title={intl.formatMessage(messages.sectionTitle)}>
      <TextSetting
        id="workspace-name"
        label={intl.formatMessage(messages.organizationNameLabel)}
        description={intl.formatMessage(messages.nameHelp)}
        setting={name}
        autoComplete="organization"
        viewOnly={viewOnly}
      />
      <TextSetting
        id="workspace-slug"
        label={intl.formatMessage(messages.workspaceSlugLabel)}
        description={intl.formatMessage(messages.slugHelp)}
        setting={slug}
        textKind="code"
        viewOnly={viewOnly}
      />
    </SettingsSection>
  );
}
