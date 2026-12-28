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

import { OriginIcon } from "./origin-icon";
import { busyProject } from "./sources.fixture";
import { SourcesTable } from "./sources-table";

const meta = {
  title: "Packages/Projects/Tracking syncs/Sources Table",
  component: SourcesTable,
  parameters: { layout: "padded" },
  args: {
    project: busyProject,
    sourceLink: (source) => <a href={`#${source.targetId}`} />,
  },
} satisfies Meta<typeof SourcesTable>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** The table on a phone. */
export const Phone: Story = { globals: { viewport: { value: "mobile1" } } };

const ORIGINS = [
  "github",
  "gitlab",
  "bitbucket",
  "contentful",
  "sanity",
  "webflow",
  "storyblok",
  "intercom",
  "zendesk",
  "notion",
  "google_drive",
  "braze",
  "iterable",
  "customer_io",
  "loops",
  "hubspot",
  "mailchimp",
  "uploads",
  "figma",
  "canva",
  "api",
  "agent",
  "translations",
  "sample",
  "other",
] as const;

export const Origins: Story = {
  render: () => (
    <Row spacing="2u" wrap="wrap">
      {ORIGINS.map((origin) => (
        <OriginIcon key={origin} origin={origin} />
      ))}
    </Row>
  ),
};
