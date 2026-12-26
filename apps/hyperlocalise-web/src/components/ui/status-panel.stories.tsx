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
import { expect, waitFor } from "storybook/test";

import { PlusIcon } from "@phosphor-icons/react";

import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";

import { PropertyPill } from "./property-menu";
import { Row } from "./layout/row";
import { Rows } from "./layout/rows";
import {
  StatusIcon,
  StatusPanel,
  StatusPanelBar,
  StatusPanelControl,
  StatusPanelGroup,
  StatusPanelItem,
  StatusPanelProperties,
  StatusPanelProperty,
  StatusPanelRow,
} from "./status-panel";
import { Text } from "./typography";

const meta = {
  title: "UI/StatusPanel",
  component: StatusPanel,
  subcomponents: { StatusPanelGroup, StatusPanelRow, StatusPanelItem, StatusPanelBar, StatusIcon },
  tags: ["autodocs"],
  args: { "aria-label": "Job status", children: null },
  argTypes: { children: { control: false } },
} satisfies Meta<typeof StatusPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A row shows its items only while someone needs to see them. */
export const Default: Story = {
  render: (args) => (
    <div className="w-80">
      <StatusPanel {...args}>
        <StatusPanelGroup title="Status">
          <StatusPanelRow status="working" label="Running" />
        </StatusPanelGroup>
        <StatusPanelGroup title="People and agents">
          <StatusPanelRow status="working" label="Agents" detail="Translating">
            <StatusPanelItem media={<UnicornIcon />}>Hyperlocalise agent</StatusPanelItem>
          </StatusPanelRow>
          <StatusPanelRow status="waiting" statusLabel="Waiting" label="Next step" />
        </StatusPanelGroup>
        <StatusPanelGroup title="Translation">
          <StatusPanelRow
            status="failed"
            statusLabel="Failed"
            label="Languages"
            detail={
              <>
                1 of 4
                <StatusPanelBar
                  counts={{ passed: 1, failed: 1, working: 1, waiting: 1 }}
                  aria-label="1 done, 1 failed, 1 in progress, 1 waiting"
                />
              </>
            }
          >
            <StatusPanelItem detail="180 strings left">ja-JP</StatusPanelItem>
          </StatusPanelRow>
          <StatusPanelRow
            status="passed"
            statusLabel="Finished"
            label="More than twelve parts"
            detail={
              <StatusPanelBar
                counts={{ passed: 20, failed: 2, working: 4, waiting: 10 }}
                aria-label="20 done, 2 failed, 4 in progress, 10 waiting"
              />
            }
          />
          <StatusPanelRow
            status="passed"
            statusLabel="Finished"
            label="Glossary"
            detail="12 terms"
          />
          <StatusPanelRow status="stopped" statusLabel="Stopped" label="Strings" />
        </StatusPanelGroup>
      </StatusPanel>
    </div>
  ),
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getByRole("region", { name: "Translation" })).toBeVisible());
    await waitFor(() =>
      expect(
        canvas.getByRole("img", { name: "1 done, 1 failed, 1 in progress, 1 waiting" }),
      ).toBeVisible(),
    );
  },
};

/** On a phone, `phoneLayout="pills"` sets the facts of a record side by side under its title. */
export const Pills: Story = {
  render: () => (
    <Rows spacing="1u">
      <StatusPanel phoneLayout="pills" aria-label="Query properties">
        <StatusPanelGroup title="Properties">
          <StatusPanelControl>
            <PropertyPill icon={<StatusIcon status="waiting" size="small" />}>Open</PropertyPill>
          </StatusPanelControl>
          <StatusPanelControl>
            <PropertyPill icon={<PlusIcon />} empty>
              Set due date
            </PropertyPill>
          </StatusPanelControl>
        </StatusPanelGroup>
        <StatusPanelGroup title="Links">
          <StatusPanelRow status="passed" label="home.cta.save" />
          <StatusPanelRow
            status="waiting"
            label="a-very-long-file-name-that-does-not-fit-on-a-phone.json"
          />
        </StatusPanelGroup>
      </StatusPanel>
      <StatusPanelProperties phoneLayout="pills">
        <StatusPanelProperty label="Provider">Crowdin</StatusPanelProperty>
        <StatusPanelProperty label="Task type">Translation</StatusPanelProperty>
      </StatusPanelProperties>
    </Rows>
  ),
  play: async ({ canvas }) => {
    await waitFor(() =>
      expect(canvas.getByRole("region", { name: "Query properties" })).toBeVisible(),
    );
  },
};

/** `passed` is green for anything that went well, also when an agent did it. */
export const Statuses: Story = {
  render: () => (
    <Rows spacing="1u">
      {(["waiting", "working", "passed", "failed", "stopped"] as const).map((status) => (
        <Row key={status} spacing="1u" alignY="center">
          <StatusIcon status={status} />
          <Text size="small">{status}</Text>
        </Row>
      ))}
    </Rows>
  ),
};
