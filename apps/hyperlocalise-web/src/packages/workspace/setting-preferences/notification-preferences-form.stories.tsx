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
import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, within } from "storybook/test";

import { Box } from "@/components/ui/layout/box";

import {
  NotificationPreferencesForm,
  type NotificationPreferencesFormProps,
  type ProjectWithLevel,
} from "./notification-preferences-form";

const projects: ProjectWithLevel[] = [
  ["Spring launch website", "all"],
  ["Marketing site", "mentions"],
  ["Help center", "all"],
  ["Mobile app", "all"],
  ["Checkout and billing", "all"],
  ["Emails", "muted"],
].map(([name, level], index) => ({
  id: `project_${index}`,
  name: name!,
  level: level as ProjectWithLevel["level"],
}));

/** Keeps what is chosen, as the app does. */
function Settings({
  values,
  projects: given = [],
  dailyEmailHour,
  ...props
}: NotificationPreferencesFormProps) {
  const [saved, setSaved] = useState(values);
  const [levels, setLevels] = useState(given);
  return (
    <NotificationPreferencesForm
      values={saved}
      projects={levels}
      dailyEmailHour={dailyEmailHour}
      onChange={(change) => {
        props.onChange(change);
        setSaved((current) => ({ ...current, ...change }));
      }}
      onProjectLevelChange={(projectId, level) => {
        props.onProjectLevelChange(projectId, level);
        setLevels((current) =>
          current.map((project) => (project.id === projectId ? { ...project, level } : project)),
        );
      }}
    />
  );
}

const meta = {
  title: "Packages/Workspace/Setting preferences/Notification preferences",
  component: NotificationPreferencesForm,
  render: (args) => <Settings {...args} />,
  decorators: [
    (Story) => (
      <Box maxWidth="form" padding="3u">
        <Story />
      </Box>
    ),
  ],
  args: {
    values: { emailEnabled: true, emailFormat: "digest", inboxOff: [], emailOff: [] },
    projects,
    dailyEmailHour: 9,
    onChange: fn(),
    onProjectLevelChange: fn(),
  },
} satisfies Meta<typeof NotificationPreferencesForm>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    values: {
      emailEnabled: true,
      emailFormat: "digest",
      inboxOff: [],
      emailOff: ["claimable", "qa", "glossaries"],
    },
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("checkbox", { name: "QA: Email" }));
    await expect(args.onChange).toHaveBeenLastCalledWith({ emailOff: ["claimable", "glossaries"] });
    await userEvent.click(canvas.getByRole("checkbox", { name: "Queries: Inbox" }));
    await expect(args.onChange).toHaveBeenLastCalledWith({ inboxOff: ["queries"] });

    const helpCenter = within(canvas.getByRole("radiogroup", { name: "Help center" }));
    await userEvent.click(helpCenter.getByRole("radio", { name: "Muted" }));
    await expect(args.onProjectLevelChange).toHaveBeenLastCalledWith("project_2", "muted");
  },
};

/** The email column shows what comes back when emails are on again. */
export const EmailOff: Story = {
  args: {
    values: { emailEnabled: false, emailFormat: "digest", inboxOff: [], emailOff: ["qa"] },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole("combobox", { name: "When emails are sent" }),
    ).toBeDisabled();
    await expect(canvas.getByRole("checkbox", { name: "Queries: Email" })).toBeDisabled();
    await expect(canvas.getByRole("checkbox", { name: "Queries: Inbox" })).toBeEnabled();
    await userEvent.click(canvas.getByRole("switch", { name: "Email" }));
    await expect(canvas.getByRole("checkbox", { name: "Queries: Email" })).toBeEnabled();
  },
};

export const OnceADay: Story = {
  args: { values: { emailEnabled: true, emailFormat: "daily", inboxOff: [], emailOff: [] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole("combobox", { name: "When emails are sent" }),
    ).toHaveTextContent(/Once a day, 9:00/);
    await expect(canvas.getByText(/never waits for it/)).toBeInTheDocument();
  },
};

export const NoProjects: Story = { args: { projects: [] } };

export const ManyProjects: Story = {
  args: {
    projects: Array.from({ length: 40 }, (_, index) => ({
      id: `project_${index}`,
      name:
        index === 3
          ? "Internal documentation, onboarding guides and release notes for every regional support team"
          : `Client website ${index + 1}`,
      level: "all",
    })),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const search = await canvas.findByRole("searchbox", { name: "Find a project" });
    await userEvent.type(search, "site 12");
    await expect(canvas.getAllByRole("radiogroup")).toHaveLength(1);
    await userEvent.type(search, "x");
    await expect(canvas.getByText("No project matches your search.")).toBeInTheDocument();
    await userEvent.clear(search);
  },
};
