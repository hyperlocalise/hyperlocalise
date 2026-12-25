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

import { Row } from "@/components/ui/layout/row";

import { RepositoryProviderIcon } from "./repository-provider-icon";

const meta = {
  title: "Packages/Inbox/Following conversations/Repository provider icon",
  component: RepositoryProviderIcon,
  args: { provider: "github" },
} satisfies Meta<typeof RepositoryProviderIcon>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: () => (
    <Row spacing="1u">
      <RepositoryProviderIcon provider="github" className="size-4" />
      <RepositoryProviderIcon provider="gitlab" className="size-4" />
      <RepositoryProviderIcon provider="bitbucket" className="size-4" />
    </Row>
  ),
};
