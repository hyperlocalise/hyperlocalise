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
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { expect, screen, userEvent, waitFor } from "storybook/test";

import { Input } from "@/components/ui/input";

import { AutomationTrigger, type AutomationTriggerId } from "./automation-trigger";
import { ContentfulTriggerDetails, ContentfulTriggerFields } from "./contentful-trigger";
import type { ContentfulTriggerContentTypes } from "./contentful-content-types";
import { GithubTriggerFields } from "./github-trigger-fields";
import { GoogleDriveTriggerDetails } from "./google-drive-trigger-details";
import { ScheduleFields, type AutomationSchedule } from "./schedule-fields";
import { WebChatTriggerDetails } from "./web-chat-trigger-details";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map(
  (label, value) => ({ value, label }),
);

const REPOSITORIES = [
  { id: "web", fullName: "acme/web", enabled: true, archived: false, defaultBranch: "main" },
  { id: "docs", fullName: "acme/docs", enabled: false, archived: false, defaultBranch: "main" },
];

const meta = {
  title: "Packages/Automations/Choosing triggers",
  decorators: [
    (Story) => (
      <main className="max-w-3xl p-6">
        <Story />
      </main>
    ),
  ],
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

function TriggerMenuStory() {
  const [trigger, setTrigger] = useState<AutomationTriggerId>("manual");
  return <AutomationTrigger trigger={trigger} unavailable={["contentful"]} onSelect={setTrigger} />;
}

/** Contentful isn't connected, so it can't be chosen. */
export const Menu: Story = {
  render: () => <TriggerMenuStory />,
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Manually triggered" }));
    await expect(await screen.findByRole("menuitem", { name: /Contentful/ })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await userEvent.click(screen.getByRole("menuitem", { name: "On a schedule" }));
    await waitFor(() =>
      expect(canvas.getByRole("button", { name: "On a schedule" })).toBeVisible(),
    );
  },
};

function ScheduleStory({ cadence }: Pick<AutomationSchedule, "cadence">) {
  const [schedule, setSchedule] = useState<AutomationSchedule>({ cadence, dayOfWeek: 1, hour: 9 });
  return (
    <AutomationTrigger
      trigger="scheduled"
      onSelect={() => {}}
      fields={
        <ScheduleFields
          schedule={schedule}
          weekdays={WEEKDAYS}
          timeZoneField={<Input aria-label="Time zone" defaultValue="UTC" size="sm" />}
          onChange={(change) => setSchedule((current) => ({ ...current, ...change }))}
        />
      }
    />
  );
}

export const Weekly: Story = {
  render: () => <ScheduleStory cadence="weekly" />,
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("combobox", { name: "Schedule weekday" }));
    await userEvent.click(await screen.findByRole("option", { name: "Friday" }));
    await waitFor(() =>
      expect(canvas.getByRole("combobox", { name: "Schedule weekday" })).toHaveTextContent(
        "Friday",
      ),
    );
  },
};

export const Hourly: Story = { render: () => <ScheduleStory cadence="hourly" /> };

function GithubStory() {
  const [branches, setBranches] = useState(["main"]);
  const [repositoryId, setRepositoryId] = useState("");
  return (
    <AutomationTrigger
      trigger="github_push"
      onSelect={() => {}}
      fields={
        <GithubTriggerFields
          branches={branches}
          repositoryId={repositoryId}
          repositories={REPOSITORIES}
          errors={repositoryId ? {} : { repository: "Choose a repository." }}
          addBranch={(current, pattern) =>
            pattern
              ? { branches: [...current, pattern] }
              : { branches: current, error: "Type a branch." }
          }
          onBranchesChange={setBranches}
          onRepositoryChange={setRepositoryId}
        />
      }
    />
  );
}

export const Github: Story = {
  render: () => <GithubStory />,
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Choose a repository.")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: /main$/ }));
    const field = await screen.findByRole("textbox", { name: "Branch pattern" });
    await waitFor(() => expect(field).toHaveFocus());
    await userEvent.type(field, "release{Enter}hotfix{Enter}");
    await userEvent.click(await screen.findByRole("button", { name: "Remove hotfix" }));
    await expect(field).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    await waitFor(() =>
      expect(canvas.getByRole("button", { name: /main, release$/ })).toBeVisible(),
    );
  },
};

function ContentfulStory({ contentTypes }: { contentTypes: ContentfulTriggerContentTypes }) {
  return (
    <AutomationTrigger
      trigger="contentful"
      onSelect={() => {}}
      fields={<ContentfulTriggerFields contentTypes={contentTypes} />}
      details={
        <ContentfulTriggerDetails
          connected
          contentTypes={contentTypes}
          connectionContentTypeIds={["article"]}
          onContentTypesChange={() => {}}
        />
      }
    />
  );
}

/** The connection stopped sending one of the saved content types. */
export const ContentfulStaleType: Story = {
  render: () => (
    <ContentfulStory
      contentTypes={{
        state: "ready",
        contentTypeIds: ["article"],
        any: false,
        staleContentTypeIds: ["landingPage"],
      }}
    />
  ),
};

export const ContentfulConnectionGone: Story = {
  render: () => <ContentfulStory contentTypes={{ state: "connection_unavailable" }} />,
};

export const GoogleDrive: Story = {
  render: () => (
    <AutomationTrigger
      trigger="google_drive"
      onSelect={() => {}}
      details={<GoogleDriveTriggerDetails watchesFiles={false} />}
    />
  ),
};

export const WebChat: Story = {
  render: () => (
    <AutomationTrigger
      trigger="web_chat"
      onSelect={() => {}}
      details={
        <WebChatTriggerDetails
          chat={{
            urlField: <Input aria-label="Chat address" defaultValue="https://example.com/chat" />,
            link: <a href="https://example.com/chat" />,
          }}
        />
      }
    />
  ),
};

/** The address needs the automation's id, so it comes after the first save. */
export const WebChatNotSaved: Story = {
  render: () => (
    <AutomationTrigger
      trigger="web_chat"
      onSelect={() => {}}
      details={<WebChatTriggerDetails chat={null} />}
    />
  ),
};
