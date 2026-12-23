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
import { InfoIcon } from "@phosphor-icons/react";
import { expect, userEvent, waitFor } from "storybook/test";

import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";

import {
  StatusPanel,
  StatusPanelBar,
  StatusPanelDisclosure,
  StatusPanelGroup,
  StatusPanelItem,
  StatusPanelRow,
} from "./status-panel";

const meta = {
  title: "UI/StatusPanel",
  component: StatusPanel,
} satisfies Meta<typeof StatusPanel>;

export default meta;
type Story = StoryObj;

export const Overview: Story = {
  render: () => (
    <div className="w-80 p-6">
      <StatusPanel aria-label="Job status">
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
            label="Locales"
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
            status="finished"
            statusLabel="Finished"
            label="Glossary"
            detail="12 terms"
          />
          <StatusPanelRow status="stopped" statusLabel="Stopped" label="Strings" />
          <StatusPanelDisclosure
            icon={InfoIcon}
            label="Why it stopped"
            preview="The source file changed while the agent was working, so it stopped."
          >
            The source file changed while the agent was working, so it stopped. Start the job again
            to translate the new version.
          </StatusPanelDisclosure>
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
    await userEvent.click(canvas.getByRole("button", { name: "Why it stopped" }));
    await waitFor(() => expect(canvas.getByText(/Start the job again/)).toBeVisible());
  },
};
