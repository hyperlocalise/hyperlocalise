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
import { expect } from "storybook/test";

import { Column } from "@/components/ui/layout/column";
import { Grid } from "@/components/ui/layout/grid";
import { Columns } from "@/components/ui/layout/columns";
import { Text } from "@/components/ui/typography";
import { brandLogomarkSrc } from "@/lib/brand/brand-assets";
import { integrationCatalogEntries } from "@/lib/integrations/integration-catalog";
import {
  getIntegrationIconForKey,
  getIntegrationIconForSlug,
} from "@/lib/integrations/integration-icons";

import { IntegrationLogo } from "./integration-logo";
import { SimpleBrandIcon } from "./simple-brand-icon";

/** Without our own products, which carry our logo. */
const SERVICES = integrationCatalogEntries.filter(({ logoSrc }) => logoSrc !== brandLogomarkSrc);

const meta = {
  title: "Components/Integration logo",
  component: IntegrationLogo,
  args: { src: "/images/slack-logo.svg" },
} satisfies Meta<typeof IntegrationLogo>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** Every service we list, as it looks in the app. Compare with each brand's own site now and then. */
export const EveryService: Story = {
  render: () => (
    <Grid columns={{ base: 2, small: 4 }} spacing="2u">
      {SERVICES.map(({ slug, iconKey, logoSrc }) => {
        const icon = iconKey ? getIntegrationIconForKey(iconKey) : getIntegrationIconForSlug(slug);
        return (
          <Columns key={slug} spacing="1u" alignY="center">
            <Column width="content">
              {icon ? (
                // oxlint-disable-next-line hyperlocalise/icon-size -- as large as the logos beside it
                <SimpleBrandIcon icon={icon} colored className="size-10" />
              ) : logoSrc ? (
                <IntegrationLogo src={logoSrc} className="size-10" />
              ) : null}
            </Column>
            <Column>
              <Text>{slug}</Text>
            </Column>
          </Columns>
        );
      })}
    </Grid>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("intercom")).toBeVisible();
  },
};
