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
import { expect, fn, screen, userEvent, within } from "storybook/test";

import {
  loaded,
  loading,
  notLoaded,
} from "@/packages/releases/browsing-distributions/release-load.fixture";
import {
  experimentLinkFixture,
  impactFixture,
} from "@/packages/releases/changing-distributions/distribution-impact.fixture";

import { nextReleaseFixture } from "@/packages/releases/reviewing-releases/release-review.fixture";

import { DeliveryLoadState, DistributionDelivery } from "./distribution-delivery";
import { deliveryFixture } from "./distribution-delivery.fixture";
import type { LocaleChangeResult } from "./language-delivery";

const applied: LocaleChangeResult = { appliedToLiveRelease: true, cachePurge: "purged" };

const meta = {
  title: "Packages/Releases/Delivering languages/Languages",
  component: DistributionDelivery,
  args: {
    distributionName: "Website production",
    delivery: deliveryFixture,
    next: loaded(nextReleaseFixture),
    canEdit: true,
    renderWithImpact: (render) => render(loaded(impactFixture)),
    renderExperimentLink: experimentLinkFixture,
    renderEditorLink: (locale) => <a href={`#editor-${locale}`} />,
    mappingLink: <a href="#mapping" />,
    onChangeLocale: fn(async () => applied),
  },
} satisfies Meta<typeof DistributionDelivery>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole("switch", { name: /Japanese/ }));
    await expect(await canvas.findByText("Saved")).toBeInTheDocument();
    await expect(args.onChangeLocale).toHaveBeenCalledWith("ja-JP", { enabled: true });
  },
};

/** What apps that ask for the language get instead, and which experiments read it. */
export const TurnOff: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("switch", { name: /Spanish/ }));
    const dialog = within(await screen.findByRole("alertdialog"));
    await expect(dialog.getByText("Japan checkout headline")).toBeInTheDocument();
  },
};

export const EditDisplayName: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: /^Actions for French/ }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Edit display name" }));
    const dialog = within(await screen.findByRole("dialog"));
    await expect(dialog.getByRole("textbox")).toHaveValue("Français");
  },
};

export const ReadOnly: Story = { args: { canEdit: false } };

/** The counts of the next release come after the languages. */
export const CountsArriveLater: Story = { args: { next: loading } };

/** Nothing is live, so every approved string waits. */
export const BeforeTheFirstRelease: Story = {
  args: {
    delivery: {
      ...deliveryFixture,
      live: null,
      locales: deliveryFixture.locales.map((locale) => ({
        ...locale,
        isInLiveRelease: false,
        publishedStrings: null,
      })),
    },
  },
};

export const Loading: Story = { render: () => <DeliveryLoadState delivery={loading} /> };

export const NotLoaded: Story = {
  render: () => <DeliveryLoadState delivery={notLoaded("The server did not answer.")} />,
};
