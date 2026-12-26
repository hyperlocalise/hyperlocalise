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

import { Box } from "./layout/box";
import { Rows } from "./layout/rows";
import { Sparkline } from "./sparkline";
import { Stat, StatGroup, StatGroupSkeleton } from "./stat";

const WORDS = [820, 1140, 960, 1480, 1320, 1710, 1890];
const DAYS = WORDS.map((words, index) => `Sep ${index + 4}: ${words.toLocaleString("en")}`);

const meta = {
  title: "UI/Stat",
  component: Stat,
  subcomponents: { StatGroup, StatGroupSkeleton },
  tags: ["autodocs"],
  args: {
    label: "Words finished",
    value: "9,320",
    change: "+18% vs previous 7 days",
    trend: "up",
    goodWhen: "up",
  },
  argTypes: {
    value: { control: "text" },
    change: { control: "text" },
    detail: { control: "text" },
    chart: { control: false },
  },
} satisfies Meta<typeof Stat>;
export default meta;

type Story = StoryObj<typeof meta>;

/** One figure. `goodWhen` says which way is good, and colors the change. */
export const Default: Story = {};

/** One strip, split by hairlines, with the headline first. */
export const Strip: Story = {
  render: () => (
    <StatGroup>
      <Stat
        featured
        label="Words finished"
        value="9,320"
        change="+18% vs previous 7 days"
        trend="up"
        goodWhen="up"
        hint="Words whose translation was finished in this period."
        chart={<Sparkline size="small" values={WORDS} />}
      />
      <Stat label="Progress" value="82%" change="No change" trend="flat" goodWhen="up" />
      <Stat
        label="Open errors"
        value="12"
        tone="critical"
        change="+4 since the last scan"
        trend="up"
        goodWhen="down"
      />
      <Stat label="Words to translate" value="2,410" change="+310" trend="up" />
      <Stat label="Languages" value="8" detail="3 with open work" />
    </StatGroup>
  ),
};

/**
 * `minColumns={2}` keeps figures side by side on a phone, under the headline. `large` marks a second
 * figure that matters as much.
 */
export const TwoColumnsOnAPhone: Story = {
  globals: { viewport: { value: "mobile1", isRotated: false } },
  render: () => (
    <Rows spacing="3u">
      <StatGroup minColumns={2}>
        <Stat featured label="Words finished" value="9,320" change="+18% vs previous 7 days" />
        <Stat large label="Progress" value="82%" change="No change" />
        <Stat label="Words to translate" value="2,410" change="+310" />
        <Stat label="Words reviewed" value="1,204" change="+12% vs previous 7 days" />
        <Stat label="Source words" value="4,870" change="No change" />
      </StatGroup>
      <StatGroupSkeleton count={5} minColumns={2} largeCount={2} changes />
    </Rows>
  ),
};

/** Every figure with a chart the reader can move through, by mouse, touch or arrow keys. */
export const WithCharts: Story = {
  render: () => (
    <StatGroup>
      <Stat
        label="Clicks"
        value="1,890"
        change="Up 130%"
        trend="up"
        goodWhen="up"
        detail="First to last day, Sep 4 – 10"
        chart={
          <Sparkline
            size="large"
            baseline="fit"
            values={WORDS}
            label="Clicks, Sep 4 – 10"
            pointLabels={DAYS}
            ends={["Sep 4", "Sep 10"]}
          />
        }
      />
      <Stat label="Tracked keywords" value="48" change="No history yet" />
    </StatGroup>
  ),
};

/** Separate cards, for figures over an image. */
export const Cards: Story = {
  render: () => (
    <Box background="muted" borderRadius="large" padding="1.5u">
      <StatGroup variant="cards">
        <Stat
          label="Jobs"
          value="48"
          detail="Last 7 days"
          chart={
            <Sparkline
              shape="bars"
              values={[4, 6, 0, 8, 7, 9, 14]}
              label="Jobs by day"
              pointLabels={["4", "6", "0", "8", "7", "9", "14"].map(
                (count, index) => `Sep ${index + 4}: ${count}`,
              )}
              ends={["Sep 4", "Sep 10"]}
            />
          }
        />
        <Stat label="Automations" value="6" detail="All active" />
        <Stat label="Queries" value="3" detail="No P1 queries" />
      </StatGroup>
    </Box>
  ),
};

/** `StatGroupSkeleton` keeps the room while the figures load. */
export const Loading: Story = {
  render: () => (
    <Rows spacing="3u">
      <StatGroupSkeleton count={5} />
      <StatGroupSkeleton count={3} variant="cards" charts />
    </Rows>
  ),
};
