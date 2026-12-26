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

import { Text } from "@/components/ui/typography";

import { QaBreakdown, QaBreakdownRail, QaBreakdownSection } from "./qa-breakdown";

const meta = {
  title: "Packages/QA/Reviewing findings/QA Breakdown",
  component: QaBreakdown,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    title: "Check",
    rows: [
      { id: "spelling", label: "Spelling", count: 42 },
      { id: "glossary_violation", label: "Glossary", count: 17 },
      { id: "format", label: "Format, tags & ICU", count: 5 },
    ],
  },
  render: function Render(args) {
    const [selected, setSelected] = useState("glossary_violation");
    return <QaBreakdown {...args} selectedId={selected} onSelect={setSelected} />;
  },
} satisfies Meta<typeof QaBreakdown>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Each row filters the findings. */
export const Default: Story = {};

/** The column beside the findings, with one breakdown under the other. */
export const InRail: Story = {
  render: (args) => (
    <QaBreakdownRail note>
      <QaBreakdown {...args} />
      <QaBreakdown
        title="Severity"
        rows={[
          { id: "error", label: "Errors", count: 9, tone: "critical" },
          { id: "warning", label: "Warnings", count: 55, tone: "warning" },
        ]}
      />
      <QaBreakdownSection title="Notes">
        <Text size="small">Something else in the same column.</Text>
      </QaBreakdownSection>
    </QaBreakdownRail>
  ),
};
