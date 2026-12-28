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
import { CheckCircleIcon } from "@phosphor-icons/react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";

import { PropertyPill } from "@/components/ui/property-menu";
import { StatusPanel } from "@/components/ui/status-panel";

import { JobPropertiesGroup } from "./job-properties-group";

const meta = {
  title: "Packages/Jobs/Completing jobs/Job properties",
  component: JobPropertiesGroup,
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <div className="max-w-xs">
        <StatusPanel aria-label="Job">
          <Story />
        </StatusPanel>
      </div>
    ),
  ],
  args: {
    statusIcon: "waiting",
    statusLabel: "To do",
    assignee: { text: "Ana Ruiz" },
    dueDate: { text: "Jun 12, 2026" },
  },
} satisfies Meta<typeof JobPropertiesGroup>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Someone who may not change the job reads the same fields as text. */
export const ReadOnly: Story = {};

export const Editable: Story = {
  args: {
    statusActions: [{ id: "mark-done", icon: CheckCircleIcon, label: "Mark done", onSelect: fn() }],
    assignee: { control: <PropertyPill>Ana Ruiz</PropertyPill> },
    dueDate: { control: <PropertyPill>Jun 12, 2026</PropertyPill> },
    urgent: { text: "Urgent" },
  },
};
