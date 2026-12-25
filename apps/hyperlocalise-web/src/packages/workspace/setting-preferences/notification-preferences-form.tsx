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
import { FormattedMessage, useIntl } from "react-intl";

import { Rows } from "@/components/ui/layout/rows";
import { SettingsItem } from "@/components/settings/settings-item";
import { SettingsSection } from "@/components/settings/settings-section";
import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectItem,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";

import {
  NotificationGroupsTable,
  type NotificationGroup,
} from "./choosing-updates/notification-groups-table";
import {
  ProjectLevels,
  type ProjectLevel,
  type ProjectWithLevel,
} from "./choosing-updates/project-levels";
import { notificationPreferencesFormMessages as messages } from "./notification-preferences-form.messages";

export type { NotificationGroup, ProjectLevel, ProjectWithLevel };

/** Every update at once, or one email for several. */
export type NotificationEmailFormat = "digest" | "immediate";

export type NotificationPreferencesFormValues = {
  emailEnabled: boolean;
  emailFormat: NotificationEmailFormat;
  /** Groups of updates that don't show in the Inbox, and that don't come by email. */
  inboxOff: NotificationGroup[];
  emailOff: NotificationGroup[];
};

export type NotificationPreferencesFormProps = {
  values: NotificationPreferencesFormValues;
  onChange: (change: Partial<NotificationPreferencesFormValues>) => void;
  /** The projects someone can hear less of. The part for them is not shown without any. */
  projects?: readonly ProjectWithLevel[];
  onProjectLevelChange: (projectId: string, level: ProjectLevel) => void;
};

/** Where someone hears of updates, about what, and from which projects. Each change is saved alone. */
export function NotificationPreferencesForm({
  values,
  onChange,
  projects = [],
  onProjectLevelChange,
}: NotificationPreferencesFormProps) {
  const intl = useIntl();

  return (
    <Rows spacing="4u">
      <SettingsSection title={intl.formatMessage(messages.sectionTitle)}>
        <SettingsItem
          label={intl.formatMessage(messages.emailEnabledLabel)}
          description={intl.formatMessage(messages.emailEnabledDescription)}
          htmlFor="notification-email-enabled"
        >
          <Select
            value={values.emailFormat}
            items={[
              { value: "digest", label: intl.formatMessage(messages.formatDigest) },
              { value: "immediate", label: intl.formatMessage(messages.formatImmediate) },
            ]}
            disabled={!values.emailEnabled}
            onValueChange={(value) => {
              if (value != null) {
                onChange({ emailFormat: value === "immediate" ? "immediate" : "digest" });
              }
            }}
          >
            <SelectTrigger aria-label={intl.formatMessage(messages.emailFormatLabel)}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="digest" label={intl.formatMessage(messages.formatDigest)}>
                <FormattedMessage {...messages.formatDigest} />
              </SelectItem>
              <SelectItem value="immediate" label={intl.formatMessage(messages.formatImmediate)}>
                <FormattedMessage {...messages.formatImmediate} />
              </SelectItem>
            </SelectContent>
          </Select>
          <Switch
            id="notification-email-enabled"
            checked={values.emailEnabled}
            onCheckedChange={(emailEnabled) => onChange({ emailEnabled })}
          />
        </SettingsItem>
      </SettingsSection>

      <NotificationGroupsTable
        off={{ inbox: values.inboxOff, email: values.emailOff }}
        emailEnabled={values.emailEnabled}
        onChange={(channel, group, on) => {
          const key = channel === "inbox" ? "inboxOff" : "emailOff";
          const others = values[key].filter((other) => other !== group);
          onChange({ [key]: on ? others : [...others, group] });
        }}
      />

      {projects.length > 0 ? (
        <ProjectLevels projects={projects} onChange={onProjectLevelChange} />
      ) : null}
    </Rows>
  );
}
