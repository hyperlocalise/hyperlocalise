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

import { Card, CardContent } from "@/components/ui/card";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title } from "@/components/ui/typography";
import { expectToLoadInPlace, LoadsInPlace } from "@/lib/primitives/loads-in-place/loads-in-place";

import { KeptRoom } from "./kept-room";

const meta = {
  title: "Packages/Workspace/Viewing overview/KeptRoom",
  component: KeptRoom,
  args: {
    id: "kept-room-story",
    isLoading: false,
    isEmpty: false,
    children: (
      <Card>
        <CardContent>
          <Text>2 jobs are overdue</Text>
        </CardContent>
      </Card>
    ),
  },
} satisfies Meta<typeof KeptRoom>;

export default meta;
type Story = StoryObj<typeof meta>;

/** From the second visit on, what is below stays in place while the part above it loads. */
export const Default: Story = {
  render: (args) => (
    <LoadsInPlace>
      {(isLoading) => (
        <Rows spacing="2u">
          <KeptRoom {...args} isLoading={isLoading} />
          <Title tagName="h2">Activity</Title>
        </Rows>
      )}
    </LoadsInPlace>
  ),
  play: async ({ canvasElement }) => {
    await expectToLoadInPlace(canvasElement, {
      selectors: ["h2"],
      loadedText: "2 jobs are overdue",
      isSecondVisit: true,
    });
  },
};
