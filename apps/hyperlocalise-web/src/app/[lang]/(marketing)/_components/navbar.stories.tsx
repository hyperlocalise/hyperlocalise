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
import { expect, userEvent, within } from "storybook/test";

import { NavbarView } from "./navbar-view";

const meta = {
  title: "Marketing/Navbar",
  component: NavbarView,
  parameters: {
    layout: "fullscreen",
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: "/en/pricing",
      },
    },
  },
  args: {
    auth: {
      loading: false,
      isAuthenticated: false,
    },
  },
  decorators: [
    (Story) => (
      <div className="min-h-40 min-w-[64rem] bg-background">
        <Story />
        <div className="px-6 py-10 text-sm text-muted-foreground">
          Page content placeholder so the sticky navbar sits against a real surface.
        </div>
      </div>
    ),
  ],
} satisfies Meta<typeof NavbarView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SignedOut: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByRole("link", { name: /Hyperlocalise/i })).toBeInTheDocument();
    await expect(await canvas.findByRole("button", { name: "Product" })).toBeInTheDocument();
    await expect(await canvas.findByRole("button", { name: "Resources" })).toBeInTheDocument();
    await expect(await canvas.findByRole("link", { name: "Sign in" })).toBeInTheDocument();
    await expect(
      await canvas.findByRole("link", { name: /^Download for Mac/ }),
    ).toBeInTheDocument();
  },
};

export const SignedIn: Story = {
  args: {
    auth: {
      loading: false,
      isAuthenticated: true,
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByRole("link", { name: "Dashboard" })).toBeInTheDocument();
    await expect(canvas.queryByRole("link", { name: "Sign in" })).not.toBeInTheDocument();
  },
};

export const AuthLoading: Story = {
  args: {
    auth: {
      loading: true,
      isAuthenticated: false,
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.queryByRole("link", { name: "Sign in" })).not.toBeInTheDocument();
    await expect(canvas.queryByRole("link", { name: "Dashboard" })).not.toBeInTheDocument();
  },
};

export const ProductMenuOpen: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);

    await userEvent.click(await canvas.findByRole("button", { name: "Product" }));

    await expect(await body.findByText("Platform")).toBeInTheDocument();
    await expect(await body.findByText("Use cases")).toBeInTheDocument();
    await expect(await body.findByRole("link", { name: /^Agent Automation/ })).toBeInTheDocument();
    await expect(
      await body.findByRole("link", { name: /^Hyperlocalise for Mac/ }),
    ).toBeInTheDocument();
    await expect(
      await body.findByRole("link", { name: /^Localisation operations/ }),
    ).toBeInTheDocument();
  },
};

export const ResourcesMenuOpen: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);

    await userEvent.click(canvas.getByRole("button", { name: "Resources" }));

    await expect(body.getByText("Documentation")).toBeInTheDocument();
    await expect(body.getByRole("link", { name: /Blog/i })).toBeInTheDocument();
    const trustCenterLink = body.getByRole("link", { name: /Trust Center/i });
    await expect(trustCenterLink).toBeInTheDocument();
    await expect(trustCenterLink).toHaveAttribute(
      "href",
      "https://app.aus.vanta.com/hyperlocalise.com/trust/su9x7fcjfa8q700wu9pt2u",
    );
  },
};

/** On the homepage the bar is white over the picture. The panel it opens keeps its own colours. */
export const OnHomepage: Story = {
  parameters: { nextjs: { navigation: { pathname: "/en" } } },
  decorators: [
    (Story) => (
      <div className="bg-navy">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const bar = await canvas.findByRole("link", { name: "Pricing" });
    await userEvent.click(canvas.getByRole("button", { name: "Product" }));
    const inPanel = await within(document.body).findByRole("link", { name: "Domains" });
    await expect(getComputedStyle(inPanel).color).not.toBe(getComputedStyle(bar).color);
  },
};
