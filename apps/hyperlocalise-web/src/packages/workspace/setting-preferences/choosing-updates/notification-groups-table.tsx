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
import {
  AtIcon,
  EnvelopeSimpleIcon,
  HandIcon,
  SlackLogoIcon,
  type Icon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import {
  GlossariesIcon,
  InboxIcon,
  JobsIcon,
  ProjectsIcon,
  QaIcon,
  QueriesIcon,
  WorkspaceIcon,
} from "@/components/ui/app-icons";
import { Checkbox } from "@/components/ui/checkbox";
import { IconTile, type IconTileTone } from "@/components/ui/icon-tile";
import { Box } from "@/components/ui/layout/box";
import { Section } from "@/components/ui/section";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Text } from "@/components/ui/typography";

import { notificationGroupsTableMessages as messages } from "./notification-groups-table.messages";

export type NotificationGroup =
  | "tasks"
  | "claimable"
  | "mentions"
  | "queries"
  | "qa"
  | "glossaries"
  | "projects"
  | "workspace";

export type NotificationChannel = "inbox" | "email" | "slack";

const GROUPS: readonly {
  group: NotificationGroup;
  icon: Icon;
  tone: IconTileTone;
  name: MessageDescriptor;
  description: MessageDescriptor;
}[] = [
  {
    group: "tasks",
    icon: JobsIcon,
    tone: "info",
    name: messages.tasks,
    description: messages.tasksDescription,
  },
  {
    group: "claimable",
    icon: HandIcon,
    tone: "info",
    name: messages.claimable,
    description: messages.claimableDescription,
  },
  {
    group: "mentions",
    icon: AtIcon,
    tone: "category-2",
    name: messages.mentions,
    description: messages.mentionsDescription,
  },
  {
    group: "queries",
    icon: QueriesIcon,
    tone: "success",
    name: messages.queries,
    description: messages.queriesDescription,
  },
  {
    group: "qa",
    icon: QaIcon,
    tone: "warning",
    name: messages.qa,
    description: messages.qaDescription,
  },
  {
    group: "glossaries",
    icon: GlossariesIcon,
    tone: "info",
    name: messages.glossaries,
    description: messages.glossariesDescription,
  },
  {
    group: "projects",
    icon: ProjectsIcon,
    tone: "warning",
    name: messages.projects,
    description: messages.projectsDescription,
  },
  {
    group: "workspace",
    icon: WorkspaceIcon,
    tone: "destructive",
    name: messages.workspace,
    description: messages.workspaceDescription,
  },
];

const CHANNELS: readonly { channel: NotificationChannel; icon: Icon; name: MessageDescriptor }[] = [
  { channel: "inbox", icon: InboxIcon, name: messages.inbox },
  { channel: "email", icon: EnvelopeSimpleIcon, name: messages.email },
  { channel: "slack", icon: SlackLogoIcon, name: messages.slack },
];

/** Every group of updates, and whether it comes to each of the channels. */
export function NotificationGroupsTable({
  off,
  paused,
  onChange,
}: {
  /** The groups that are off in each channel. A channel that is left out has no column. */
  off: Partial<Record<NotificationChannel, readonly NotificationGroup[]>>;
  /** Channels that send nothing now. Their columns show what comes once they do, unchangeable. */
  paused: readonly NotificationChannel[];
  onChange: (channel: NotificationChannel, group: NotificationGroup, on: boolean) => void;
}) {
  const intl = useIntl();
  const channels = CHANNELS.filter(({ channel }) => off[channel]);
  return (
    <Section title={intl.formatMessage(messages.title)}>
      <Table stickyFirstColumn frame="outline" density="comfortable">
        <TableHeader>
          <TableRow>
            <TableHead>
              <FormattedMessage {...messages.updates} />
            </TableHead>
            {channels.map(({ channel, icon: ChannelIcon, name }) => (
              <TableHead key={channel}>
                <Box display="flex" alignX="center" alignY="center" spacing="0.5u">
                  <ChannelIcon aria-hidden size={16} />
                  <FormattedMessage {...name} />
                </Box>
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {GROUPS.map(({ group, icon: GroupIcon, tone, name, description }) => (
            <TableRow key={group}>
              <TableCell>
                <Box display="flex" alignY="center" spacing="1.5u">
                  <IconTile tone={tone} shape="circle">
                    <GroupIcon size={16} />
                  </IconTile>
                  <Box minWidth="0">
                    <Text size="small" weight="medium">
                      <FormattedMessage {...name} />
                    </Text>
                    <Text size="small" tone="subtle">
                      <FormattedMessage {...description} />
                    </Text>
                  </Box>
                </Box>
              </TableCell>
              {channels.map(({ channel, name: channelName }) => (
                <TableCell key={channel} align="center">
                  <Box display="inline-flex">
                    <Checkbox
                      checked={!off[channel]?.includes(group)}
                      disabled={paused.includes(channel)}
                      aria-label={intl.formatMessage(messages.inChannel, {
                        group: intl.formatMessage(name),
                        channel: intl.formatMessage(channelName),
                      })}
                      onCheckedChange={(checked) => onChange(channel, group, checked === true)}
                    />
                  </Box>
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Section>
  );
}
