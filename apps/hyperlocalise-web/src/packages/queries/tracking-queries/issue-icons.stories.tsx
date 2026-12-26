"use client";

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
import { useIntl } from "react-intl";

import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";

import { issuePriorityValues, issueStatusLabel, issueStatusValues } from "./issue-labels";
import { IssuePriorityIcon } from "./issue-priority-icon";
import { IssueStatusIcon } from "./issue-status-icon";

const meta = {
  title: "Packages/Queries/Tracking queries/Issue Icons",
  tags: ["autodocs"],
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

function EveryStatus() {
  const intl = useIntl();
  return (
    <Rows spacing="1u">
      {issueStatusValues.map((status) => (
        <Row key={status} spacing="1u" alignY="center">
          <IssueStatusIcon status={status} />
          <Text>{issueStatusLabel(intl, status)}</Text>
        </Row>
      ))}
    </Rows>
  );
}

/** The circle and colour of each status, beside its word. */
export const Statuses: Story = { render: () => <EveryStatus /> };

/** The circle says the priority itself. A dashed one is a query without a priority. */
export const Priorities: Story = {
  render: () => (
    <Row spacing="1u" alignY="center">
      {issuePriorityValues.map((priority) => (
        <IssuePriorityIcon key={priority} priority={priority} />
      ))}
      <IssuePriorityIcon priority={null} />
      <IssuePriorityIcon priority="P1" size="sm" />
    </Row>
  ),
};
