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
import { ArrowCounterClockwiseIcon, GithubLogoIcon } from "@phosphor-icons/react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import { Button } from "./button";
import { ChangedText } from "./changed-text";
import { Box } from "./layout/box";
import {
  Timeline,
  TimelineEntry,
  TimelineSkeleton,
  type TimelineAction,
  type TimelineActor,
} from "./timeline";
import { WrittenBy } from "./written-by";

const NOW = Date.parse("2026-12-08T12:00:00Z");
const LINH: TimelineActor = { kind: "user", name: "Linh Tran", userId: "linh" };

/**
 * Every history in the app: a string, a job, a file, a glossary term. Newest first, in days, with
 * the way back always visible.
 */
const meta = {
  title: "UI/Timeline",
  component: TimelineEntry,
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <Box maxWidth="form">
        <Story />
      </Box>
    ),
  ],
} satisfies Meta<typeof TimelineEntry>;

export default meta;
type Story = StoryObj;

export const Default: Story = {
  render: () => (
    <Timeline
      now={NOW}
      keyOf={(item) => item.at}
      timeOf={(item) => item.at}
      items={
        [
          { at: "2026-12-08T10:12:00Z", actor: LINH, action: "approve", does: "approved it" },
          {
            at: "2026-12-07T16:02:00Z",
            actor: { kind: "agent" },
            action: "edit",
            does: "translated the string",
            before: "Speichern",
            after: "Änderungen speichern",
          },
          {
            at: "2025-03-02T09:30:00Z",
            actor: { kind: "api_key", name: "Release script" },
            action: "import",
            does: "imported it",
          },
        ] satisfies {
          at: string;
          actor: TimelineActor;
          action: TimelineAction;
          does: string;
          before?: string;
          after?: string;
        }[]
      }
    >
      {(item) => (
        <TimelineEntry
          actor={item.actor}
          action={item.action}
          at={item.at}
          title={(name) => (
            <>
              {name} {item.does}
            </>
          )}
          details={item.after ? <WrittenBy writer="ai" /> : null}
          actions={
            item.after ? (
              <Button size="xs" variant="outline">
                <ArrowCounterClockwiseIcon data-icon="inline-start" />
                Restore this version
              </Button>
            ) : null
          }
        >
          {item.after ? (
            <ChangedText before={item.before} after={item.after} locale="de-DE" />
          ) : null}
        </TimelineEntry>
      )}
    </Timeline>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("list", { name: "Today" })).toBeVisible();
    await expect(canvas.getByRole("list", { name: "Yesterday" })).toBeVisible();
    await expect(canvas.getByRole("list", { name: "March 2, 2025" })).toBeVisible();
    await expect(canvas.getByText("Release script (API key)")).toBeVisible();
  },
};

const ACTIONS: TimelineAction[] = [
  "edit",
  "approve",
  "send_back",
  "restore",
  "comment",
  "lock",
  "hide",
  "qa",
  "import",
  "export",
  "add",
  "remove",
  "fail",
  "retry",
  "date",
  "assign",
  "release",
];

/** Each action has one icon and color. */
export const Actions: Story = {
  render: () => (
    <Timeline
      now={NOW}
      items={ACTIONS}
      keyOf={(action) => action}
      timeOf={() => "2026-12-08T10:12:00Z"}
    >
      {(action) => (
        <TimelineEntry
          actor={LINH}
          action={action}
          at="2026-12-08T10:12:00Z"
          title={(name) => (
            <>
              {name} · {action}
            </>
          )}
        />
      )}
    </Timeline>
  ),
};

/** Who did it: a person, our agent, an API key, a part of the app, or a service with its logo. */
export const Actors: Story = {
  render: () => (
    <Timeline<TimelineActor>
      now={NOW}
      items={[
        { kind: "user", name: "Maximiliane-Charlotte von Hohenberg-Wittgenstein" },
        { kind: "agent" },
        { kind: "api_key", name: "Release script" },
        { kind: "system", name: "System" },
        { kind: "system", name: "GitHub", icon: <GithubLogoIcon className="size-4" /> },
      ]}
      keyOf={(actor) => (actor.kind === "agent" ? "agent" : actor.name)}
      timeOf={() => "2026-12-08T10:12:00Z"}
    >
      {(actor) => (
        <TimelineEntry
          actor={actor}
          action="edit"
          at="2026-12-08T10:12:00Z"
          title={(name) => <>{name} edited the translation</>}
        />
      )}
    </Timeline>
  ),
};

export const Loading: Story = { render: () => <TimelineSkeleton /> };
