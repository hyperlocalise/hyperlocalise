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

import type { IconProps } from "@phosphor-icons/react";
import type { ComponentType } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";

import * as appIcons from "./app-icons";
import { IconTile } from "./icon-tile";
import { Grid } from "./layout/grid";
import { Row } from "./layout/row";
import { Rows } from "./layout/rows";
import { Text } from "./typography";

const meta = {
  title: "UI/AppIcons",
  tags: ["autodocs"],
  parameters: {
    docs: {
      description: {
        component:
          "One icon for each feature and status. Import them from `app-icons` instead of picking an icon again, so that a feature looks the same in the menu, lists, the editor and the Inbox.",
      },
    },
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

type Entry = { icon: ComponentType<IconProps>; name: string; meaning: string };

function IconList({ entries }: { entries: Entry[] }) {
  return (
    <Grid columns={{ base: 1, small: 2, large: 3 }} spacing="2u">
      {entries.map(({ icon: EntryIcon, name, meaning }) => (
        <Row key={name} spacing="1.5u" alignY="center">
          <IconTile>
            <EntryIcon className="size-4" />
          </IconTile>
          <Rows spacing="0">
            <Text size="small" weight="medium">
              {meaning}
            </Text>
            <Text size="xsmall" tone="subtle">
              {name}
            </Text>
          </Rows>
        </Row>
      ))}
    </Grid>
  );
}

const icons: Record<keyof typeof appIcons, ComponentType<IconProps>> = { ...appIcons };

const named = (name: keyof typeof appIcons, meaning: string): Entry => ({
  icon: icons[name],
  name,
  meaning,
});

/** The text beside an icon picks its size. Controls size the icons in them, so leave it out there. */
export const Sizes: Story = {
  render: () => (
    <Rows spacing="2u">
      <Row spacing="0.5u" alignY="center">
        <appIcons.JobsIcon className="size-3.5" aria-hidden />
        <Text size="xsmall">14px, beside 12px text</Text>
      </Row>
      <Row spacing="1u" alignY="center">
        <appIcons.JobsIcon className="size-4" aria-hidden />
        <Text size="small">16px, beside 14px and 16px text</Text>
      </Row>
      <Row spacing="1u" alignY="center">
        <appIcons.JobsIcon className="size-5" aria-hidden />
        <Text size="small">20px, in the side rails and beside a page title</Text>
      </Row>
      <Row spacing="1u" alignY="center">
        <appIcons.JobsIcon className="size-6" aria-hidden />
        <Text size="small">24px, on an empty screen</Text>
      </Row>
    </Rows>
  ),
};

/** The left menu sets the icon of a feature, and every other place repeats it. */
export const Features: Story = {
  render: () => (
    <IconList
      entries={[
        named("OverviewIcon", "Overview"),
        named("InboxIcon", "Inbox"),
        named("ProjectsIcon", "Projects"),
        named("JobsIcon", "Jobs"),
        named("QueriesIcon", "Queries"),
        named("QaIcon", "QA"),
        named("UxAuditIcon", "UX audit"),
        named("ContentEditorIcon", "Content editor"),
        named("ProjectFilesIcon", "Files"),
        named("BranchesIcon", "Branches"),
        named("ScreenshotsIcon", "Screenshots"),
        named("ReleasesIcon", "Releases"),
        named("GlossariesIcon", "Glossaries"),
        named("TranslationMemoriesIcon", "Translation memories"),
        named("DictionariesIcon", "Dictionaries"),
        named("GuidelineIcon", "Guidelines"),
        named("AutomationsIcon", "Automations, and nothing else"),
        named("ReportsIcon", "Reports"),
        named("SettingsIcon", "Settings"),
        named("WorkspaceIcon", "Workspace"),
        named("MembersIcon", "Members"),
        named("TeamsIcon", "Teams"),
        named("PersonIcon", "A person, where there is no avatar"),
        named("ImportIcon", "Import"),
        named("IntegrationsIcon", "Integrations"),
        named("ActivityIcon", "Activity logs"),
        named("CommentIcon", "Comment"),
        named("ChatIcon", "Chat with an agent"),
        named("AwayIcon", "Away, not working on these days"),
        named("HasTimeIcon", "Has time for more work"),
        { icon: UnicornIcon, name: "UnicornIcon", meaning: "Work done by an agent" },
      ]}
    />
  ),
};

/** The circle fills as work moves on. `StatusBadge` and `StatusMark` add the color. */
export const Statuses: Story = {
  render: () => (
    <IconList
      entries={[
        named("QueuedIcon", "Queued or not started"),
        named("InProgressIcon", "In progress"),
        named("NeedsReviewIcon", "Needs review"),
        named("DoneIcon", "Done"),
        named("FailedIcon", "Failed"),
        named("CancelledIcon", "Cancelled, skipped or off"),
        named("OverdueIcon", "Overdue"),
        named("UrgentIcon", "Urgent"),
        named("PadlockIcon", "Locked or view only"),
        named("OpenPadlockIcon", "Not locked"),
        named("ProblemIcon", "A problem to fix"),
      ]}
    />
  ),
};

/** They point the other way in right-to-left languages. */
export const Directions: Story = {
  render: () => (
    <IconList
      entries={[
        named("BackIcon", "Back to where the person came from"),
        named("ForwardIcon", "On to what comes next, or from an old value to a new one"),
        named("PreviousIcon", "The previous page or item"),
        named("NextIcon", "The next page or item, or the page that a row opens"),
        named("DisclosureIcon", "Opens and closes a section, and points down once open"),
      ]}
    />
  ),
};
