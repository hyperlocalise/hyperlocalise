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

import {
  loaded,
  loading,
  notLoaded,
} from "@/packages/releases/browsing-distributions/release-load.fixture";
import {
  experimentLinkFixture,
  impactFixture,
} from "@/packages/releases/changing-distributions/distribution-impact.fixture";

import { LinkedExperiments } from "./linked-experiments";

const meta = {
  title: "Packages/Releases/Viewing distributions/Linked experiments",
  component: LinkedExperiments,
  args: { impact: loaded(impactFixture), renderExperimentLink: experimentLinkFixture },
} satisfies Meta<typeof LinkedExperiments>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Loading: Story = { args: { impact: loading } };

export const NotLoaded: Story = { args: { impact: notLoaded("The server did not answer.") } };
