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

import { IssuePriorityIcon } from "@/packages/queries/tracking-queries/issue-priority-icon";

import { AvatarFallback, Avatar } from "./avatar";
import { Language } from "./language";
import { Box } from "./layout/box";
import { RecordLine, RecordLineDetails, RecordLineFacts, RecordLineTime } from "./record-line";
import { Text } from "./typography";

const LINES = [
  { name: "Source string needs context", locale: "de-DE", project: "Website", time: "2h" },
  {
    name: "The label on the button that opens the monthly report is longer than the space for it",
    locale: "fr-FR",
    project: "Mobile app",
    time: "3d",
  },
];

/** The queries list uses it. Each line goes in a row with its own padding and hover color. */
const meta = {
  title: "UI/Record Line",
  component: RecordLine,
  subcomponents: { RecordLineDetails, RecordLineFacts, RecordLineTime },
  tags: ["autodocs"],
} satisfies Meta<typeof RecordLine>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: () => (
    <Box border="standard" borderRadius="medium">
      {LINES.map(({ name, locale, project, time }) => (
        <Box key={name} display="flex" paddingX="1.5u" paddingY="1u">
          <RecordLine>
            <IssuePriorityIcon priority="P1" size="sm" />
            <Box minWidth="0" flexSize="grow">
              <Text size="small" weight="medium" lineClamp={2}>
                {name}
              </Text>
            </Box>
            <RecordLineDetails>
              <RecordLineFacts>
                <Language locale={locale} show="code" />
                <Text tagName="span" size="inherit" tone="inherit" lineClamp={1}>
                  {project}
                </Text>
              </RecordLineFacts>
              <Avatar size="sm">
                <AvatarFallback>MC</AvatarFallback>
              </Avatar>
              <RecordLineTime>{time}</RecordLineTime>
            </RecordLineDetails>
          </RecordLine>
        </Box>
      ))}
    </Box>
  ),
};

/** On a phone the name takes up to two lines and the facts go under it. */
export const OnPhones: Story = {
  ...Default,
  tags: ["!autodocs"],
  globals: { viewport: { value: "mobile1", isRotated: false } },
};
