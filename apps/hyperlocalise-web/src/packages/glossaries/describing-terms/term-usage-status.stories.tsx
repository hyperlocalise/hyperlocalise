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
import { glossaryTermUsageStatusValues } from "@/lib/glossary/glossary-term-properties";

import { TermUsageDot, usageStatusMessages } from "./term-usage-status";

const meta = {
  title: "Packages/Glossaries/Describing terms/Usage dot",
  component: TermUsageDot,
  parameters: { layout: "centered" },
  args: { status: "preferred", size: "medium" },
} satisfies Meta<typeof TermUsageDot>;

export default meta;
type Story = StoryObj<typeof meta>;

function Legend() {
  const intl = useIntl();
  return (
    <Rows spacing="1u">
      {glossaryTermUsageStatusValues.map((status) => (
        <Row key={status} spacing="1u" alignY="center">
          <TermUsageDot status={status} size="medium" />
          <Text size="small">{intl.formatMessage(usageStatusMessages[status])}</Text>
        </Row>
      ))}
    </Rows>
  );
}

export const Statuses: Story = { render: () => <Legend /> };
