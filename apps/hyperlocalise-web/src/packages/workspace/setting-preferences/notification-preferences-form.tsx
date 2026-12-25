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
import { SlackChannel, type SlackChannelProps } from "./slack-channel";
import { notificationPreferencesFormMessages as messages } from "./notification-preferences-form.messages";

export type { NotificationGroup, ProjectLevel, ProjectWithLevel, SlackChannelProps };

/** Each update at once, or one email for those of 15 minutes or of a day. */
export type NotificationEmailFormat = "digest" | "immediate" | "daily";

const EMAIL_DESCRIPTIONS = {
  immediate: messages.immediateDescription,
  digest: messages.digestDescription,
  daily: messages.dailyDescription,
} as const;

export type NotificationPreferencesFormValues = {
  emailEnabled: boolean;
  emailFormat: NotificationEmailFormat;
  /** Groups of updates that don't show in the Inbox, and that don't come by email or in Slack. */
  inboxOff: NotificationGroup[];
  emailOff: NotificationGroup[];
  slackOff: NotificationGroup[];
};

export type NotificationPreferencesFormProps = {
  values: NotificationPreferencesFormValues;
  onChange: (change: Partial<NotificationPreferencesFormValues>) => void;
  /** The projects someone can hear less of. The part for them is not shown without any. */
  projects?: readonly ProjectWithLevel[];
  /** The hour of the reader's day at which the daily email goes out. */
  dailyEmailHour: number;
  onProjectLevelChange: (projectId: string, level: ProjectLevel) => void;
  /** Slack direct messages. Left out, nothing of Slack is shown. */
  slack?: SlackChannelProps;
};

/** Where someone hears of updates, about what, and from which projects. Each change is saved alone. */
export function NotificationPreferencesForm({
  values,
  onChange,
  projects = [],
  dailyEmailHour,
  onProjectLevelChange,
  slack,
}: NotificationPreferencesFormProps) {
  const intl = useIntl();
  const dailyTime = intl.formatTime(Date.UTC(2000, 0, 1, dailyEmailHour), { timeZone: "UTC" });
  const formats: { value: NotificationEmailFormat; label: string }[] = [
    { value: "immediate", label: intl.formatMessage(messages.formatImmediate) },
    { value: "digest", label: intl.formatMessage(messages.formatDigest) },
    { value: "daily", label: intl.formatMessage(messages.formatDaily, { time: dailyTime }) },
  ];

  return (
    <Rows spacing="4u">
      <SettingsSection title={intl.formatMessage(messages.sectionTitle)}>
        <SettingsItem
          label={intl.formatMessage(messages.emailEnabledLabel)}
          description={intl.formatMessage(EMAIL_DESCRIPTIONS[values.emailFormat])}
          htmlFor="notification-email-enabled"
        >
          <Select
            value={values.emailFormat}
            items={formats}
            disabled={!values.emailEnabled}
            onValueChange={(emailFormat) => {
              if (emailFormat != null) onChange({ emailFormat });
            }}
          >
            <SelectTrigger aria-label={intl.formatMessage(messages.emailFormatLabel)}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent width="content">
              {formats.map(({ value, label }) => (
                <SelectItem key={value} value={value} label={label}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Switch
            id="notification-email-enabled"
            checked={values.emailEnabled}
            onCheckedChange={(emailEnabled) => onChange({ emailEnabled })}
          />
        </SettingsItem>
        {slack ? <SlackChannel {...slack} /> : null}
      </SettingsSection>

      <NotificationGroupsTable
        off={{
          inbox: values.inboxOff,
          email: values.emailOff,
          // A workspace without Slack has nothing to choose there yet.
          ...(slack && slack.state !== "unavailable" ? { slack: values.slackOff } : {}),
        }}
        paused={[
          ...(values.emailEnabled ? [] : (["email"] as const)),
          ...(slack?.state === "connected" ? [] : (["slack"] as const)),
        ]}
        onChange={(channel, group, on) => {
          const key = `${channel}Off` as const;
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
